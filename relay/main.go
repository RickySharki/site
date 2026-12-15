package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	sessionTTL             = 15 * time.Minute
	claimLeaseTTL          = 4 * time.Minute
	maxActiveSessions      = 256
	maxSessionsPerIP       = 4
	maxTrackedIPs          = 4096
	maxPromptChars         = 4000
	maxOutputBytes         = 64 * 1024
	maxCompleteBodyBytes   = 256 * 1024 // 4x headroom for JSON escaping of 64 KiB output
	maxEventBatchBodyBytes = 128 * 1024
	maxEventsPerBatch      = 64
	maxEventsPerSession    = 2048
	maxEventBytesPerSess   = 256 * 1024
	maxSubscribersPerSess  = 8
	sseKeepaliveInterval   = 15 * time.Second
	sseWriteDeadline       = 10 * time.Second
	generalRatePerMin      = 600
	generalRateBurst       = 60
	createSessionPerMin    = 10
	createSessionBurst     = 3
)

type StreamEvent struct {
	Seq     int64     `json:"seq"`
	TaskID  string    `json:"taskId,omitempty"`
	Type    string    `json:"type"` // status | thinking | delta | tool | stderr | done
	Content string    `json:"content,omitempty"`
	Tool    string    `json:"tool,omitempty"`
	Agent   string    `json:"agent,omitempty"`
	Status  string    `json:"status,omitempty"`
	Exit    *int      `json:"exitCode,omitempty"`
	DurMs   int64     `json:"durationMs,omitempty"`
	At      time.Time `json:"at"`
}

func estimateEventBytes(ev StreamEvent) int {
	return len(ev.Content) + len(ev.Tool) + len(ev.Agent) + len(ev.Status) + len(ev.TaskID) + len(ev.Type) + 128
}

type sessionRecord struct {
	ID             string
	OwnerIP        string
	OwnerToken     string
	ConnectToken   string
	ClaimToken     string
	ClaimExpiresAt time.Time
	Status         string
	CreatedAt      time.Time
	ExpiresAt      time.Time
	Agent          string
	HostOS         string
	HostArch       string
	CLIVersion     string
	Task           *TaskPayload
	Result         *TaskResult

	nextSeq     int64
	events      []StreamEvent
	eventBytes  int
	subscribers map[chan StreamEvent]struct{}
}

type SessionView struct {
	SessionID  string       `json:"sessionId"`
	Status     string       `json:"status"`
	CreatedAt  time.Time    `json:"createdAt"`
	ExpiresAt  time.Time    `json:"expiresAt"`
	Agent      string       `json:"agent,omitempty"`
	HostOS     string       `json:"hostOs,omitempty"`
	HostArch   string       `json:"hostArch,omitempty"`
	CLIVersion string       `json:"cliVersion,omitempty"`
	LastSeq    int64        `json:"lastSeq"`
	Task       *TaskPayload `json:"task,omitempty"`
	Result     *TaskResult  `json:"result,omitempty"`
}

type CreateSessionResponse struct {
	SessionID    string    `json:"sessionId"`
	OwnerToken   string    `json:"ownerToken"`
	ConnectToken string    `json:"connectToken"`
	Status       string    `json:"status"`
	ExpiresAt    time.Time `json:"expiresAt"`
}

type TaskPayload struct {
	TaskID     string    `json:"taskId"`
	ClaimToken string    `json:"claimToken,omitempty"`
	Prompt     string    `json:"prompt"`
	CreatedAt  time.Time `json:"createdAt"`
}

type TaskResult struct {
	TaskID      string    `json:"taskId"`
	Agent       string    `json:"agent"`
	Status      string    `json:"status"`
	ExitCode    int       `json:"exitCode"`
	Output      string    `json:"output"`
	DurationMs  int64     `json:"durationMs"`
	CompletedAt time.Time `json:"completedAt"`
}

type ipBucket struct {
	tokens   float64
	lastSeen time.Time
}

