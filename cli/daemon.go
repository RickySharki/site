//go:build !windows

package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
)

const (
	idleTimeout       = 10 * time.Minute
	socketTimeout     = 12 * time.Second
	maxIPCMessageSize = 256 * 1024
	maxLogBytes       = 1 * 1024 * 1024
	maxSocketPathLen  = 102
)

type daemonPaths struct {
	dir    string
	socket string
	lock   string
	log    string
}

type ipcRequest struct {
	Action string `json:"action"`
	Query  string `json:"query,omitempty"`
}

type daemonStatus struct {
	Status     string   `json:"status"`
	Version    string   `json:"version,omitempty"`
	Commit     string   `json:"commit,omitempty"`
	PID        int      `json:"pid,omitempty"`
	Searches   int64    `json:"searches,omitempty"`
	UptimeSec  int64    `json:"uptime,omitempty"`
	Cached     bool     `json:"cached,omitempty"`
	FetchedAt  string   `json:"fetchedAt,omitempty"`
	Runtimes   []string `json:"runtimes,omitempty"`
	SocketPath string   `json:"socketPath,omitempty"`
	LogPath    string   `json:"logPath,omitempty"`
}

type ipcResponse struct {
	Status *daemonStatus `json:"status,omitempty"`
	Search *SearchResult `json:"search,omitempty"`
	Error  string        `json:"error,omitempty"`
}

func resolveDaemonPaths() (daemonPaths, error) {
	dir := os.Getenv("WUSE_HOME")
	if dir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return daemonPaths{}, fmt.Errorf("resolve home directory: %w", err)
		}
		dir = filepath.Join(home, ".wuse-cli")
	}
	sock := filepath.Join(dir, "v2.sock")
	if len(sock) > maxSocketPathLen {
		return daemonPaths{}, fmt.Errorf("socket path too long (%d > %d): %s", len(sock), maxSocketPathLen, sock)
	}
	return daemonPaths{
		dir:    dir,
		socket: sock,
		lock:   filepath.Join(dir, "daemon.lock"),
		log:    filepath.Join(dir, "daemon.log"),
	}, nil
}

func ensurePrivateDir(dir string) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("create state directory: %w", err)
	}
	info, err := os.Lstat(dir)
	if err != nil {
		return fmt.Errorf("stat state directory: %w", err)
	}
	if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return fmt.Errorf("expected a private directory at %s", dir)
	}
	st, ok := info.Sys().(*syscall.Stat_t)
	if !ok || int(st.Uid) != os.Getuid() || info.Mode().Perm()&0o077 != 0 {
		return fmt.Errorf("expected %s to be owned by current user with 0700 permissions", dir)
	}
	return nil
}

func openDaemonLog(logPath string) (*os.File, error) {
	if info, err := os.Stat(logPath); err == nil && info.Size() > maxLogBytes {
		_ = os.Truncate(logPath, 0)
	}
	return os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
}

