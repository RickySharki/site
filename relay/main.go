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
	generalRatePerMin      = 120
	generalRateBurst       = 20
	createSessionPerMin    = 10
	createSessionBurst     = 3
)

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
			// Evict oldest single entry to keep memory strictly bounded.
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
	corsOrigin    string
	trustProxy    bool
	logger        *slog.Logger
}

func newRelayServer(corsOrigin string, trustProxy bool, logger *slog.Logger) *relayServer {
	return &relayServer{
		sessions:      make(map[string]*sessionRecord),
		limiter:       newRateLimiter(generalRatePerMin, generalRateBurst),
		createLimiter: newRateLimiter(createSessionPerMin, createSessionBurst),
		corsOrigin:    corsOrigin,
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

func (s *relayServer) pruneExpiredLocked(now time.Time) {
	for id, sess := range s.sessions {
		if now.After(sess.ExpiresAt) {
			delete(s.sessions, id)
			continue
		}
		if sess.Status == "running" && !sess.ClaimExpiresAt.IsZero() && now.After(sess.ClaimExpiresAt) {
			sess.Status = "queued"
			sess.ClaimToken = ""
			sess.ClaimExpiresAt = time.Time{}
		}
	}
}

func (s *relayServer) clientIP(r *http.Request) string {
	peerHost, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		peerHost = r.RemoteAddr
	}
	peerAddr, peerErr := netip.ParseAddr(peerHost)

	// Trust X-Real-IP only when explicitly enabled AND the TCP peer is loopback
	// (an Nginx reverse proxy on the same host overwriting X-Real-IP).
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
	if s.corsOrigin != "" {
		w.Header().Set("Access-Control-Allow-Origin", s.corsOrigin)
		w.Header().Set("Vary", "Origin")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
	}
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
	case len(parts) == 2 && parts[1] == "tasks" && r.Method == http.MethodPost:
		s.handleCreateTask(w, r, id)
	case len(parts) == 2 && parts[1] == "preview" && r.Method == http.MethodGet:
		s.handlePreviewTask(w, r, id)
	case len(parts) == 2 && parts[1] == "claim" && r.Method == http.MethodPost:
		s.handleClaimTask(w, r, id)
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
	}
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
		Task:       taskView,
		Result:     sess.Result,
	})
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

	sess.Agent = body.Agent
	sess.HostOS = body.HostOS
	sess.HostArch = body.HostArch
	sess.CLIVersion = body.CLIVersion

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
	s.logger.Info("task claimed", "sessionId", id, "taskId", sess.Task.TaskID, "agent", sess.Agent)
	s.writeJSON(w, http.StatusOK, TaskPayload{
		TaskID:     sess.Task.TaskID,
		ClaimToken: claimToken,
		Prompt:     sess.Task.Prompt,
		CreatedAt:  sess.Task.CreatedAt,
	})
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

	// Idempotent completion retry for the same active claim.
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
		corsOrigin = "https://wuse.dev"
	}
	trustProxy := os.Getenv("WUSE_RELAY_TRUST_PROXY") == "1"

	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	srv := &http.Server{
		Addr:              addr,
		Handler:           newRelayServer(corsOrigin, trustProxy, logger),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	logger.Info("wuse-relay listening", "addr", addr, "corsOrigin", corsOrigin, "apiKeyRequired", false)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		fmt.Fprintf(os.Stderr, "relay error: %v\n", err)
		os.Exit(1)
	}
}