type rateLimiter struct {
	mu       sync.Mutex
	buckets  map[string]*ipBucket
	rate     float64
	burst    float64
	lastGCAt time.Time
}

func newRateLimiter(perMin, burst int) *rateLimiter {
	return &rateLimiter{
		buckets:  make(map[string]*ipBucket),
		rate:     float64(perMin) / 60.0,
		burst:    float64(burst),
		lastGCAt: time.Now(),
	}
}

func (rl *rateLimiter) allow(ip string) bool {
	now := time.Now()
	rl.mu.Lock()
	defer rl.mu.Unlock()

	if now.Sub(rl.lastGCAt) > 2*time.Minute || len(rl.buckets) >= maxTrackedIPs {
		for k, b := range rl.buckets {
			if now.Sub(b.lastSeen) > 10*time.Minute {
				delete(rl.buckets, k)
			}
		}
		if len(rl.buckets) >= maxTrackedIPs {
			var oldestKey string
			var oldestTime time.Time
			for k, b := range rl.buckets {
				if oldestKey == "" || b.lastSeen.Before(oldestTime) {
					oldestKey = k
					oldestTime = b.lastSeen
				}
			}
			if oldestKey != "" {
				delete(rl.buckets, oldestKey)
			}
		}
		rl.lastGCAt = now
	}

	b, ok := rl.buckets[ip]
	if !ok {
		b = &ipBucket{tokens: rl.burst, lastSeen: now}
		rl.buckets[ip] = b
	} else {
		elapsed := now.Sub(b.lastSeen).Seconds()
		b.tokens += elapsed * rl.rate
		if b.tokens > rl.burst {
			b.tokens = rl.burst
		}
		b.lastSeen = now
	}

	if b.tokens < 1.0 {
		return false
	}
	b.tokens -= 1.0
	return true
}

type relayServer struct {
	mu            sync.Mutex
	sessions      map[string]*sessionRecord
	limiter       *rateLimiter
	createLimiter *rateLimiter
	corsOrigins   map[string]struct{}
	allowAnyCORS  bool
	trustProxy    bool
	logger        *slog.Logger
}

func newRelayServer(corsOriginCSV string, trustProxy bool, logger *slog.Logger) *relayServer {
	origins := make(map[string]struct{})
	allowAny := false
	for _, part := range strings.Split(corsOriginCSV, ",") {
		o := strings.TrimSpace(part)
		if o == "" {
			continue
		}
		if o == "*" {
			allowAny = true
			continue
		}
		origins[o] = struct{}{}
	}
	return &relayServer{
		sessions:      make(map[string]*sessionRecord),
		limiter:       newRateLimiter(generalRatePerMin, generalRateBurst),
		createLimiter: newRateLimiter(createSessionPerMin, createSessionBurst),
		corsOrigins:   origins,
		allowAnyCORS:  allowAny,
		trustProxy:    trustProxy,
		logger:        logger,
	}
}

