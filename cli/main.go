package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"runtime"
	"strconv"
	"strings"
)

var (
	version = "0.3.0"
	commit  = "dev"
	date    = "unknown"
)

func helpText() string {
	return fmt.Sprintf(`wuse %s — standalone local daemon & BYOA CLI for wuse.dev

Core commands:
  wuse search <query> [--json]                  Search Ricky's public profile (auto-starts daemon)
  wuse version [--json]                         Print binary version and build metadata

Runtime commands:
  wuse daemon start [--foreground]              Start the local background daemon
  wuse daemon status [--json]                   Inspect daemon status, PID, cache and detected agents
  wuse daemon stop                              Stop the local daemon cleanly
  wuse daemon logs [-n 50]                      Print recent daemon logs
  wuse runtime probe [--json]                   Detect local agent CLIs (claude, codex, opencode, gemini)

BYOA foreground connector:
  wuse connect <session.token> [--relay URL]    Claim and run a session task locally (--dry-run, --yes)

Agent skill guide: https://wuse.dev/SKILL.md
wuse search fetches only %s and keeps queries local (5m cache, 10m idle exit).
wuse connect runs in the foreground in an isolated temp directory, asks before executing, and uploads output to the chosen relay. No API key required.
`, version, defaultSourceURL)
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		payload, _ := json.Marshal(map[string]string{"error": err.Error()})
		fmt.Fprintln(os.Stderr, string(payload))
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 0 || args[0] == "help" || args[0] == "-h" || args[0] == "--help" {
		fmt.Print(helpText())
		return nil
	}

	switch args[0] {
	case "version", "-v", "--version":
		return cmdVersion(args[1:])
	case "search":
		return cmdSearch(args[1:])
	case "daemon":
		return cmdDaemon(args[1:])
	case "runtime":
		return cmdRuntime(args[1:])
	case "connect":
		return cmdConnect(args[1:])
	default:
		return fmt.Errorf("unknown command %q (run 'wuse --help')", args[0])
	}
}

func cmdVersion(args []string) error {
	asJSON := false
	for _, a := range args {
		if a == "--json" {
			asJSON = true
		}
	}
	if asJSON {
		info := map[string]string{
			"version": version,
			"commit":  commit,
			"date":    date,
			"go":      runtime.Version(),
			"os":      runtime.GOOS,
			"arch":    runtime.GOARCH,
		}
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		return enc.Encode(info)
	}
	fmt.Printf("wuse %s (commit: %s, built: %s)\n", version, commit, date)
	fmt.Printf("go: %s, os/arch: %s/%s\n", runtime.Version(), runtime.GOOS, runtime.GOARCH)
	return nil
}

func cmdRuntime(args []string) error {
	if len(args) == 0 || args[0] != "probe" {
		return errors.New("usage: wuse runtime probe [--json]")
	}
	asJSON := false
	for _, a := range args[1:] {
		if a == "--json" {
			asJSON = true
		}
	}
	detected := probeRuntimes()
	if asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		return enc.Encode(map[string]any{
			"runtimes": detected,
			"count":    len(detected),
		})
	}
	if len(detected) == 0 {
		fmt.Println("No supported local agent CLIs detected on PATH (checked: claude, codex, opencode, gemini, cursor-agent).")
		return nil
	}
	fmt.Printf("Detected %d local agent runtime(s):\n", len(detected))
	for _, rt := range detected {
		fmt.Printf("  %-14s %s\n", rt.Name, rt.Path)
	}
	return nil
}

func cmdSearch(args []string) error {
	asJSON := false
	var terms []string
	for _, a := range args {
		if a == "--json" {
			asJSON = true
			continue
		}
		terms = append(terms, a)
	}
	query := strings.Join(terms, " ")
	if _, err := validateQuery(query); err != nil {
		return err
	}

	paths, err := resolveDaemonPaths()
	if err != nil {
		return err
	}
	resp, err := callDaemon(paths, "search", query)
	if err != nil {
		return err
	}
	if resp.Search == nil {
		return errors.New("empty search response")
	}

	if asJSON {
		return json.NewEncoder(os.Stdout).Encode(resp.Search)
	}

	cacheLabel := "live"
	if resp.Search.Cached {
		cacheLabel = "cache"
	}
	fmt.Printf("%d matches · %s · %s\n", len(resp.Search.Matches), cacheLabel, resp.Search.Source)
	for _, m := range resp.Search.Matches {
		fmt.Printf("\n%s\n%s\n", m.Title, m.Body)
	}
	return nil
}

func cmdDaemon(args []string) error {
	if len(args) == 0 {
		return errors.New("usage: wuse daemon start|status|stop|logs")
	}
	paths, err := resolveDaemonPaths()
	if err != nil {
		return err
	}

	switch args[0] {
	case "start":
		for _, a := range args[1:] {
			if a == "--foreground" {
				return runDaemonForeground(paths)
			}
		}
		resp, err := callDaemon(paths, "start", "")
		if err != nil {
			return err
		}
		return json.NewEncoder(os.Stdout).Encode(resp.Status)
	case "status":
		resp, err := callDaemon(paths, "status", "")
		if err != nil {
			return err
		}
		return json.NewEncoder(os.Stdout).Encode(resp.Status)
	case "stop":
		resp, err := callDaemon(paths, "stop", "")
		if err != nil {
			return err
		}
		return json.NewEncoder(os.Stdout).Encode(resp.Status)
	case "logs":
		n := 50
		for i := 1; i < len(args); i++ {
			if args[i] == "-n" && i+1 < len(args) {
				if parsed, convErr := strconv.Atoi(args[i+1]); convErr == nil && parsed > 0 {
					n = parsed
				}
				i++
			}
		}
		lines, err := readTailLines(paths.log, n)
		if err != nil {
			return err
		}
		for _, line := range lines {
			fmt.Println(line)
		}
		return nil
	default:
		return errors.New("usage: wuse daemon start|status|stop|logs")
	}
}
