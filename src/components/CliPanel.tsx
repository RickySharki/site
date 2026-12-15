import { useState, type ReactNode } from "react";

const checksum = import.meta.env.WUSE_SHA256;
const download = `demo=$(mktemp -d ./wuse-demo.XXXXXX) && cd "$demo" &&
curl -fsS https://wuse.dev/wuse-cli.mjs -o wuse-cli.mjs &&
echo '${checksum}  wuse-cli.mjs' | shasum -a 256 -c - &&
node wuse-cli.mjs search BYOA`;

export function CliPanel({ zh, children }: { zh: boolean; children: ReactNode }) {
  const [mode, setMode] = useState(0);
  const [feedback, setFeedback] = useState("");
  const labels = zh ? ["终端", "接入 Agent", "业务回放"] : ["Terminal", "Connect agent", "Workflow"];
  const command = mode === 0 ? download : "node wuse-cli.mjs mcp-config";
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
          <strong>◆ wuse-cli <small> / {mode === 0 ? "LOCAL" : "MCP · STDIO"}</small></strong>
          <div>{mode === 0
            ? zh ? "在可写目录执行。下载并校验脚本，启动本机 daemon，检索我的 BYOA 项目。" : "Run in a writable folder to download and verify the script, start the local daemon and search my BYOA work."
            : zh ? "先按「终端」步骤下载。在同一终端执行下方命令。使用 mcpServers JSON 的客户端可合并输出，其他客户端请分别填写 command 和 args。请保留下载目录。" : "After the Terminal step, run this in the same shell. Merge the output into clients using mcpServers JSON, or enter command and args separately. Keep the download folder."}</div>
          <pre><code>{command}</code></pre>
          <div className="cli-actions">
            <button onClick={copy} aria-live="polite">{feedback || (zh ? "复制命令" : "Copy command")}</button>
            <a href="/wuse-cli.mjs" download>{zh ? "下载源码 ↓" : "Download source ↓"}</a>
          </div>
          {mode === 0 ? <>
            <small>macOS / Linux · Node.js 22.12+ · curl · shasum</small>
            <details>
              <summary>{zh ? "查看进程与停止方式" : "Inspect or stop the daemon"}</summary>
              <pre>{`node wuse-cli.mjs daemon status\nnode wuse-cli.mjs search CLI --json\nnode wuse-cli.mjs daemon stop`}</pre>
            </details>
          </> : <div>{zh ? "试着问 Agent「用 search_ricky 查找 BYOA，给我一个面试追问并附出处。」" : "Ask your agent to use search_ricky for BYOA and suggest one interview question with a source."}</div>}
          <small>{zh ? "只下载公开资料。查询留在本机，空闲 10 分钟后退出。" : "Only public documents are fetched. Queries stay local. Exits after 10 idle minutes."}</small>
        </div>
      )}
    </div>
  );
}