func runDaemonForeground(paths daemonPaths) error {
	if err := ensurePrivateDir(paths.dir); err != nil {
		return err
	}

	// Acquire an exclusive non-blocking flock so concurrent startup attempts
	// never race on the Unix domain socket.
	lockFile, err := os.OpenFile(paths.lock, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return fmt.Errorf("open lock file: %w", err)
	}
	defer lockFile.Close()

	if err := syscall.Flock(int(lockFile.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		// Another daemon already holds the lock.
		return nil
	}
	defer syscall.Flock(int(lockFile.Fd()), syscall.LOCK_UN)

	// Safe to remove any stale socket file now that we hold the exclusive lock.
	if info, err := os.Lstat(paths.socket); err == nil && info.Mode()&os.ModeSocket != 0 {
		_ = os.Remove(paths.socket)
	}

	logFile, err := openDaemonLog(paths.log)
	if err != nil {
		return fmt.Errorf("open log file: %w", err)
	}
	defer logFile.Close()

	logger := slog.New(slog.NewTextHandler(logFile, &slog.HandlerOptions{Level: slog.LevelInfo}))

	oldMask := syscall.Umask(0o077)
	ln, err := net.Listen("unix", paths.socket)
	syscall.Umask(oldMask)
	if err != nil {
		return fmt.Errorf("listen on unix socket: %w", err)
	}
	defer ln.Close()
	_ = os.Chmod(paths.socket, 0o600)

	store := newProfileStore()
	startedAt := time.Now()
	var searches atomic.Int64

	ctx, stopSignals := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stopSignals()

	var shutdownOnce sync.Once
	shutdown := func(reason string) {
		shutdownOnce.Do(func() {
			logger.Info("daemon shutting down", "reason", reason, "searches", searches.Load())
			_ = ln.Close()
			stopSignals()
		})
	}

	idleTimer := time.AfterFunc(idleTimeout, func() {
		shutdown("idle_timeout")
	})
	defer idleTimer.Stop()

	shutdownDone := make(chan struct{})
	go func() {
		defer close(shutdownDone)
		<-ctx.Done()
		shutdown("signal")
	}()

	logger.Info("daemon started", "pid", os.Getpid(), "version", version, "socket", paths.socket)

	var wg sync.WaitGroup
	for {
		conn, err := ln.Accept()
		if err != nil {
			if errors.Is(err, net.ErrClosed) || ctx.Err() != nil {
				break
			}
			logger.Warn("accept failed", "error", err)
			continue
		}
		wg.Add(1)
		go func(c net.Conn) {
			defer wg.Done()
			defer c.Close()
			idleTimer.Reset(idleTimeout)
			handleIPCConn(ctx, c, paths, store, startedAt, &searches, logger, shutdown)
		}(conn)
	}

	wg.Wait()
	stopSignals()
	<-shutdownDone
	return nil
}

func handleIPCConn(
	ctx context.Context,
	conn net.Conn,
	paths daemonPaths,
	store *profileStore,
	startedAt time.Time,
	searches *atomic.Int64,
	logger *slog.Logger,
	shutdown func(string),
) {
	_ = conn.SetDeadline(time.Now().Add(socketTimeout))
	reader := bufio.NewReaderSize(io.LimitReader(conn, maxIPCMessageSize), 4096)
	line, err := reader.ReadBytes('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		writeIPCResponse(conn, ipcResponse{Error: err.Error()})
		return
	}

	var req ipcRequest
	if err := json.Unmarshal(line, &req); err != nil {
		writeIPCResponse(conn, ipcResponse{Error: "invalid request JSON"})
		return
	}

	switch req.Action {
	case "status":
		cached, fetchedAt := store.cacheMeta()
		writeIPCResponse(conn, ipcResponse{
			Status: &daemonStatus{
				Status:     "running",
				Version:    version,
				Commit:     commit,
				PID:        os.Getpid(),
				Searches:   searches.Load(),
				UptimeSec:  int64(time.Since(startedAt).Seconds()),
				Cached:     cached,
				FetchedAt:  fetchedAt,
				Runtimes:   runtimeNames(probeRuntimes()),
				SocketPath: paths.socket,
				LogPath:    paths.log,
			},
		})
	case "stop":
		writeIPCResponse(conn, ipcResponse{
			Status: &daemonStatus{Status: "stopped"},
		})
		go shutdown("stop_command")
	case "search":
		res, err := store.search(ctx, req.Query)
		if err != nil {
			logger.Warn("search failed", "error", err)
			writeIPCResponse(conn, ipcResponse{Error: err.Error()})
			return
		}
		searches.Add(1)
		logger.Info("search completed", "matches", len(res.Matches), "cached", res.Cached)
		writeIPCResponse(conn, ipcResponse{Search: &res})
	default:
		writeIPCResponse(conn, ipcResponse{Error: "unknown action"})
	}
}

func writeIPCResponse(conn net.Conn, resp ipcResponse) {
	data, err := json.Marshal(resp)
	if err != nil {
		return
	}
	data = append(data, '\n')
	_, _ = conn.Write(data)
}

func sendIPC(paths daemonPaths, req ipcRequest) (ipcResponse, error) {
	conn, err := net.DialTimeout("unix", paths.socket, 2*time.Second)
	if err != nil {
		return ipcResponse{}, err
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(socketTimeout))

	payload, err := json.Marshal(req)
	if err != nil {
		return ipcResponse{}, err
	}
	payload = append(payload, '\n')
	if _, err := conn.Write(payload); err != nil {
		return ipcResponse{}, err
	}

	reader := bufio.NewReaderSize(io.LimitReader(conn, maxIPCMessageSize), 4096)
	line, err := reader.ReadBytes('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return ipcResponse{}, err
	}

	var resp ipcResponse
	if err := json.Unmarshal(line, &resp); err != nil {
		return ipcResponse{}, fmt.Errorf("decode daemon response: %w", err)
	}
	if resp.Error != "" {
		return ipcResponse{}, errors.New(resp.Error)
	}
	return resp, nil
}

func isDaemonDownErr(err error) bool {
	return errors.Is(err, os.ErrNotExist) ||
		errors.Is(err, syscall.ENOENT) ||
		errors.Is(err, syscall.ECONNREFUSED)
}

func spawnDaemonBackground(paths daemonPaths) error {
	exe, err := os.Executable()
	if err != nil {
		return fmt.Errorf("resolve executable: %w", err)
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil {
		exe = resolved
	}

	devNull, err := os.OpenFile(os.DevNull, os.O_RDWR, 0)
	if err != nil {
		return err
	}
	defer devNull.Close()

	cmd := exec.Command(exe, "daemon", "start", "--foreground")
	cmd.Dir = paths.dir
	cmd.Stdin = devNull
	cmd.Stdout = devNull
	cmd.Stderr = devNull
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("spawn daemon: %w", err)
	}
	return cmd.Process.Release()
}

func callDaemon(paths daemonPaths, action, query string) (ipcResponse, error) {
	if err := ensurePrivateDir(paths.dir); err != nil {
		return ipcResponse{}, err
	}

	op := action
	if action == "start" {
		op = "status"
	}

	resp, err := sendIPC(paths, ipcRequest{Action: op, Query: query})
	if err == nil {
		return resp, nil
	}
	if !isDaemonDownErr(err) {
		return ipcResponse{}, err
	}

	if action == "status" || action == "stop" {
		return ipcResponse{
			Status: &daemonStatus{
				Status:     "stopped",
				SocketPath: paths.socket,
				LogPath:    paths.log,
			},
		}, nil
	}

	if err := spawnDaemonBackground(paths); err != nil {
		return ipcResponse{}, err
	}

	for attempt := 0; attempt < 50; attempt++ {
		time.Sleep(40 * time.Millisecond)
		resp, err := sendIPC(paths, ipcRequest{Action: op, Query: query})
		if err == nil {
			return resp, nil
		}
		if !isDaemonDownErr(err) {
			return ipcResponse{}, err
		}
	}
	return ipcResponse{}, errors.New("could not start local daemon")
}

func readTailLines(path string, n int) ([]string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		return nil, err
	}
	text := strings.TrimRight(string(data), "\n")
	if text == "" {
		return nil, nil
	}
	lines := strings.Split(text, "\n")
	if n > 0 && len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return lines, nil
}
