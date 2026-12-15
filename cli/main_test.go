//go:build !windows

package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

const sampleProfile = `# Ricky (Full Agent Context)

> English and Chinese reference for Ricky.

## BYOA

Bring Your Own Agent workflow across cloud and local sandbox.

## Plug & Play

Try wuse-cli with your own agent.

## Retrieval Index

- /llms.txt
`

func newShortTempDir(t *testing.T) string {
	t.Helper()
	dir, err := os.MkdirTemp("/tmp", "wuse-*")
	if err != nil {
		t.Fatalf("mkdtemp: %v", err)
	}
	if err := os.Chmod(dir, 0o700); err != nil {
		t.Fatalf("chmod: %v", err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	return dir
}

func TestProfileSearchAndCache(t *testing.T) {
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte(sampleProfile))
	}))
	defer srv.Close()

	prev := profileSourceURL
	profileSourceURL = srv.URL
	defer func() { profileSourceURL = prev }()

	store := newProfileStore()

	var wg sync.WaitGroup
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			res, err := store.search(context.Background(), "BYOA")
			if err != nil {
				t.Errorf("search failed: %v", err)
				return
			}
			if len(res.Matches) != 1 || res.Matches[0].Title != "BYOA" {
				t.Errorf("unexpected matches: %+v", res.Matches)
			}
		}()
	}
	wg.Wait()

	if got := hits.Load(); got != 1 {
		t.Fatalf("expected 1 upstream fetch, got %d", got)
	}

	res, err := store.search(context.Background(), "wuse-cli")
	if err != nil {
		t.Fatalf("cached search failed: %v", err)
	}
	if !res.Cached {
		t.Fatalf("expected cached=true")
	}
	if len(res.Matches) != 1 || res.Matches[0].Title != "Plug & Play" {
		t.Fatalf("unexpected cached matches: %+v", res.Matches)
	}
}

func TestValidateQueryAndRelayURL(t *testing.T) {
	if _, err := validateQuery("   "); err == nil {
		t.Fatal("expected error for blank query")
	}
	if _, err := validateQuery(strings.Repeat("a", 121)); err == nil {
		t.Fatal("expected error for >120 rune query")
	}
	if q, err := validateQuery("  BYOA "); err != nil || q != "BYOA" {
		t.Fatalf("unexpected validateQuery result: %q, %v", q, err)
	}

	if _, err := validateRelayURL("https://relay.wuse.dev/"); err != nil {
		t.Fatalf("expected https relay URL to pass: %v", err)
	}
	if _, err := validateRelayURL("http://127.0.0.1:8787"); err != nil {
		t.Fatalf("expected localhost http relay URL to pass: %v", err)
	}
	for _, bad := range []string{
		"http://example.com",
		"https://user:pass@relay.wuse.dev",
		"https://relay.wuse.dev?foo=bar",
		"https://relay.wuse.dev#frag",
		"https://relay.wuse.dev/extra",
	} {
		if _, err := validateRelayURL(bad); err == nil {
			t.Fatalf("expected relay URL %q to be rejected", bad)
		}
	}
}

func TestDaemonLifecycleAndLogs(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(sampleProfile))
	}))
	defer srv.Close()

	prev := profileSourceURL
	profileSourceURL = srv.URL
	defer func() { profileSourceURL = prev }()

	dir := newShortTempDir(t)
	paths := daemonPaths{
		dir:    dir,
		socket: filepath.Join(dir, "v2.sock"),
		lock:   filepath.Join(dir, "daemon.lock"),
		log:    filepath.Join(dir, "daemon.log"),
	}

	done := make(chan error, 1)
	go func() {
		done <- runDaemonForeground(paths)
	}()

	var statusResp ipcResponse
	var err error
	for i := 0; i < 40; i++ {
		statusResp, err = sendIPC(paths, ipcRequest{Action: "status"})
		if err == nil {
			break
		}
		time.Sleep(25 * time.Millisecond)
	}
	if err != nil {
		t.Fatalf("daemon did not become ready: %v", err)
	}
	if statusResp.Status == nil || statusResp.Status.Status != "running" {
		t.Fatalf("unexpected status: %+v", statusResp)
	}

	searchResp, err := sendIPC(paths, ipcRequest{Action: "search", Query: "BYOA"})
	if err != nil || searchResp.Search == nil || len(searchResp.Search.Matches) != 1 {
		t.Fatalf("unexpected search response: %+v, %v", searchResp, err)
	}

	stopResp, err := sendIPC(paths, ipcRequest{Action: "stop"})
	if err != nil || stopResp.Status == nil || stopResp.Status.Status != "stopped" {
		t.Fatalf("stop failed: %+v, %v", stopResp, err)
	}

	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("daemon exited with error: %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("daemon did not exit after stop")
	}

	logLines, err := readTailLines(paths.log, 10)
	if err != nil || len(logLines) == 0 {
		t.Fatalf("expected daemon logs, got %v, %v", logLines, err)
	}
}

