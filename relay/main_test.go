package main

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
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
