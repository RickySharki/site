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
  const command = mode === 0 ? installCmd : "wuse mcp-config";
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
          <strong>◆ wuse-cli <small> / {mode === 0 ? "GO BINARY · ZERO DEPS" : "MCP · STDIO"}</small></strong>
          <div>{mode === 0
            ? zh
              ? "无需 Node.js，无需 API Key。自动识别 macOS / Linux 架构，校验 SHA-256 并安装独立静态二进制，随后运行 wuse search BYOA。"
              : "No Node.js, no API key. Auto-detects macOS / Linux arch, verifies SHA-256 and installs a standalone static binary. Then run wuse search BYOA."
            : zh
              ? "先按「终端」步骤安装 wuse。运行下方命令输出 mcpServers JSON，写入 Claude Code、Codex 或 Cursor 等客户端即可直接调用 search_ricky。"
              : "Install wuse from the Terminal tab first. Run this command to print mcpServers JSON, then add it to Claude Code, Codex, Cursor or any MCP client."}</div>
          <pre><code>{command}</code></pre>
          <div className="cli-actions">
            <button onClick={copy} aria-live="polite">{feedback || (zh ? "复制命令" : "Copy command")}</button>
            <a href="/install.sh" download>{zh ? "安装脚本 ↓" : "install.sh ↓"}</a>
            {!import.meta.env.DEV && <a href="/cli/checksums.txt">{zh ? "SHA-256 校验表" : "checksums.txt"}</a>}
          </div>
          {mode === 0 ? <>
            <small>macOS / Linux (arm64 · amd64) · Go static binary · No Node.js · No API key</small>
            <details>
              <summary>{zh ? "常用命令与直接下载二进制" : "Commands & direct binary downloads"}</summary>
              <pre>{`wuse search BYOA\nwuse search CLI --json\nwuse daemon status\nwuse daemon logs\nwuse daemon stop`}</pre>
              {!import.meta.env.DEV && (
                <div className="cli-downloads">
                  {BINARIES.map(([label, href]) => (
                    <a key={href} href={href} download>{label} ↓</a>
                  ))}
                </div>
              )}
            </details>
          </> : <div>{zh ? "试着问 Agent「用 search_ricky 查找 BYOA，给我一个面试追问并附出处。」" : "Ask your agent to use search_ricky for BYOA and suggest one interview question with a source."}</div>}
          <small>{zh ? "只下载公开资料。查询留在本机，空闲 10 分钟后自动退出。" : "Only public documents are fetched. Queries stay local. Exits after 10 idle minutes."}</small>
        </div>
      )}
    </div>
  );
}
