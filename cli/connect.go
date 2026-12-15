//go:build !windows

package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	defaultRelayURL    = "https://wuse.dev"
	connectPollEvery   = 1500 * time.Millisecond
	connectWaitMax     = 2 * time.Minute
	taskExecTimeout    = 3 * time.Minute
	maxTaskOutputBytes = 64 * 1024
)

var (
	validSessionIDRe = regexp.MustCompile(`^[A-Za-z0-9_-]{6,40}$`)
	validTokenRe     = regexp.MustCompile(`^[A-Fa-f0-9]{24,128}$`)
)

type claimRequest struct {
	Agent      string `json:"agent"`
	HostOS     string `json:"hostOs"`
	HostArch   string `json:"hostArch"`
	CLIVersion string `json:"cliVersion"`
}

type claimedTask struct {
	TaskID     string `json:"taskId"`
	ClaimToken string `json:"claimToken,omitempty"`
	Prompt     string `json:"prompt"`
}

type completeRequest struct {
	TaskID     string `json:"taskId"`
	ClaimToken string `json:"claimToken"`
	Agent      string `json:"agent"`
	Status     string `json:"status"`
	ExitCode   int    `json:"exitCode"`
	Output     string `json:"output"`
	DurationMs int64  `json:"durationMs"`
}

type connectOptions struct {
	relayURL     *url.URL
	sessionID    string
	connectToken string
	runtime      DetectedRuntime
	dryRun       bool
	autoApprove  bool
	workDir      string
	confirmIn    io.Reader
}

func validateRelayURL(raw string) (*url.URL, error) {
	u, err := url.Parse(strings.TrimRight(raw, "/"))
	if err != nil || u.Scheme == "" || u.Host == "" {
		return nil, fmt.Errorf("invalid relay URL %q", raw)
	}
	if u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return nil, errors.New("relay URL must not contain credentials, query parameters, or fragments")
	}
	if u.Path != "" && u.Path != "/" {
		return nil, errors.New("relay URL must be a base origin without a path")
	}
	u.Path = ""
	host := u.Hostname()
	if u.Scheme == "https" {
		return u, nil
	}
	if u.Scheme == "http" && (host == "127.0.0.1" || host == "localhost" || host == "::1") {
		return u, nil
	}
	return nil, errors.New("relay URL must use https:// (http:// is allowed only for localhost)")
}

func parsePairingTarget(raw, flagToken string) (sessionID, token string, err error) {
	if strings.Contains(raw, ".") {
		parts := strings.SplitN(raw, ".", 2)
		sessionID = parts[0]
		token = parts[1]
	} else {
		sessionID = raw
		token = flagToken
	}
	if token == "" {
		token = os.Getenv("WUSE_CONNECT_TOKEN")
	}
	if !validSessionIDRe.MatchString(sessionID) {
		return "", "", errors.New("session ID must be 6–40 alphanumeric, dash, or underscore characters")
	}
	if !validTokenRe.MatchString(token) {
		return "", "", errors.New("connect token required (pass <sessionId>.<connectToken>, --token, or WUSE_CONNECT_TOKEN)")
	}
	return sessionID, token, nil
}

func cmdConnect(args []string) error {
	if len(args) == 0 {
		return errors.New("usage: wuse connect <sessionId.connectToken> [--relay URL] [--agent auto|claude|codex|opencode|gemini] [--dry-run] [--yes]")
	}

	var rawTarget string
	var flagToken string
	var workDir string
	relayRaw := os.Getenv("WUSE_RELAY_URL")
	if relayRaw == "" {
		relayRaw = defaultRelayURL
	}
	requestedAgent := "auto"
	dryRun := false
	autoApprove := false

	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "--relay":
			if i+1 >= len(args) {
				return errors.New("--relay requires a URL")
			}
			i++
			relayRaw = args[i]
		case "--agent":
			if i+1 >= len(args) {
				return errors.New("--agent requires a runtime name")
			}
			i++
			requestedAgent = args[i]
		case "--token":
			if i+1 >= len(args) {
				return errors.New("--token requires a value")
			}
			i++
			flagToken = args[i]
		case "--cwd":
			if i+1 >= len(args) {
				return errors.New("--cwd requires a directory path")
			}
			i++
			workDir = args[i]
		case "--dry-run":
			dryRun = true
		case "--yes", "-y":
			autoApprove = true
		default:
			if strings.HasPrefix(args[i], "-") {
				return fmt.Errorf("unknown flag %q", args[i])
			}
			if rawTarget != "" {
				return fmt.Errorf("unexpected extra argument %q", args[i])
			}
			rawTarget = args[i]
		}
	}

	sessionID, connectToken, err := parsePairingTarget(rawTarget, flagToken)
	if err != nil {
		return err
	}
	relayURL, err := validateRelayURL(relayRaw)
	if err != nil {
		return err
	}

	detected := probeRuntimes()
	var selected DetectedRuntime
	if dryRun && len(detected) == 0 {
		name := requestedAgent
		if name == "auto" {
			name = "claude"
		}
		selected = DetectedRuntime{Name: name, Binary: name, Ready: false}
	} else {
		selected, err = resolveRuntime(requestedAgent, detected)
		if err != nil {
			return err
		}
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	return runConnectLoop(ctx, connectOptions{
		relayURL:     relayURL,
		sessionID:    sessionID,
		connectToken: connectToken,
		runtime:      selected,
		dryRun:       dryRun,
		autoApprove:  autoApprove,
		workDir:      workDir,
		confirmIn:    os.Stdin,
	})
}

