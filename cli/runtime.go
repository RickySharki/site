package main

import (
	"fmt"
	"os/exec"
)

type DetectedRuntime struct {
	Name   string `json:"name"`
	Binary string `json:"binary"`
	Path   string `json:"path"`
	Ready  bool   `json:"ready"`
}

var supportedRuntimes = []struct {
	name   string
	binary string
}{
	{name: "claude", binary: "claude"},
	{name: "codex", binary: "codex"},
	{name: "opencode", binary: "opencode"},
	{name: "gemini", binary: "gemini"},
	{name: "cursor-agent", binary: "cursor-agent"},
}

func probeRuntimes() []DetectedRuntime {
	detected := make([]DetectedRuntime, 0, len(supportedRuntimes))
	for _, spec := range supportedRuntimes {
		p, err := exec.LookPath(spec.binary)
		if err != nil {
			continue
		}
		detected = append(detected, DetectedRuntime{
			Name:   spec.name,
			Binary: spec.binary,
			Path:   p,
			Ready:  true,
		})
	}
	return detected
}

func runtimeNames(runtimes []DetectedRuntime) []string {
	names := make([]string, 0, len(runtimes))
	for _, rt := range runtimes {
		names = append(names, rt.Name)
	}
	return names
}

func resolveRuntime(requested string, detected []DetectedRuntime) (DetectedRuntime, error) {
	if requested == "" || requested == "auto" {
		if len(detected) == 0 {
			return DetectedRuntime{}, fmt.Errorf("no supported local agent CLI found on PATH (install claude, codex, opencode, gemini, or cursor-agent)")
		}
		return detected[0], nil
	}
	for _, rt := range detected {
		if rt.Name == requested {
			return rt, nil
		}
	}
	return DetectedRuntime{}, fmt.Errorf("agent %q not found on PATH (run 'wuse runtime probe')", requested)
}

// buildAgentArgs constructs non-interactive streaming arguments with an explicit
// "--" end-of-options boundary so prompts beginning with "-" are never parsed as flags.
func buildAgentArgs(runtimeName, prompt string) ([]string, error) {
	switch runtimeName {
	case "claude":
		return []string{"-p", "--verbose", "--output-format", "stream-json", "--include-partial-messages", "--", prompt}, nil
	case "codex":
		return []string{"exec", "--json", "--", prompt}, nil
	case "gemini", "cursor-agent":
		return []string{"-p", "--", prompt}, nil
	case "opencode":
		return []string{"run", "--", prompt}, nil
	default:
		return nil, fmt.Errorf("unsupported agent runtime %q", runtimeName)
	}
}