func randomHex(nBytes int) (string, error) {
	b := make([]byte, nBytes)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func constantTimeEqual(a, b string) bool {
	if a == "" || b == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

func bearerToken(r *http.Request) string {
	h := r.Header.Get("Authorization")
	const prefix = "Bearer "
	if !strings.HasPrefix(h, prefix) {
		return ""
	}
	return strings.TrimSpace(strings.TrimPrefix(h, prefix))
}

// appendEventLocked retains a strictly bounded sliding window of the most recent
// events across ALL event types (count <= maxEventsPerSession and bytes <= maxEventBytesPerSess).
// Lagging subscribers whose buffer fills are disconnected so they catch up cleanly via Last-Event-ID.
func (sess *sessionRecord) appendEventLocked(ev StreamEvent) StreamEvent {
	sess.nextSeq++
	ev.Seq = sess.nextSeq
	if ev.At.IsZero() {
		ev.At = time.Now().UTC()
	}

	evSize := estimateEventBytes(ev)
	for len(sess.events) > 0 && (len(sess.events) >= maxEventsPerSession || sess.eventBytes+evSize > maxEventBytesPerSess) {
		sess.eventBytes -= estimateEventBytes(sess.events[0])
		sess.events = sess.events[1:]
	}
	if evSize <= maxEventBytesPerSess {
		sess.events = append(sess.events, ev)
		sess.eventBytes += evSize
	}

	for ch := range sess.subscribers {
		select {
		case ch <- ev:
		default:
			// Disconnect lagging subscriber so it never silently skips a sequence gap.
			close(ch)
			delete(sess.subscribers, ch)
		}
	}
	return ev
}

func (s *relayServer) pruneExpiredLocked(now time.Time) {
	for id, sess := range s.sessions {
		if now.After(sess.ExpiresAt) {
			for ch := range sess.subscribers {
				close(ch)
				delete(sess.subscribers, ch)
			}
			delete(s.sessions, id)
			continue
		}
		if sess.Status == "running" && !sess.ClaimExpiresAt.IsZero() && now.After(sess.ClaimExpiresAt) {
			sess.Status = "queued"
			sess.ClaimToken = ""
			sess.ClaimExpiresAt = time.Time{}
			taskID := ""
			if sess.Task != nil {
				taskID = sess.Task.TaskID
			}
			sess.appendEventLocked(StreamEvent{
				TaskID:  taskID,
				Type:    "status",
				Status:  "queued",
				Content: "claim lease expired; task re-queued",
				At:      now,
			})
		}
	}
}

func (s *relayServer) clientIP(r *http.Request) string {
	peerHost, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		peerHost = r.RemoteAddr
	}
	peerAddr, peerErr := netip.ParseAddr(peerHost)

	if s.trustProxy && peerErr == nil && peerAddr.IsLoopback() {
		if raw := strings.TrimSpace(r.Header.Get("X-Real-IP")); raw != "" {
			if parsed, err := netip.ParseAddr(raw); err == nil {
				return parsed.Unmap().String()
			}
		}
	}
	if peerErr == nil {
		return peerAddr.Unmap().String()
	}
	return peerHost
}

func (s *relayServer) writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func (s *relayServer) applyCORS(w http.ResponseWriter, r *http.Request) bool {
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if s.allowAnyCORS {
		w.Header().Set("Access-Control-Allow-Origin", "*")
	} else if origin != "" {
		if _, ok := s.corsOrigins[origin]; ok {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
		}
	}
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, Last-Event-ID")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return true
	}
	return false
}

func (s *relayServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if s.applyCORS(w, r) {
		return
	}

	isStream := strings.HasSuffix(r.URL.Path, "/stream") && r.Method == http.MethodGet
	if !isStream {
		rc := http.NewResponseController(w)
		_ = rc.SetWriteDeadline(time.Now().Add(15 * time.Second))
	}

	if r.URL.Path == "/healthz" && r.Method == http.MethodGet {
		s.mu.Lock()
		s.pruneExpiredLocked(time.Now().UTC())
		active := len(s.sessions)
		s.mu.Unlock()
		s.writeJSON(w, http.StatusOK, map[string]any{
			"status":         "ok",
			"activeSessions": active,
		})
		return
	}

	ip := s.clientIP(r)
	if !s.limiter.allow(ip) {
		w.Header().Set("Retry-After", "5")
		s.writeJSON(w, http.StatusTooManyRequests, map[string]string{
			"error": "rate limit exceeded; retry shortly",
		})
		return
	}

	if r.URL.Path == "/api/byoa/sessions" && r.Method == http.MethodPost {
		s.handleCreateSession(w, ip)
		return
	}

	const prefix = "/api/byoa/sessions/"
	if !strings.HasPrefix(r.URL.Path, prefix) {
		s.writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}

	rest := strings.TrimPrefix(r.URL.Path, prefix)
	parts := strings.Split(rest, "/")
	id := parts[0]
	if id == "" {
		s.writeJSON(w, http.StatusNotFound, map[string]string{"error": "missing session id"})
		return
	}

	switch {
	case len(parts) == 1 && r.Method == http.MethodGet:
		s.handleGetSession(w, r, id)
	case len(parts) == 2 && parts[1] == "stream" && r.Method == http.MethodGet:
		s.handleStreamSession(w, r, id)
	case len(parts) == 2 && parts[1] == "tasks" && r.Method == http.MethodPost:
		s.handleCreateTask(w, r, id)
	case len(parts) == 2 && parts[1] == "preview" && r.Method == http.MethodGet:
		s.handlePreviewTask(w, r, id)
	case len(parts) == 2 && parts[1] == "claim" && r.Method == http.MethodPost:
		s.handleClaimTask(w, r, id)
	case len(parts) == 2 && parts[1] == "events" && r.Method == http.MethodPost:
		s.handleAppendEvents(w, r, id)
	case len(parts) == 2 && parts[1] == "complete" && r.Method == http.MethodPost:
		s.handleCompleteTask(w, r, id)
	default:
		s.writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
	}
}