func isTerminal(f *os.File) bool {
	info, err := f.Stat()
	if err != nil {
		return false
	}
	return info.Mode()&os.ModeCharDevice != 0
}

func confirmRemoteTask(in io.Reader, agentName, prompt string) (bool, error) {
	fmt.Fprintf(os.Stderr, "\nRemote task received for %s:\n  %s\n", agentName, prompt)
	fmt.Fprint(os.Stderr, "Execute locally in an isolated temp directory and upload output to relay? [y/N]: ")
	reader := bufio.NewReader(in)
	line, err := reader.ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return false, err
	}
	ans := strings.ToLower(strings.TrimSpace(line))
	return ans == "y" || ans == "yes", nil
}

func minimalAgentEnv(runtimeName string) []string {
	allow := []string{"HOME", "PATH", "USER", "LOGNAME", "TERM", "LANG", "LC_ALL", "TMPDIR", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME"}
	switch runtimeName {
	case "claude":
		allow = append(allow, "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "CLAUDE_CONFIG_DIR")
	case "codex":
		allow = append(allow, "OPENAI_API_KEY", "OPENAI_BASE_URL", "CODEX_HOME")
	case "gemini":
		allow = append(allow, "GEMINI_API_KEY", "GOOGLE_API_KEY")
	case "opencode":
		allow = append(allow, "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "OPENROUTER_API_KEY")
	}
	env := make([]string, 0, len(allow))
	for _, key := range allow {
		if val, ok := os.LookupEnv(key); ok {
			env = append(env, key+"="+val)
		}
	}
	return env
}

func runConnectLoop(ctx context.Context, opts connectOptions) error {
	client := &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return errors.New("redirects are not allowed")
		},
	}

	previewEndpoint := opts.relayURL.JoinPath("api", "byoa", "sessions", opts.sessionID, "preview").String()
	claimEndpoint := opts.relayURL.JoinPath("api", "byoa", "sessions", opts.sessionID, "claim").String()
	eventsEndpoint := opts.relayURL.JoinPath("api", "byoa", "sessions", opts.sessionID, "events").String()
	completeEndpoint := opts.relayURL.JoinPath("api", "byoa", "sessions", opts.sessionID, "complete").String()

	// Never log connectToken or claimToken.
	fmt.Fprintf(os.Stderr, "wuse connect: session=%s agent=%s relay=%s (foreground · dry-run=%v)\n",
		opts.sessionID, opts.runtime.Name, opts.relayURL.String(), opts.dryRun)

	if opts.dryRun {
		return runDryRunPreview(ctx, client, previewEndpoint, opts)
	}

	deadline := time.Now().Add(connectWaitMax)
	var task claimedTask
	for {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if time.Now().After(deadline) {
			return errors.New("timed out waiting for a task from the session")
		}

		body, _ := json.Marshal(claimRequest{
			Agent:      opts.runtime.Name,
			HostOS:     runtime.GOOS,
			HostArch:   runtime.GOARCH,
			CLIVersion: version,
		})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, claimEndpoint, bytes.NewReader(body))
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+opts.connectToken)
		req.Header.Set("User-Agent", "wuse-cli/"+version)

		resp, err := client.Do(req)
		if err != nil {
			return fmt.Errorf("connect to relay: %w", err)
		}
		raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxTaskOutputBytes))
		resp.Body.Close()

		switch resp.StatusCode {
		case http.StatusOK:
			if err := json.Unmarshal(raw, &task); err != nil || task.TaskID == "" || task.ClaimToken == "" || task.Prompt == "" {
				return errors.New("invalid task payload from relay")
			}
			goto execute
		case http.StatusAccepted:
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(connectPollEvery):
			}
		case http.StatusUnauthorized, http.StatusForbidden:
			return errors.New("invalid connect token for this session")
		case http.StatusTooManyRequests:
			return errors.New("relay rate limit exceeded; retry shortly")
		case http.StatusNotFound:
			return errors.New("session not found or expired")
		default:
			return fmt.Errorf("relay returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(raw)))
		}
	}

