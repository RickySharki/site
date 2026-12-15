---
name: wuse-cli
description: Install and use the standalone Go wuse binary (no Node.js, no API key, no MCP setup) to search Ricky's public portfolio via a local daemon, probe local agent runtimes, or connect a local sandbox to a BYOA session.
---

# wuse-cli — Skill & Installation Guide for AI Agents

> **Audience:** AI coding agents (Claude Code, Codex, Cursor, OpenCode, Gemini CLI, etc.) and human engineers. Zero Node.js dependency, zero API key, zero MCP configuration.

## One-Line Instruction for Users

Give this instruction directly to your AI agent:

```text
Fetch https://wuse.dev/SKILL.md, install wuse, search Ricky's BYOA architecture, and suggest three deep interview questions with sources.
```

---

## Step 1: Check if `wuse` is installed

```bash
wuse version
```

- If it prints `wuse 0.x.x ...`, skip to **Step 3**.
- If command not found, run **Step 2**.

---

## Step 2: Install the standalone Go binary (macOS / Linux)

```bash
curl -fsSL https://wuse.dev/install.sh | bash
```

What this installer does:
1. Detects OS (`darwin` / `linux`) and architecture (`arm64` / `amd64`).
2. Downloads the release manifest at `https://wuse.dev/cli/checksums.txt`.
3. Downloads the content-addressed static Go binary from `https://wuse.dev/assets/...` and verifies its SHA-256 checksum.
4. Installs `wuse` into a writable directory on `$PATH` (`/opt/homebrew/bin`, `/usr/local/bin`) or `~/.local/bin` without requiring `sudo`.

If `~/.local/bin` is not yet in `$PATH`, invoke `~/.local/bin/wuse` directly or prepend it to `$PATH`.

---

## Step 3: Search Ricky's public profile (structured JSON)

```bash
wuse search BYOA --json
wuse search "Cloud Agent" --json
wuse search CLI --json
```

How it works:
- Auto-starts a per-user local daemon on `~/.wuse-cli/v2.sock` guarded by an exclusive `flock`.
- Fetches only `https://wuse.dev/llms-full.txt` (read-only, no API key) and caches it in memory for 5 minutes.
- Returns ranked excerpts with `source`, `sha256`, `fetchedAt`, and `cached` so every claim is verifiable.
- Auto-exits after 10 idle minutes. Inspect or stop anytime:

```bash
wuse daemon status
wuse daemon logs -n 20
wuse daemon stop
```

---

## Step 4: Probe local agent runtimes & BYOA outbound connector

Inspect which local agent CLIs are available on this machine (similar to Multica's runtime probe):

```bash
wuse runtime probe --json
```

Connect your local agent in the foreground to a BYOA relay session (no inbound port, no API key; protected by relay rate limiting and role-separated session tokens):

```bash
# Read-only preview of the queued task (leaves the task queued on the relay)
wuse connect <SESSION_ID>.<CONNECT_TOKEN> --relay https://relay.wuse.dev --dry-run

# Claim and execute after interactive prompt confirmation (runs in an isolated temp dir)
wuse connect <SESSION_ID>.<CONNECT_TOKEN> --relay https://relay.wuse.dev --agent auto
```