func (s *relayServer) handleCreateSession(w http.ResponseWriter, ip string) {
	if !s.createLimiter.allow(ip) {
		w.Header().Set("Retry-After", "10")
		s.writeJSON(w, http.StatusTooManyRequests, map[string]string{
			"error": "session creation rate limit exceeded; retry shortly",
		})
		return
	}

	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneExpiredLocked(now)

	if len(s.sessions) >= maxActiveSessions {
		s.writeJSON(w, http.StatusServiceUnavailable, map[string]string{
			"error": "relay at session capacity; try again shortly",
		})
		return
	}

	owned := 0
	for _, sess := range s.sessions {
		if sess.OwnerIP == ip {
			owned++
		}
	}
	if owned >= maxSessionsPerIP {
		s.writeJSON(w, http.StatusTooManyRequests, map[string]string{
			"error": "active session quota reached for this client",
		})
		return
	}

	idHex, err1 := randomHex(6)
	ownerToken, err2 := randomHex(16)
	connectToken, err3 := randomHex(16)
	if err1 != nil || err2 != nil || err3 != nil {
		s.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "token generation failed"})
		return
	}

	id := "sess_" + idHex
	sess := &sessionRecord{
		ID:           id,
		OwnerIP:      ip,
		OwnerToken:   ownerToken,
		ConnectToken: connectToken,
		Status:       "waiting",
		CreatedAt:    now,
		ExpiresAt:    now.Add(sessionTTL),
		subscribers:  make(map[chan StreamEvent]struct{}),
	}
	sess.appendEventLocked(StreamEvent{
		Type:    "status",
		Status:  "waiting",
		Content: "session ready; waiting for local wuse connect",
		At:      now,
	})
	s.sessions[id] = sess
	s.logger.Info("session created", "sessionId", id)
	s.writeJSON(w, http.StatusCreated, CreateSessionResponse{
		SessionID:    id,
		OwnerToken:   ownerToken,
		ConnectToken: connectToken,
		Status:       sess.Status,
		ExpiresAt:    sess.ExpiresAt,
	})
}

func (s *relayServer) handleGetSession(w http.ResponseWriter, r *http.Request, id string) {
	token := bearerToken(r)
	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneExpiredLocked(now)

	sess, ok := s.sessions[id]
	if !ok {
		s.writeJSON(w, http.StatusNotFound, map[string]string{"error": "session not found or expired"})
		return
	}
	if !constantTimeEqual(token, sess.OwnerToken) {
		s.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "owner authorization required"})
		return
	}

	var taskView *TaskPayload
	if sess.Task != nil {
		taskView = &TaskPayload{
			TaskID:    sess.Task.TaskID,
			Prompt:    sess.Task.Prompt,
			CreatedAt: sess.Task.CreatedAt,
		}
	}
	s.writeJSON(w, http.StatusOK, SessionView{
		SessionID:  sess.ID,
		Status:     sess.Status,
		CreatedAt:  sess.CreatedAt,
		ExpiresAt:  sess.ExpiresAt,
		Agent:      sess.Agent,
		HostOS:     sess.HostOS,
		HostArch:   sess.HostArch,
		CLIVersion: sess.CLIVersion,
		LastSeq:    sess.nextSeq,
		Task:       taskView,
		Result:     sess.Result,
	})
}