func TestConnectLoopDryRunAndExec(t *testing.T) {
	const testToken = "0123456789abcdef0123456789abcdef"
	const testClaim = "fedcba9876543210fedcba9876543210"

	var (
		completed   completeRequest
		previewHits atomic.Int32
		claims      atomic.Int32
		streamMu    sync.Mutex
		streamed    []streamItem
	)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+testToken {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch {
		case r.Method == http.MethodGet && strings.HasSuffix(r.URL.Path, "/preview"):
			previewHits.Add(1)
			_ = json.NewEncoder(w).Encode(claimedTask{
				TaskID: "task_1",
				Prompt: "-summarize BYOA",
			})
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/claim"):
			if claims.Add(1) == 1 {
				w.WriteHeader(http.StatusAccepted)
				return
			}
			_ = json.NewEncoder(w).Encode(claimedTask{
				TaskID:     "task_1",
				ClaimToken: testClaim,
				Prompt:     "-summarize BYOA",
			})
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/events"):
			var body struct {
				Events []streamItem `json:"events"`
			}
			_ = json.NewDecoder(r.Body).Decode(&body)
			streamMu.Lock()
			streamed = append(streamed, body.Events...)
			streamMu.Unlock()
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"lastSeq":1}`))
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/complete"):
			_ = json.NewDecoder(r.Body).Decode(&completed)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"ok":true}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	relayURL, err := validateRelayURL(srv.URL)
	if err != nil {
		t.Fatalf("validateRelayURL: %v", err)
	}

	dir := newShortTempDir(t)
	fakeClaude := filepath.Join(dir, "claude")
	script := "#!/bin/sh\necho \"mock-claude-ran:$*|cwd=$(pwd)\"\n"
	if err := os.WriteFile(fakeClaude, []byte(script), 0o755); err != nil {
		t.Fatalf("write fake claude: %v", err)
	}

	rt := DetectedRuntime{Name: "claude", Binary: "claude", Path: fakeClaude, Ready: true}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// 1. --dry-run must use read-only /preview and never claim or complete the task.
	if err := runConnectLoop(ctx, connectOptions{
		relayURL:     relayURL,
		sessionID:    "sess_123456",
		connectToken: testToken,
		runtime:      rt,
		dryRun:       true,
	}); err != nil {
		t.Fatalf("dry-run failed: %v", err)
	}
	if previewHits.Load() != 1 || claims.Load() != 0 || completed.TaskID != "" {
		t.Fatalf("dry-run mutated task state: previews=%d claims=%d completed=%+v",
			previewHits.Load(), claims.Load(), completed)
	}

	// 2. Real execution with explicit approval runs in an isolated temp dir with "--" boundary.
	if err := runConnectLoop(ctx, connectOptions{
		relayURL:     relayURL,
		sessionID:    "sess_123456",
		connectToken: testToken,
		runtime:      rt,
		autoApprove:  true,
	}); err != nil {
		t.Fatalf("runConnectLoop failed: %v", err)
	}
	if completed.TaskID != "task_1" || completed.ClaimToken != testClaim || completed.Status != "completed" || completed.ExitCode != 0 {
		t.Fatalf("unexpected completion payload: %+v", completed)
	}
	if !strings.Contains(completed.Output, "mock-claude-ran:-p --verbose --output-format stream-json --include-partial-messages -- -summarize BYOA") {
		t.Fatalf("unexpected agent output: %q", completed.Output)
	}
	if !strings.Contains(completed.Output, "wuse-byoa-") {
		t.Fatalf("expected isolated temp workdir, got: %q", completed.Output)
	}
	streamMu.Lock()
	gotStreamed := len(streamed)
	streamMu.Unlock()
	if gotStreamed == 0 {
		t.Fatal("expected live /events stream batches before completion")
	}
}

func TestStreamParserAndBatcher(t *testing.T) {
	// Claude stream_event partial deltas must NOT be duplicated by the subsequent assistant snapshot.
	cp := newStreamParser("claude")
	d1 := cp.ParseLine(`{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"plan"}}}`)
	d2 := cp.ParseLine(`{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"hel"}}}`)
	d3 := cp.ParseLine(`{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"lo"}}}`)
	snap := cp.ParseLine(`{"type":"assistant","message":{"content":[{"type":"thinking","thinking":"plan"},{"type":"tool_use","name":"Bash","input":{"cmd":"ls"}},{"type":"text","text":"hello"}]}}`)
	if len(d1) != 1 || d1[0].Type != "thinking" || len(d2) != 1 || len(d3) != 1 {
		t.Fatalf("unexpected partial delta parse: %+v %+v %+v", d1, d2, d3)
	}
	if len(snap) != 1 || snap[0].Type != "tool" || snap[0].Tool != "Bash" {
		t.Fatalf("expected assistant snapshot to emit only tool_use (deduping partial text/thinking), got: %+v", snap)
	}

	codexP := newStreamParser("codex")
	cItems := codexP.ParseLine(`{"type":"item.completed","item":{"type":"agent_message","text":"done from codex"}}`)
	if len(cItems) != 1 || cItems[0].Type != "delta" || !strings.Contains(cItems[0].Content, "done from codex") {
		t.Fatalf("unexpected codex parse: %+v", cItems)
	}

	var mu sync.Mutex
	var batches [][]streamItem
	batcher := newStreamBatcher(func(_ context.Context, chunk []streamItem) error {
		mu.Lock()
		batches = append(batches, chunk)
		mu.Unlock()
		return nil
	})
	batcher.Add(streamItem{Type: "delta", Content: "a"})
	batcher.Add(streamItem{Type: "delta", Content: "b"})
	batcher.Add(streamItem{Type: "tool", Tool: "search", Content: "BYOA"})
	batcher.Add(streamItem{Type: "delta", Content: "c"})
	batcher.Close()

	var merged strings.Builder
	var toolCount int
	mu.Lock()
	for _, b := range batches {
		for _, it := range b {
			if it.Type == "delta" {
				merged.WriteString(it.Content)
			}
			if it.Type == "tool" {
				toolCount++
			}
		}
	}
	mu.Unlock()
	if merged.String() != "abc" || toolCount != 1 {
		t.Fatalf("unexpected batcher output: merged=%q tools=%d", merged.String(), toolCount)
	}
}

func TestCompiledBinaryConcurrentDaemonStart(t *testing.T) {
	dir := newShortTempDir(t)
	bin := filepath.Join(dir, "wuse")

	build := exec.Command("go", "build", "-o", bin, ".")
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("go build failed: %v\n%s", err, out)
	}

	wuseHome := filepath.Join(dir, "home")
	env := append(os.Environ(), "WUSE_HOME="+wuseHome)

	const workers = 8
	pids := make([]int, workers)
	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			cmd := exec.Command(bin, "daemon", "start")
			cmd.Env = env
			out, err := cmd.CombinedOutput()
			if err != nil {
				t.Errorf("worker %d failed: %v\n%s", idx, err, out)
				return
			}
			var st daemonStatus
			if err := json.Unmarshal(out, &st); err != nil {
				t.Errorf("worker %d bad json: %v\n%s", idx, err, out)
				return
			}
			if st.Status != "running" || st.PID == 0 {
				t.Errorf("worker %d unexpected status: %+v", idx, st)
				return
			}
			pids[idx] = st.PID
		}(i)
	}
	wg.Wait()

	first := pids[0]
	if first == 0 {
		t.Fatalf("missing daemon pid: %v", pids)
	}
	for i, pid := range pids {
		if pid != first {
			t.Fatalf("expected single daemon PID %d, worker %d saw %d", first, i, pid)
		}
	}

	stopCmd := exec.Command(bin, "daemon", "stop")
	stopCmd.Env = env
	if out, err := stopCmd.CombinedOutput(); err != nil {
		t.Fatalf("daemon stop failed: %v\n%s", err, out)
	}

	verCmd := exec.Command(bin, "version", "--json")
	verOut, err := verCmd.CombinedOutput()
	if err != nil || !strings.Contains(string(verOut), `"version"`) {
		t.Fatalf("version --json failed: %v\n%s", err, verOut)
	}

	probeCmd := exec.Command(bin, "runtime", "probe", "--json")
	probeOut, err := probeCmd.CombinedOutput()
	if err != nil || !strings.Contains(string(probeOut), `"runtimes"`) {
		t.Fatalf("runtime probe --json failed: %v\n%s", err, probeOut)
	}
}
