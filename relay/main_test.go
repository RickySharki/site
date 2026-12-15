package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func doAuthReq(t *testing.T, method, url, token, body string) *http.Response {
	t.Helper()
	var r io.Reader
	if body != "" {
		r = strings.NewReader(body)
	}
	req, err := http.NewRequest(method, url, r)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("%s %s: %v", method, url, err)
	}
	return resp
}

func TestRelayFullBYOALifecycleAndRoleSeparation(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	srv := httptest.NewServer(newRelayServer("https://wuse.dev", false, logger))
	defer srv.Close()

	// 1. Create session (no API key).
	resp := doAuthReq(t, http.MethodPost, srv.URL+"/api/byoa/sessions", "", "")
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201, got %d", resp.StatusCode)
	}
	var created CreateSessionResponse
	if err := json.NewDecoder(resp.Body).Decode(&created); err != nil {
		t.Fatalf("decode session: %v", err)
	}
	if !strings.HasPrefix(created.SessionID, "sess_") || len(created.OwnerToken) != 32 || len(created.ConnectToken) != 32 {
		t.Fatalf("unexpected created session: %+v", created)
	}

	base := srv.URL + "/api/byoa/sessions/" + created.SessionID

	// 2. ConnectToken must NOT be allowed to read owner view or submit tasks.
	r := doAuthReq(t, http.MethodGet, base, created.ConnectToken, "")
	r.Body.Close()
	if r.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 when reading session with connectToken, got %d", r.StatusCode)
	}
	r = doAuthReq(t, http.MethodPost, base+"/tasks", created.ConnectToken, `{"prompt":"hijack"}`)
	r.Body.Close()
	if r.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 when submitting task with connectToken, got %d", r.StatusCode)
	}

	// 3. Owner enqueues task; second submission while queued must return 409 Conflict.
	taskResp := doAuthReq(t, http.MethodPost, base+"/tasks", created.OwnerToken, `{"prompt":"analyze BYOA"}`)
	if taskResp.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 on task enqueue, got %d", taskResp.StatusCode)
	}
	var task TaskPayload
	_ = json.NewDecoder(taskResp.Body).Decode(&task)
	taskResp.Body.Close()

	dupResp := doAuthReq(t, http.MethodPost, base+"/tasks", created.OwnerToken, `{"prompt":"overwrite"}`)
	dupResp.Body.Close()
	if dupResp.StatusCode != http.StatusConflict {
		t.Fatalf("expected 409 when overwriting queued task, got %d", dupResp.StatusCode)
	}

	// 4. Read-only /preview returns queued task without changing state.
	prevResp := doAuthReq(t, http.MethodGet, base+"/preview", created.ConnectToken, "")
	if prevResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on preview, got %d", prevResp.StatusCode)
	}
	prevResp.Body.Close()

	// 5. Local wuse connect claims task using connectToken (ownerToken must fail).
	claimBody := `{"agent":"claude","hostOs":"darwin","hostArch":"arm64","cliVersion":"0.3.0"}`
	badClaim := doAuthReq(t, http.MethodPost, base+"/claim", created.OwnerToken, claimBody)
	badClaim.Body.Close()
	if badClaim.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 when claiming with ownerToken, got %d", badClaim.StatusCode)
	}

	claimResp := doAuthReq(t, http.MethodPost, base+"/claim", created.ConnectToken, claimBody)
	if claimResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on claim, got %d", claimResp.StatusCode)
	}
	var claimed TaskPayload
	_ = json.NewDecoder(claimResp.Body).Decode(&claimed)
	claimResp.Body.Close()
	if claimed.TaskID != task.TaskID || claimed.ClaimToken == "" {
		t.Fatalf("unexpected claimed task: %+v", claimed)
	}

	// 6. Forged completion without matching claimToken must be rejected (409).
	forged := doAuthReq(t, http.MethodPost, base+"/complete", created.ConnectToken,
		`{"taskId":"`+claimed.TaskID+`","claimToken":"wrong","agent":"claude","status":"completed","exitCode":0,"output":"forged"}`)
	forged.Body.Close()
	if forged.StatusCode != http.StatusConflict {
		t.Fatalf("expected 409 for mismatched claimToken, got %d", forged.StatusCode)
	}

	// 7. Valid completion + idempotent retry both return 200.
	donePayload, _ := json.Marshal(map[string]any{
		"taskId":     claimed.TaskID,
		"claimToken": claimed.ClaimToken,
		"agent":      "claude",
		"status":     "completed",
		"exitCode":   0,
		"output":     "BYOA local execution succeeded",
		"durationMs": 420,
	})
	for attempt := 0; attempt < 2; attempt++ {
		doneResp := doAuthReq(t, http.MethodPost, base+"/complete", created.ConnectToken, string(bytes.TrimSpace(donePayload)))
		doneResp.Body.Close()
		if doneResp.StatusCode != http.StatusOK {
			t.Fatalf("attempt %d: expected 200 on complete, got %d", attempt, doneResp.StatusCode)
		}
	}

	// 8. Owner reads final session view.
	getResp := doAuthReq(t, http.MethodGet, base, created.OwnerToken, "")
	defer getResp.Body.Close()
	var finalSess SessionView
	_ = json.NewDecoder(getResp.Body).Decode(&finalSess)
	if finalSess.Status != "completed" || finalSess.Result == nil || finalSess.Result.Output != "BYOA local execution succeeded" {
		t.Fatalf("unexpected final session: %+v", finalSess)
	}
}