func parseAfterSeq(r *http.Request) int64 {
	raw := strings.TrimSpace(r.Header.Get("Last-Event-ID"))
	if raw == "" {
		raw = strings.TrimSpace(r.URL.Query().Get("after"))
	}
	if raw == "" {
		return 0
	}
	v, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || v < 0 {
		return 0
	}
	return v
}

func writeSSEEvent(w http.ResponseWriter, rc *http.ResponseController, ev StreamEvent) error {
	data, err := json.Marshal(ev)
	if err != nil {
		return err
	}
	_ = rc.SetWriteDeadline(time.Now().Add(sseWriteDeadline))
	if _, err := fmt.Fprintf(w, "id: %d\nevent: %s\ndata: %s\n\n", ev.Seq, ev.Type, data); err != nil {
		return err
	}
	return rc.Flush()
}

func writeSSEComment(w http.ResponseWriter, rc *http.ResponseController, comment string) error {
	_ = rc.SetWriteDeadline(time.Now().Add(sseWriteDeadline))
	if _, err := fmt.Fprintf(w, ": %s\n\n", comment); err != nil {
		return err
	}
	return rc.Flush()
}

func (s *relayServer) handleStreamSession(w http.ResponseWriter, r *http.Request, id string) {
	token := bearerToken(r)
	afterSeq := parseAfterSeq(r)
	rc := http.NewResponseController(w)

	now := time.Now().UTC()
	s.mu.Lock()
	s.pruneExpiredLocked(now)
	sess, exists := s.sessions[id]
	if !exists {
		s.mu.Unlock()
		s.writeJSON(w, http.StatusNotFound, map[string]string{"error": "session not found or expired"})
		return
	}
	if !constantTimeEqual(token, sess.OwnerToken) {
		s.mu.Unlock()
		s.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "owner authorization required"})
		return
	}
	if len(sess.subscribers) >= maxSubscribersPerSess {
		s.mu.Unlock()
		s.writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "too many stream subscribers on this session"})
		return
	}

	var gapNotice *StreamEvent
	if afterSeq > 0 && len(sess.events) > 0 && afterSeq < sess.events[0].Seq-1 {
		ev := StreamEvent{
			Seq:     sess.events[0].Seq - 1,
			Type:    "status",
			Content: "stream gap: earlier events aged out of the retention window",
			At:      now,
		}
		gapNotice = &ev
	}

	backlog := make([]StreamEvent, 0, len(sess.events))
	for _, ev := range sess.events {
		if ev.Seq > afterSeq {
			backlog = append(backlog, ev)
		}
	}
	ch := make(chan StreamEvent, 128)
	sess.subscribers[ch] = struct{}{}
	s.mu.Unlock()

	defer func() {
		s.mu.Lock()
		if current, ok := s.sessions[id]; ok {
			delete(current.subscribers, ch)
		}
		s.mu.Unlock()
	}()

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-store")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)

	if gapNotice != nil {
		if err := writeSSEEvent(w, rc, *gapNotice); err != nil {
			return
		}
	}

	lastSent := afterSeq
	for _, ev := range backlog {
		if err := writeSSEEvent(w, rc, ev); err != nil {
			return
		}
		lastSent = ev.Seq
	}
	if len(backlog) == 0 && gapNotice == nil {
		if err := writeSSEComment(w, rc, "connected"); err != nil {
			return
		}
	}

	ticker := time.NewTicker(sseKeepaliveInterval)
	defer ticker.Stop()

	ctx := r.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := writeSSEComment(w, rc, "ping"); err != nil {
				return
			}
		case ev, open := <-ch:
			if !open {
				return
			}
			if ev.Seq <= lastSent {
				continue
			}
			if err := writeSSEEvent(w, rc, ev); err != nil {
				return
			}
			lastSent = ev.Seq
		}
	}
}

