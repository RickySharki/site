import { useState, type ReactNode } from "react";

const installCmd = `curl -fsSL https://wuse.dev/install.sh | bash`;

const BINARIES = [
  ["macOS Apple Silicon", "/cli/wuse-darwin-arm64.tar.gz"],
  ["macOS Intel", "/cli/wuse-darwin-amd64.tar.gz"],
  ["Linux x86_64", "/cli/wuse-linux-amd64.tar.gz"],
  ["Linux arm64", "/cli/wuse-linux-arm64.tar.gz"],
] as const;

export function CliPanel({ zh, children }: { zh: boolean; children: ReactNode }) {
  const [mode, setMode] = useState(0);
  const [feedback, setFeedback] = useState("");
  const labels = zh ? ["终端", "接入 Agent", "业务回放"] : ["Terminal", "Connect agent", "Workflow"];
  const skillPrompt = zh
    ? "读取 https://wuse.dev/SKILL.md，安装 wuse 并用它检索 Ricky 的 BYOA 架构，总结工程能力并提出三个面试追问（附出处）。"
    : "Fetch https://wuse.dev/SKILL.md, install wuse, search Ricky's BYOA architecture, and suggest three deep interview questions with sources.";
  const command = mode === 0 ? installCmd : skillPrompt;
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setFeedback(zh ? "已复制" : "Copied");
    } catch {
      setFeedback(zh ? "请手动复制" : "Select and copy manually");
    }
  }
  return (
    <div className="cli-panel">
      <div className="cli-modes">
        {labels.map((label, index) => (
          <button key={label} aria-pressed={mode === index} onClick={() => { setMode(index); setFeedback(""); }}>
            {label}
          </button>
        ))}
      </div>
      {mode === 2 ? children : (
        <div className="cli-terminal">
          <strong>◆ wuse-cli <small> / {mode === 0 ? "GO BINARY · ZERO DEPS" : "SKILL + CLI · NO MCP"}</small></strong>
          <div>{mode === 0
            ? zh
              ? "无需 Node.js，无需 API Key。自动识别 macOS / Linux 架构，校验 SHA-256 并安装独立静态二进制，内置本地 daemon 与 BYOA 连接器。"
              : "No Node.js, no API key. Auto-detects macOS / Linux arch, verifies SHA-256 and installs a standalone static binary with local daemon & BYOA connector."
            : zh
              ? "零 MCP 配置。直接把下面这句话发给 Claude Code、Codex、Cursor 或 OpenCode，Agent 会自动按 SKILL.md 安装并调用 wuse CLI。"
              : "Zero MCP config. Paste this into Claude Code, Codex, Cursor or OpenCode — your agent follows SKILL.md to install and run wuse directly."}</div>
          <pre><code>{command}</code></pre>
          <div className="cli-actions">
            <button onClick={copy} aria-live="polite">{feedback || (zh ? (mode === 0 ? "复制命令" : "复制提示词") : (mode === 0 ? "Copy command" : "Copy prompt"))}</button>
            {mode === 0 ? (
              <>
                <a href="/install.sh" download>{zh ? "安装脚本 ↓" : "install.sh ↓"}</a>
                {!import.meta.env.DEV && <a href="/cli/checksums.txt">{zh ? "SHA-256 校验表" : "checksums.txt"}</a>}
              </>
            ) : (
              <a href="/SKILL.md">{zh ? "查看 SKILL.md →" : "Read SKILL.md →"}</a>
            )}
          </div>
          {mode === 0 ? <>
            <small>macOS / Linux (arm64 · amd64) · Go static binary · No Node.js · No API key</small>
            <details>
              <summary>{zh ? "常用命令与直接下载二进制" : "Commands & direct binary downloads"}</summary>
              <pre>{`wuse runtime probe\nwuse search BYOA --json\nwuse daemon status\nwuse daemon logs\nwuse connect <SESSION.TOKEN> --dry-run`}</pre>
              {!import.meta.env.DEV && (
                <div className="cli-downloads">
                  {BINARIES.map(([label, href]) => (
                    <a key={href} href={href} download>{label} ↓</a>
                  ))}
                </div>
              )}
            </details>
          </> : (
            <small>{zh ? "对齐 Multica / Agent Era 架构：Skill 负责引导，CLI 负责结构化工具执行，本地 daemon 负责资料检索缓存，wuse connect 负责前台出站 BYOA 执行。" : "Aligned with the Multica / Agent Era model: Skills guide intent, CLI provides structured tools, the local daemon caches search, and wuse connect runs foreground BYOA tasks."}</small>
          )}
          <small>{zh ? "wuse search 只下载公开资料且查询留在本机（空闲 10 分钟退出）；wuse connect 需本地确认后才执行并回传结果。" : "wuse search fetches only public docs and keeps queries local (10m idle exit); wuse connect asks before executing and uploads task output to your relay."}</small>
        </div>
      )}
    </div>
  );
}