execute:
	if !opts.autoApprove {
		if opts.confirmIn == os.Stdin && !isTerminal(os.Stdin) {
			return errors.New("refusing to execute remote prompt without TTY confirmation (pass --yes to approve explicitly)")
		}
		ok, err := confirmRemoteTask(opts.confirmIn, opts.runtime.Name, task.Prompt)
		if err != nil {
			return fmt.Errorf("read confirmation: %w", err)
		}
		if !ok {
			return reportCompletion(ctx, client, completeEndpoint, opts.connectToken, completeRequest{
				TaskID:     task.TaskID,
				ClaimToken: task.ClaimToken,
				Agent:      opts.runtime.Name,
				Status:     "failed",
				ExitCode:   130,
				Output:     "execution declined by local user",
				DurationMs: 0,
			})
		}
	}

	started := time.Now()
	agentArgs, err := buildAgentArgs(opts.runtime.Name, task.Prompt)
	if err != nil {
		return err
	}

	runDir := opts.workDir
	if runDir == "" {
		tmpWork, mkErr := os.MkdirTemp("", "wuse-byoa-*")
		if mkErr != nil {
			return fmt.Errorf("create isolated workdir: %w", mkErr)
		}
		defer os.RemoveAll(tmpWork)
		runDir = tmpWork
	}

	execCtx, cancel := context.WithTimeout(ctx, taskExecTimeout)
	defer cancel()

	cmd := exec.CommandContext(execCtx, opts.runtime.Path, agentArgs...)
	cmd.Dir = runDir
	cmd.Env = minimalAgentEnv(opts.runtime.Name)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error {
		if cmd.Process == nil {
			return nil
		}
		return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
	cmd.WaitDelay = 3 * time.Second

	outR, outW, err := os.Pipe()
	if err != nil {
		return fmt.Errorf("open stdout pipe: %w", err)
	}
	errR, errW, err := os.Pipe()
	if err != nil {
		_ = outR.Close()
		_ = outW.Close()
		return fmt.Errorf("open stderr pipe: %w", err)
	}
	cmd.Stdout = outW
	cmd.Stderr = errW

	batcher := newStreamBatcher(func(sendCtx context.Context, items []streamItem) error {
		return postStreamEvents(sendCtx, client, eventsEndpoint, opts.connectToken, task.TaskID, task.ClaimToken, items)
	})

	var (
		outMu     sync.Mutex
		deltaBuf  limitedBuffer
		stderrBuf limitedBuffer
	)
	deltaBuf.limit = maxTaskOutputBytes
	stderrBuf.limit = maxTaskOutputBytes

	if err := cmd.Start(); err != nil {
		_ = outR.Close()
		_ = outW.Close()
		_ = errR.Close()
		_ = errW.Close()
		batcher.Close()
		return reportCompletion(ctx, client, completeEndpoint, opts.connectToken, completeRequest{
			TaskID:     task.TaskID,
			ClaimToken: task.ClaimToken,
			Agent:      opts.runtime.Name,
			Status:     "failed",
			ExitCode:   1,
			Output:     err.Error(),
			DurationMs: time.Since(started).Milliseconds(),
		})
	}
	// Close parent write ends immediately so EOF is observed once the child exits.
	_ = outW.Close()
	_ = errW.Close()

	parser := newStreamParser(opts.runtime.Name)
	var pipeWG sync.WaitGroup
	pipeWG.Add(2)

	go func() {
		defer pipeWG.Done()
		reader := bufio.NewReaderSize(outR, streamInitialBufBytes)
		for {
			rawLine, readErr := readStreamLine(reader)
			if len(rawLine) > 0 {
				items := parser.ParseLine(string(rawLine))
				for _, item := range items {
					batcher.Add(item)
					if item.Type == "delta" {
						outMu.Lock()
						_, _ = deltaBuf.Write([]byte(item.Content))
						outMu.Unlock()
					}
				}
			}
			if readErr != nil {
				if errors.Is(readErr, bufio.ErrTooLong) {
					batcher.Add(streamItem{Type: "stderr", Content: "[skipped oversized stream line > 8 MiB]\n"})
					continue
				}
				return
			}
		}
	}()

	go func() {
		defer pipeWG.Done()
		reader := bufio.NewReaderSize(errR, 64*1024)
		for {
			rawLine, readErr := readStreamLine(reader)
			if len(rawLine) > 0 {
				line := string(rawLine) + "\n"
				batcher.Add(streamItem{Type: "stderr", Content: line})
				outMu.Lock()
				_, _ = stderrBuf.Write([]byte(line))
				outMu.Unlock()
			}
			if readErr != nil {
				if errors.Is(readErr, bufio.ErrTooLong) {
					continue
				}
				return
			}
		}
	}()

	// Wait for the agent process first, then kill any surviving process-group
	// descendants and bound the pipe drain so inherited FDs never hang /complete.
	waitErr := cmd.Wait()
	if cmd.Process != nil {
		_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
	pipesDone := make(chan struct{})
	go func() {
		pipeWG.Wait()
		close(pipesDone)
	}()
	select {
	case <-pipesDone:
	case <-time.After(500 * time.Millisecond):
		_ = outR.Close()
		_ = errR.Close()
		<-pipesDone
	}
	_ = outR.Close()
	_ = errR.Close()
	batcher.Close()

	status := "completed"
	exitCode := 0
	var output string
	if waitErr != nil {
		status = "failed"
		var exitErr *exec.ExitError
		if errors.As(waitErr, &exitErr) {
			exitCode = exitErr.ExitCode()
		} else {
			exitCode = 1
		}
		if deltaBuf.Len() > 0 {
			output = deltaBuf.String()
		} else if stderrBuf.Len() > 0 {
			output = stderrBuf.String()
		} else {
			output = waitErr.Error()
		}
	} else {
		output = deltaBuf.String()
	}

	return reportCompletion(ctx, client, completeEndpoint, opts.connectToken, completeRequest{
		TaskID:     task.TaskID,
		ClaimToken: task.ClaimToken,
		Agent:      opts.runtime.Name,
		Status:     status,
		ExitCode:   exitCode,
		Output:     strings.TrimSpace(output),
		DurationMs: time.Since(started).Milliseconds(),
	})
}

func runDryRunPreview(ctx context.Context, client *http.Client, previewEndpoint string, opts connectOptions) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, previewEndpoint, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+opts.connectToken)
	req.Header.Set("User-Agent", "wuse-cli/"+version)

	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("preview session: %w", err)
	}
	defer resp.Body.Close()

	raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxTaskOutputBytes))
	switch resp.StatusCode {
	case http.StatusOK:
		var task claimedTask
		if err := json.Unmarshal(raw, &task); err != nil || task.Prompt == "" {
			return errors.New("invalid preview payload from relay")
		}
		agentArgs, err := buildAgentArgs(opts.runtime.Name, task.Prompt)
		if err != nil {
			agentArgs = []string{"-p", "--", task.Prompt}
		}
		return json.NewEncoder(os.Stdout).Encode(map[string]any{
			"dryRun":  true,
			"taskId":  task.TaskID,
			"agent":   opts.runtime.Name,
			"command": append([]string{opts.runtime.Binary}, agentArgs...),
			"note":    "read-only preview; task remains queued on relay",
		})
	case http.StatusAccepted:
		return json.NewEncoder(os.Stdout).Encode(map[string]any{
			"dryRun": true,
			"status": "waiting",
			"note":   "no queued task yet; session left untouched",
		})
	case http.StatusUnauthorized, http.StatusForbidden:
		return errors.New("invalid connect token for this session")
	case http.StatusNotFound:
		return errors.New("session not found or expired")
	default:
		return fmt.Errorf("relay returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}
}

func reportCompletion(ctx context.Context, client *http.Client, endpoint, connectToken string, result completeRequest) error {
	payload, _ := json.Marshal(result)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+connectToken)
	req.Header.Set("User-Agent", "wuse-cli/"+version)

	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("report result to relay: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("relay rejected completion (HTTP %d): %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}

	return json.NewEncoder(os.Stdout).Encode(map[string]any{
		"taskId":     result.TaskID,
		"agent":      result.Agent,
		"status":     result.Status,
		"exitCode":   result.ExitCode,
		"output":     result.Output,
		"durationMs": result.DurationMs,
	})
}

type limitedBuffer struct {
	buf       bytes.Buffer
	limit     int
	truncated bool
}

func (b *limitedBuffer) Write(p []byte) (int, error) {
	if b.buf.Len() < b.limit {
		remain := b.limit - b.buf.Len()
		if len(p) > remain {
			_, _ = b.buf.Write(p[:remain])
			b.truncated = true
		} else {
			_, _ = b.buf.Write(p)
		}
	} else {
		b.truncated = true
	}
	return len(p), nil
}

func (b *limitedBuffer) Len() int {
	return b.buf.Len()
}

func (b *limitedBuffer) String() string {
	if b.truncated {
		return b.buf.String() + "\n... [output truncated at 64 KiB]"
	}
	return b.buf.String()
}