func (s *relayServer) handleCreateTask(w http.ResponseWriter, r *http.Request, id string) {
	token := bearerToken(r)
	var body struct {
		Prompt string `json:"prompt"`
	}
	if err := decodeJSONBody(r.Body, 16*1024, &body); err != nil {
		s.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	prompt := strings.TrimSpace(body.Prompt)
	if prompt == "" || len([]rune(prompt)) > maxPromptChars {
		s.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "prompt must be 1–4000 characters"})
		return
	}

	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneExpiredLocked(now)

	sess, ok := s.sessions[id]
	if !ok {
		s.writeJSON(w, http.StatusNotFound, map[string]string{"error": "session not found or expired"})
		return
	}
	if !constantTimeEqual(token, sess.OwnerToken) {
		s.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "owner authorization required"})
		return
	}
	if sess.Status == "queued" || sess.Status == "running" {
		s.writeJSON(w, http.StatusConflict, map[string]string{"error": "session already has an active or queued task"})
		return
	}

	idHex, err := randomHex(6)
	if err != nil {
		s.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "task id generation failed"})
		return
	}
	sess.Task = &TaskPayload{
		TaskID:    "task_" + idHex,
		Prompt:    prompt,
		CreatedAt: now,
	}
	sess.Result = nil
	sess.ClaimToken = ""
	sess.ClaimExpiresAt = time.Time{}
	sess.Status = "queued"
	sess.appendEventLocked(StreamEvent{
		TaskID:  sess.Task.TaskID,
		Type:    "status",
		Status:  "queued",
		Content: "task queued; waiting for local agent claim",
		At:      now,
	})
	s.writeJSON(w, http.StatusCreated, sess.Task)
}

func (s *relayServer) handlePreviewTask(w http.ResponseWriter, r *http.Request, id string) {
	token := bearerToken(r)
	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneExpiredLocked(now)

	sess, ok := s.sessions[id]
	if !ok {
		s.writeJSON(w, http.StatusNotFound, map[string]string{"error": "session not found or expired"})
		return
	}
	if !constantTimeEqual(token, sess.ConnectToken) {
		s.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "connect authorization required"})
		return
	}
	if sess.Status != "queued" || sess.Task == nil {
		s.writeJSON(w, http.StatusAccepted, map[string]string{"status": sess.Status})
		return
	}
	s.writeJSON(w, http.StatusOK, TaskPayload{
		TaskID:    sess.Task.TaskID,
		Prompt:    sess.Task.Prompt,
		CreatedAt: sess.Task.CreatedAt,
	})
}

