//go:build !windows

package main

import (
	"bytes"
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

	// Concurrent first fetch should coalesce via inflight singleflight.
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

	// Second search should hit cache.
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

func TestValidateQuery(t *testing.T) {
	if _, err := validateQuery("   "); err == nil {
		t.Fatal("expected error for blank query")
	}
	if _, err := validateQuery(strings.Repeat("a", 121)); err == nil {
		t.Fatal("expected error for >120 rune query")
	}
	if q, err := validateQuery("  BYOA "); err != nil || q != "BYOA" {
		t.Fatalf("unexpected validateQuery result: %q, %v", q, err)
	}
}

func TestDaemonAndMCPIntegration(t *testing.T) {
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

	// Wait until socket responds.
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

	// Test MCP stdio protocol against running daemon, including error codes and ID validation.
	mcpInput := strings.Join([]string{
		`{not json`,
		`[1,2,3]`,
		`{"jsonrpc":"2.0","id":true,"method":"ping"}`,
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}`,
		`{"jsonrpc":"2.0","id":2,"method":"ping"}`,
		`{"jsonrpc":"2.0","id":3,"method":"tools/list"}`,
		`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"search_ricky","arguments":{"query":"BYOA"}}}`,
		`{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"search_ricky","arguments":{"query":""}}}`,
	}, "\n") + "\n"

	var mcpOut bytes.Buffer
	if err := runMCP(paths, strings.NewReader(mcpInput), &mcpOut); err != nil {
		t.Fatalf("runMCP failed: %v", err)
	}

	lines := strings.Split(strings.TrimSpace(mcpOut.String()), "\n")
	if len(lines) != 8 {
		t.Fatalf("expected 8 JSON-RPC responses, got %d: %s", len(lines), mcpOut.String())
	}
	if !strings.Contains(lines[0], `-32700`) {
		t.Fatalf("expected -32700 for malformed JSON: %s", lines[0])
	}
	if !strings.Contains(lines[1], `-32600`) {
		t.Fatalf("expected -32600 for non-object JSON: %s", lines[1])
	}
	if !strings.Contains(lines[2], `-32600`) || !strings.Contains(lines[2], `"id":null`) {
		t.Fatalf("expected -32600 with null id for boolean id: %s", lines[2])
	}
	if !strings.Contains(lines[3], `"protocolVersion":"2025-06-18"`) {
		t.Fatalf("bad initialize response: %s", lines[3])
	}
	if !strings.Contains(lines[5], `"search_ricky"`) {
		t.Fatalf("bad tools/list response: %s", lines[5])
	}
	if !strings.Contains(lines[6], `Bring Your Own Agent`) {
		t.Fatalf("bad tools/call response: %s", lines[6])
	}
	if !strings.Contains(lines[7], `-32602`) {
		t.Fatalf("expected -32602 for empty query: %s", lines[7])
	}

	// Stop daemon cleanly.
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

	// Verify logs were written.
	logLines, err := readTailLines(paths.log, 10)
	if err != nil || len(logLines) == 0 {
		t.Fatalf("expected daemon logs, got %v, %v", logLines, err)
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

	// Run 8 concurrent `wuse daemon start` commands; all must observe the exact same PID.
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

	// Cleanup daemon via `wuse daemon stop`.
	stopCmd := exec.Command(bin, "daemon", "stop")
	stopCmd.Env = env
	if out, err := stopCmd.CombinedOutput(); err != nil {
		t.Fatalf("daemon stop failed: %v\n%s", err, out)
	}

	// Check version --json and mcp-config.
	verCmd := exec.Command(bin, "version", "--json")
	verOut, err := verCmd.CombinedOutput()
	if err != nil || !strings.Contains(string(verOut), `"version"`) {
		t.Fatalf("version --json failed: %v\n%s", err, verOut)
	}

	cfgCmd := exec.Command(bin, "mcp-config")
	cfgOut, err := cfgCmd.CombinedOutput()
	if err != nil || !strings.Contains(string(cfgOut), `"mcpServers"`) || !strings.Contains(string(cfgOut), bin) {
		t.Fatalf("mcp-config failed: %v\n%s", err, cfgOut)
	}
}