func TestRelayRateLimitAndProxyIP(t *testing.T) {
	rl := newRateLimiter(60, 2)
	if !rl.allow("203.0.113.1") || !rl.allow("203.0.113.1") {
		t.Fatal("first two burst requests should be allowed")
	}
	if rl.allow("203.0.113.1") {
		t.Fatal("third immediate request should be rate limited")
	}

	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	rs := newRelayServer("https://wuse.dev", true, logger)

	// Loopback peer with X-Real-IP is trusted.
	reqLoop := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	reqLoop.RemoteAddr = "127.0.0.1:54321"
	reqLoop.Header.Set("X-Real-IP", "198.51.100.7")
	if got := rs.clientIP(reqLoop); got != "198.51.100.7" {
		t.Fatalf("expected 198.51.100.7 from loopback proxy, got %q", got)
	}

	// Non-loopback peer spoofing X-Real-IP must NOT be trusted.
	reqExt := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	reqExt.RemoteAddr = "203.0.113.9:54321"
	reqExt.Header.Set("X-Real-IP", "198.51.100.7")
	if got := rs.clientIP(reqExt); got != "203.0.113.9" {
		t.Fatalf("expected peer IP 203.0.113.9 for non-loopback peer, got %q", got)
	}
}

func TestRelaySSEStreamingAndLastEventIDCatchUp(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	srv := httptest.NewServer(newRelayServer("https://wuse.dev", false, logger))
	defer srv.Close()

	resp := doAuthReq(t, http.MethodPost, srv.URL+"/api/byoa/sessions", "", "")
	var created CreateSessionResponse
	_ = json.NewDecoder(resp.Body).Decode(&created)
	resp.Body.Close()

	base := srv.URL + "/api/byoa/sessions/" + created.SessionID
	taskResp := doAuthReq(t, http.MethodPost, base+"/tasks", created.OwnerToken, `{"prompt":"stream test"}`)
	taskResp.Body.Close()

	claimResp := doAuthReq(t, http.MethodPost, base+"/claim", created.ConnectToken, `{"agent":"claude","hostOs":"darwin","hostArch":"arm64","cliVersion":"0.4.0"}`)
	var claimed TaskPayload
	_ = json.NewDecoder(claimResp.Body).Decode(&claimed)
	claimResp.Body.Close()

	// Open live SSE stream as owner.
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	sseReq, _ := http.NewRequestWithContext(ctx, http.MethodGet, base+"/stream", nil)
	sseReq.Header.Set("Authorization", "Bearer "+created.OwnerToken)
	sseResp, err := http.DefaultClient.Do(sseReq)
	if err != nil {
		t.Fatalf("open sse: %v", err)
	}
	defer sseResp.Body.Close()
	if sseResp.StatusCode != http.StatusOK || !strings.Contains(sseResp.Header.Get("Content-Type"), "text/event-stream") {
		t.Fatalf("unexpected sse response: %d %s", sseResp.StatusCode, sseResp.Header.Get("Content-Type"))
	}

	// Push a streaming batch of events while SSE is connected.
	batchBody, _ := json.Marshal(map[string]any{
		"taskId":     claimed.TaskID,
		"claimToken": claimed.ClaimToken,
		"events": []map[string]string{
			{"type": "thinking", "content": "analyzing BYOA..."},
			{"type": "tool", "tool": "search", "content": "wuse search BYOA"},
			{"type": "delta", "content": "Hello stream!"},
		},
	})
	evResp := doAuthReq(t, http.MethodPost, base+"/events", created.ConnectToken, string(batchBody))
	evResp.Body.Close()
	if evResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on /events, got %d", evResp.StatusCode)
	}

	doneBody, _ := json.Marshal(map[string]any{
		"taskId":     claimed.TaskID,
		"claimToken": claimed.ClaimToken,
		"agent":      "claude",
		"status":     "completed",
		"exitCode":   0,
		"output":     "Hello stream!",
		"durationMs": 120,
	})
	doneResp := doAuthReq(t, http.MethodPost, base+"/complete", created.ConnectToken, string(doneBody))
	doneResp.Body.Close()

	// Read SSE lines until we observe the "done" event.
	scanner := bufio.NewScanner(sseResp.Body)
	var seenDelta, seenTool, seenDone bool
	for scanner.Scan() {
		line := scanner.Text()
		if strings.Contains(line, `"Hello stream!"`) {
			seenDelta = true
		}
		if strings.Contains(line, `"tool":"search"`) {
			seenTool = true
		}
		if strings.HasPrefix(line, "event: done") {
			seenDone = true
			break
		}
	}
	if !seenDelta || !seenTool || !seenDone {
		t.Fatalf("missing expected SSE events: delta=%v tool=%v done=%v", seenDelta, seenTool, seenDone)
	}

	// Verify Last-Event-ID catch-up skips earlier events and replays only newer ones.
	catchCtx, catchCancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer catchCancel()
	catchReq, _ := http.NewRequestWithContext(catchCtx, http.MethodGet, base+"/stream", nil)
	catchReq.Header.Set("Authorization", "Bearer "+created.OwnerToken)
	catchReq.Header.Set("Last-Event-ID", "5")
	catchResp, err := http.DefaultClient.Do(catchReq)
	if err != nil {
		t.Fatalf("open catchup sse: %v", err)
	}
	defer catchResp.Body.Close()
	catchScan := bufio.NewScanner(catchResp.Body)
	var replayed []string
	for catchScan.Scan() {
		line := catchScan.Text()
		replayed = append(replayed, line)
		if strings.HasPrefix(line, "data: ") && strings.Contains(line, `"type":"done"`) {
			break
		}
	}
	joined := strings.Join(replayed, "\n")
	if strings.Contains(joined, "id: 1\n") || !strings.Contains(joined, `"type":"done"`) {
		t.Fatalf("unexpected Last-Event-ID catch-up replay: %s", joined)
	}
}

func TestRelayRetentionEvictionAndLaggingSubscriber(t *testing.T) {
	sess := &sessionRecord{
		ID:          "sess_test",
		subscribers: make(map[chan StreamEvent]struct{}),
	}
	lagCh := make(chan StreamEvent, 1)
	sess.subscribers[lagCh] = struct{}{}

	chunk := strings.Repeat("x", 16*1024)
	for i := 0; i < 30; i++ {
		sess.appendEventLocked(StreamEvent{Type: "delta", Content: chunk})
	}
	sess.appendEventLocked(StreamEvent{Type: "done", Status: "completed", Content: "final"})

	if sess.eventBytes > maxEventBytesPerSess {
		t.Fatalf("eventBytes exceeded cap: %d > %d", sess.eventBytes, maxEventBytesPerSess)
	}
	if len(sess.events) == 0 || sess.events[len(sess.events)-1].Type != "done" {
		t.Fatalf("expected terminal event retained in sliding window")
	}
	// Lagging subscriber with cap 1 must have been evicted and closed.
	if _, stillPresent := sess.subscribers[lagCh]; stillPresent {
		t.Fatal("expected lagging subscriber to be evicted")
	}
}