func (s *relayServer) handleClaimTask(w http.ResponseWriter, r *http.Request, id string) {
	token := bearerToken(r)
	var body struct {
		Agent      string `json:"agent"`
		HostOS     string `json:"hostOs"`
		HostArch   string `json:"hostArch"`
		CLIVersion string `json:"cliVersion"`
	}
	if err := decodeJSONBody(r.Body, 8*1024, &body); err != nil {
		s.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneExpiredLocked(now)

	sess, ok := s.sessions[id]
	if !ok {
		s.writeJSON(w, http.StatusNotFound, map[string]string{"error": "session not found or expired"})
		return
	}
	if !constantTimeEqual(token, sess.ConnectToken) {
		s.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "connect authorization required"})
		return
	}

	firstConnect := sess.Agent == "" && body.Agent != ""
	sess.Agent = body.Agent
	sess.HostOS = body.HostOS
	sess.HostArch = body.HostArch
	sess.CLIVersion = body.CLIVersion

	if firstConnect && sess.Status == "waiting" {
		sess.appendEventLocked(StreamEvent{
			Type:    "status",
			Status:  "waiting",
			Agent:   sess.Agent,
			Content: fmt.Sprintf("connected local agent %s (%s/%s)", sess.Agent, sess.HostOS, sess.HostArch),
			At:      now,
		})
	}

	if sess.Status != "queued" || sess.Task == nil {
		s.writeJSON(w, http.StatusAccepted, map[string]string{"status": sess.Status})
		return
	}

	claimToken, err := randomHex(16)
	if err != nil {
		s.writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "claim token generation failed"})
		return
	}
	sess.Status = "running"
	sess.ClaimToken = claimToken
	sess.ClaimExpiresAt = now.Add(claimLeaseTTL)
	sess.appendEventLocked(StreamEvent{
		TaskID:  sess.Task.TaskID,
		Type:    "status",
		Status:  "running",
		Agent:   sess.Agent,
		Content: fmt.Sprintf("claimed by %s (%s/%s)", sess.Agent, sess.HostOS, sess.HostArch),
		At:      now,
	})
	s.logger.Info("task claimed", "sessionId", id, "taskId", sess.Task.TaskID, "agent", sess.Agent)
	s.writeJSON(w, http.StatusOK, TaskPayload{
		TaskID:     sess.Task.TaskID,
		ClaimToken: claimToken,
		Prompt:     sess.Task.Prompt,
		CreatedAt:  sess.Task.CreatedAt,
	})
}

// Only agent-output event types are accepted from the connector; lifecycle
// status/done events are emitted exclusively by the relay itself.
func isValidClientStreamEventType(t string) bool {
	switch t {
	case "thinking", "delta", "tool", "stderr":
		return true
	default:
		return false
	}
}

func (s *relayServer) handleAppendEvents(w http.ResponseWriter, r *http.Request, id string) {
	token := bearerToken(r)
	var body struct {
		TaskID     string `json:"taskId"`
		ClaimToken string `json:"claimToken"`
		Events     []struct {
			Type    string `json:"type"`
			Content string `json:"content"`
			Tool    string `json:"tool,omitempty"`
		} `json:"events"`
	}
	if err := decodeJSONBody(r.Body, maxEventBatchBodyBytes, &body); err != nil {
		s.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if len(body.Events) == 0 || len(body.Events) > maxEventsPerBatch {
		s.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "events batch must contain 1–64 items"})
		return
	}

	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneExpiredLocked(now)

	sess, ok := s.sessions[id]
	if !ok {
		s.writeJSON(w, http.StatusNotFound, map[string]string{"error": "session not found or expired"})
		return
	}
	if !constantTimeEqual(token, sess.ConnectToken) {
		s.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "connect authorization required"})
		return
	}
	if sess.Status != "running" || sess.Task == nil || sess.Task.TaskID != body.TaskID || !constantTimeEqual(body.ClaimToken, sess.ClaimToken) {
		s.writeJSON(w, http.StatusConflict, map[string]string{"error": "task is not actively claimed by this caller"})
		return
	}

	sess.ClaimExpiresAt = now.Add(claimLeaseTTL)

	var lastSeq int64
	for _, item := range body.Events {
		if !isValidClientStreamEventType(item.Type) {
			continue
		}
		if item.Content == "" && item.Tool == "" {
			continue
		}
		content := item.Content
		if len(content) > 32*1024 {
			content = content[:32*1024]
		}
		tool := item.Tool
		if len(tool) > 128 {
			tool = tool[:128]
		}
		ev := sess.appendEventLocked(StreamEvent{
			TaskID:  body.TaskID,
			Type:    item.Type,
			Content: content,
			Tool:    tool,
			Agent:   sess.Agent,
			At:      now,
		})
		lastSeq = ev.Seq
	}

	s.writeJSON(w, http.StatusOK, map[string]any{"lastSeq": lastSeq})
}

func (s *relayServer) handleCompleteTask(w http.ResponseWriter, r *http.Request, id string) {
	token := bearerToken(r)
	var body struct {
		TaskID     string `json:"taskId"`
		ClaimToken string `json:"claimToken"`
		Agent      string `json:"agent"`
		Status     string `json:"status"`
		ExitCode   int    `json:"exitCode"`
		Output     string `json:"output"`
		DurationMs int64  `json:"durationMs"`
	}
	if err := decodeJSONBody(r.Body, maxCompleteBodyBytes, &body); err != nil {
		s.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if body.Status != "completed" && body.Status != "failed" {
		s.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "status must be completed or failed"})
		return
	}

	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneExpiredLocked(now)

	sess, ok := s.sessions[id]
	if !ok {
		s.writeJSON(w, http.StatusNotFound, map[string]string{"error": "session not found or expired"})
		return
	}
	if !constantTimeEqual(token, sess.ConnectToken) {
		s.writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "connect authorization required"})
		return
	}
	if sess.Task == nil || sess.Task.TaskID != body.TaskID || !constantTimeEqual(body.ClaimToken, sess.ClaimToken) {
		s.writeJSON(w, http.StatusConflict, map[string]string{"error": "invalid taskId or claimToken"})
		return
	}

	if (sess.Status == "completed" || sess.Status == "failed") && sess.Result != nil && sess.Result.TaskID == body.TaskID {
		s.writeJSON(w, http.StatusOK, sess.Result)
		return
	}
	if sess.Status != "running" {
		s.writeJSON(w, http.StatusConflict, map[string]string{"error": "task is not currently running"})
		return
	}

	output := body.Output
	if len(output) > maxOutputBytes {
		output = output[:maxOutputBytes]
	}

	sess.Status = body.Status
	sess.ClaimExpiresAt = time.Time{}
	sess.Result = &TaskResult{
		TaskID:      body.TaskID,
		Agent:       body.Agent,
		Status:      body.Status,
		ExitCode:    body.ExitCode,
		Output:      output,
		DurationMs:  body.DurationMs,
		CompletedAt: now,
	}
	exitCode := body.ExitCode
	sess.appendEventLocked(StreamEvent{
		TaskID:  body.TaskID,
		Type:    "done",
		Status:  body.Status,
		Agent:   body.Agent,
		Exit:    &exitCode,
		DurMs:   body.DurationMs,
		Content: output,
		At:      now,
	})
	s.logger.Info("task completed", "sessionId", id, "taskId", body.TaskID, "status", body.Status)
	s.writeJSON(w, http.StatusOK, sess.Result)
}

func decodeJSONBody(r io.Reader, limit int64, dst any) error {
	raw, err := io.ReadAll(io.LimitReader(r, limit+1))
	if err != nil {
		return errors.New("failed to read request body")
	}
	if int64(len(raw)) > limit {
		return errors.New("request body too large")
	}
	if err := json.Unmarshal(raw, dst); err != nil {
		return errors.New("invalid JSON payload")
	}
	return nil
}

func main() {
	addr := os.Getenv("WUSE_RELAY_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8787"
	}
	corsOrigin := os.Getenv("WUSE_RELAY_CORS_ORIGIN")
	if corsOrigin == "" {
		corsOrigin = "https://wuse.dev,http://localhost:5173,http://127.0.0.1:5173"
	}
	trustProxy := os.Getenv("WUSE_RELAY_TRUST_PROXY") == "1"

	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	srv := &http.Server{
		Addr:              addr,
		Handler:           newRelayServer(corsOrigin, trustProxy, logger),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      0, // SSE streams are long-lived; non-SSE routes set per-request deadlines.
		IdleTimeout:       90 * time.Second,
	}

	logger.Info("wuse-relay listening", "addr", addr, "corsOrigin", corsOrigin, "apiKeyRequired", false)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		fmt.Fprintf(os.Stderr, "relay error: %v\n", err)
		os.Exit(1)
	}
}
