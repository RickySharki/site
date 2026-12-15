import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

interface StreamEvent {
  seq: number;
  taskId?: string;
  type: "status" | "thinking" | "delta" | "tool" | "stderr" | "done";
  content?: string;
  tool?: string;
  agent?: string;
  status?: string;
  exitCode?: number;
  durationMs?: number;
  at?: string;
}

interface RenderBlock {
  id: number;
  type: StreamEvent["type"];
  tool?: string;
  text: string;
}

interface SessionCreds {
  relayOrigin: string;
  sessionId: string;
  ownerToken: string;
  connectToken: string;
  expiresAt: string;
}

const VALID_SESSION_ID = /^[A-Za-z0-9_-]{6,40}$/;
const VALID_HEX_TOKEN = /^[A-Fa-f0-9]{24,128}$/;

const StreamBlockRow = memo(function StreamBlockRow({ block, zh }: { block: RenderBlock; zh: boolean }) {
  if (block.type === "status") {
    return <div className="byoa-ev byoa-ev-status">◆ {block.text}</div>;
  }
  if (block.type === "thinking") {
    return (
      <details className="byoa-ev byoa-ev-thinking" open>
        <summary>{zh ? "思考过程" : "thinking"}</summary>
        <pre>{block.text}</pre>
      </details>
    );
  }
  if (block.type === "tool") {
    return (
      <div className="byoa-ev byoa-ev-tool">
        <span>⚙ {block.tool || (zh ? "工具" : "tool")}</span>
        <code>{block.text}</code>
      </div>
    );
  }
  if (block.type === "stderr") {
    return <pre className="byoa-ev byoa-ev-stderr">{block.text}</pre>;
  }
  if (block.type === "done") {
    return <div className="byoa-ev byoa-ev-done">✓ {block.text}</div>;
  }
  return <pre className="byoa-ev byoa-ev-delta">{block.text}</pre>;
});

function defaultPublicRelayOrigin(): string {
  if (typeof window === "undefined") return "https://wuse.dev";
  const host = window.location.hostname;
  if (host === "localhost" || host === "127.0.0.1") {
    return "http://127.0.0.1:8787";
  }
  return window.location.origin;
}

function normalizeRelayOrigin(raw: string): string | null {
  try {
    const u = new URL(raw.trim().replace(/\/+$/, ""));
    if (u.username || u.password || u.search || u.hash || (u.pathname && u.pathname !== "/")) {
      return null;
    }
    if (u.protocol === "https:") return u.origin;
    if (u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "[::1]")) {
      return u.origin;
    }
    return null;
  } catch {
    return null;
  }
}

function validateSessionResponse(raw: unknown): Omit<SessionCreds, "relayOrigin"> | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.sessionId !== "string" ||
    typeof r.ownerToken !== "string" ||
    typeof r.connectToken !== "string" ||
    typeof r.expiresAt !== "string"
  ) {
    return null;
  }
  if (
    !VALID_SESSION_ID.test(r.sessionId) ||
    !VALID_HEX_TOKEN.test(r.ownerToken) ||
    !VALID_HEX_TOKEN.test(r.connectToken)
  ) {
    return null;
  }
  return {
    sessionId: r.sessionId,
    ownerToken: r.ownerToken,
    connectToken: r.connectToken,
    expiresAt: r.expiresAt,
  };
}

function mergeEventsIntoBlocks(prev: RenderBlock[], incoming: StreamEvent[]): RenderBlock[] {
  if (incoming.length === 0) return prev;
  const next = prev.slice();
  for (const ev of incoming) {
    const text =
      ev.type === "done"
        ? `${ev.status ?? "completed"}${ev.exitCode !== undefined ? ` (exit ${ev.exitCode})` : ""}${ev.durationMs ? ` · ${ev.durationMs}ms` : ""}`
        : ev.content ?? "";
    if (!text && !ev.tool) continue;

    const coalesceable = ev.type === "delta" || ev.type === "thinking" || ev.type === "stderr";
    const last = next[next.length - 1];
    if (coalesceable && last && last.type === ev.type) {
      next[next.length - 1] = { ...last, text: last.text + text };
    } else {
      next.push({ id: ev.seq, type: ev.type, tool: ev.tool, text });
    }
  }
  return next;
}

export function ByoaLivePanel({ zh, children }: { zh: boolean; children: ReactNode }) {
  const [mode, setMode] = useState<0 | 1>(1);
  const [relayInput, setRelayInput] = useState(defaultPublicRelayOrigin);
  const [session, setSession] = useState<SessionCreds | null>(null);
  const [status, setStatus] = useState<string>("idle");
  const [agentName, setAgentName] = useState<string>("");
  const [prompt, setPrompt] = useState(() =>
    zh
      ? "用一句话总结你当前本地环境里可用的 Agent 工具，并给出 1 条对 BYOA 架构的工程建议。"
      : "In two concise bullets, verify this local sandbox and give one engineering critique of outbound BYOA.",
  );
  const [blocks, setBlocks] = useState<RenderBlock[]>([]);
  const [eventCount, setEventCount] = useState(0);
  const [streamConnected, setStreamConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const pendingRef = useRef<StreamEvent[]>([]);
  const lastSeqRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const streamBoxRef = useRef<HTMLDivElement | null>(null);

  const flushFrame = useCallback(() => {
    rafRef.current = null;
    const queued = pendingRef.current;
    if (queued.length === 0) return;
    pendingRef.current = [];

    let latestStatus: string | null = null;
    let latestAgent: string | null = null;
    for (const ev of queued) {
      if (ev.status) latestStatus = ev.status;
      if (ev.agent) latestAgent = ev.agent;
    }

    setBlocks((prev) => mergeEventsIntoBlocks(prev, queued));
    setEventCount((c) => c + queued.length);
    if (latestStatus) setStatus(latestStatus);
    if (latestAgent) setAgentName(latestAgent);

    const box = streamBoxRef.current;
    if (box) {
      box.scrollTop = box.scrollHeight;
    }
  }, []);

  const enqueueEvent = useCallback(
    (ev: StreamEvent) => {
      if (ev.seq <= lastSeqRef.current) return;
      lastSeqRef.current = ev.seq;
      pendingRef.current.push(ev);
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(flushFrame);
      }
    },
    [flushFrame],
  );

  // Connect to SSE stream via fetch + ReadableStream so ownerToken stays in Authorization header.
  useEffect(() => {
    if (!session) return;
    const origin = session.relayOrigin;

    const controller = new AbortController();
    abortRef.current = controller;
    let stopped = false;

    async function runSSE() {
      let backoffMs = 800;
      while (!stopped && !controller.signal.aborted) {
        try {
          const headers: Record<string, string> = {
            Authorization: `Bearer ${session!.ownerToken}`,
            Accept: "text/event-stream",
          };
          if (lastSeqRef.current > 0) {
            headers["Last-Event-ID"] = String(lastSeqRef.current);
          }

          const resp = await fetch(
            `${origin}/api/byoa/sessions/${encodeURIComponent(session!.sessionId)}/stream`,
            { headers, signal: controller.signal },
          );
          if (!resp.ok || !resp.body) {
            throw new Error(`SSE HTTP ${resp.status}`);
          }

          setStreamConnected(true);
          backoffMs = 800;

          const reader = resp.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (!stopped) {
            const { value, done } = await reader.read();
            if (done) {
              setStreamConnected(false);
              break;
            }
            buffer += decoder.decode(value, { stream: true });

            let boundary = buffer.indexOf("\n\n");
            while (boundary !== -1) {
              const rawFrame = buffer.slice(0, boundary);
              buffer = buffer.slice(boundary + 2);
              boundary = buffer.indexOf("\n\n");

              const dataLines: string[] = [];
              for (const line of rawFrame.split("\n")) {
                if (line.startsWith("data:")) {
                  dataLines.push(line.slice(5).trimStart());
                }
              }
              if (dataLines.length > 0) {
                try {
                  const parsed = JSON.parse(dataLines.join("\n")) as StreamEvent;
                  if (typeof parsed.seq === "number" && typeof parsed.type === "string") {
                    enqueueEvent(parsed);
                  }
                } catch {
                  // Ignore malformed keepalive frames.
                }
              }
            }
          }
          if (!stopped && !controller.signal.aborted) {
            await new Promise((resolve) => window.setTimeout(resolve, backoffMs));
            backoffMs = Math.min(backoffMs * 2, 5000);
          }
        } catch (err) {
          if (stopped || controller.signal.aborted) return;
          setStreamConnected(false);
          if (err instanceof Error && err.message.includes("404")) {
            setErrorMsg(zh ? "会话已过期，请重新创建。" : "Session expired. Create a new session.");
            return;
          }
          await new Promise((resolve) => window.setTimeout(resolve, backoffMs));
          backoffMs = Math.min(backoffMs * 2, 5000);
        }
      }
    }

    void runSSE();

    return () => {
      stopped = true;
      controller.abort();
      setStreamConnected(false);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [session, enqueueEvent, zh]);

  async function createSession() {
    const origin = normalizeRelayOrigin(relayInput);
    if (!origin) {
      setErrorMsg(zh ? "Relay 地址需为 https://（或本机开发地址）" : "Relay must be https:// (or localhost in dev)");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setBlocks([]);
    setEventCount(0);
    setAgentName("");
    lastSeqRef.current = 0;
    pendingRef.current = [];
    abortRef.current?.abort();

    try {
      const resp = await fetch(`${origin}/api/byoa/sessions`, { method: "POST" });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const validated = validateSessionResponse(await resp.json());
      if (!validated) {
        throw new Error(zh ? "Relay 返回了非法的会话凭证格式" : "Relay returned an invalid session credential format");
      }
      setSession({ ...validated, relayOrigin: origin });
      setStatus("waiting");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(
        zh
          ? `公网 BYOA Relay 暂不可达（${msg}）。可切到「架构回放」查看完整流程，或在下方切换已部署的 Relay 地址。`
          : `Public BYOA relay unavailable (${msg}). Switch to Concept replay to inspect the flow, or set another relay endpoint below.`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function dispatchTask() {
    if (!session) return;
    const origin = session.relayOrigin;
    const trimmed = prompt.trim();
    if (!trimmed) return;

    setBusy(true);
    setErrorMsg("");
    try {
      const resp = await fetch(
        `${origin}/api/byoa/sessions/${encodeURIComponent(session.sessionId)}/tasks`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.ownerToken}`,
          },
          body: JSON.stringify({ prompt: trimmed }),
        },
      );
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `HTTP ${resp.status}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const connectCmd = session
    ? `wuse connect ${session.sessionId}.${session.connectToken} --relay ${session.relayOrigin}`
    : "";

  async function copyConnectCmd() {
    if (!connectCmd) return;
    try {
      await navigator.clipboard.writeText(connectCmd);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="cli-panel byoa-live">
      <div className="cli-modes">
        <button aria-pressed={mode === 0} onClick={() => setMode(0)}>
          {zh ? "实时 BYOA" : "Live BYOA"}
        </button>
        <button aria-pressed={mode === 1} onClick={() => setMode(1)}>
          {zh ? "架构回放" : "Concept replay"}
        </button>
      </div>

      {mode === 1 ? (
        children
      ) : (
        <div className="cli-terminal">
          <strong>
            ◆ BYOA STREAM{" "}
            <small>
              / {status.toUpperCase()}
              {agentName ? ` · ${agentName}` : ""}
              {streamConnected ? ` · ${zh ? "SSE 已连接" : "SSE LIVE"} (${eventCount})` : ""}
            </small>
          </strong>

          <div className="byoa-controls">
            <button onClick={createSession} disabled={busy}>
              {session
                ? zh
                  ? "新建会话"
                  : "New session"
                : zh
                  ? "创建 BYOA 会话"
                  : "Create BYOA session"}
            </button>
            <small>{zh ? "免 API Key · 15 分钟临时会话 · SSE 实时回显" : "No API key · 15m ephemeral session · Live SSE"}</small>
          </div>

          {errorMsg && <div className="byoa-error" role="alert">{errorMsg}</div>}

          {session ? (
            <>
              <div className="byoa-step">
                <small>
                  {zh
                    ? "1. 在你的终端运行（支持 Claude Code / Codex / OpenCode / Gemini，执行前会请求确认）："
                    : "1. Run in your terminal (works with Claude Code / Codex / OpenCode / Gemini; asks before running):"}
                </small>
                <pre><code>{connectCmd}</code></pre>
                <div className="cli-actions">
                  <button onClick={copyConnectCmd}>
                    {copied ? (zh ? "已复制" : "Copied") : zh ? "复制连接命令" : "Copy connect command"}
                  </button>
                  <a href="#cli">{zh ? "还没安装 wuse？去安装 ↓" : "Need wuse? Install below ↓"}</a>
                </div>
              </div>

              <div className="byoa-step">
                <small>{zh ? "2. 向你的本地 Agent 派发任务：" : "2. Dispatch a prompt to your local agent:"}</small>
                <textarea
                  rows={2}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  aria-label={zh ? "派发给本地 Agent 的任务" : "Prompt for local agent"}
                />
                <div className="cli-actions">
                  <button onClick={dispatchTask} disabled={busy || status === "queued" || status === "running"}>
                    {status === "running"
                      ? zh
                        ? "执行中…"
                        : "Streaming…"
                      : zh
                        ? "派发到本地 Agent"
                        : "Dispatch to local agent"}
                  </button>
                </div>
              </div>

              <div className="byoa-stream-box" ref={streamBoxRef} aria-live="polite">
                {blocks.length === 0 ? (
                  <small>{zh ? "等待事件流…" : "Waiting for stream events…"}</small>
                ) : (
                  blocks.map((block) => <StreamBlockRow key={block.id} block={block} zh={zh} />)
                )}
              </div>
            </>
          ) : (
            <small>
              {zh
                ? "直接点击「创建 BYOA 会话」，获取一次性配对命令，在本机运行 wuse connect 即可接入你的 Claude Code / Codex 并在此实时查看流式输出。"
                : "Click Create BYOA session to get an ephemeral pairing command, run wuse connect locally with your Claude Code / Codex, and watch output stream live here."}
            </small>
          )}

          <details>
            <summary>{zh ? "高级：自定义 Relay 地址" : "Advanced: custom relay endpoint"}</summary>
            <label className="byoa-relay-field">
              <span>Relay</span>
              <input
                type="url"
                value={relayInput}
                onChange={(e) => setRelayInput(e.target.value)}
                aria-label="BYOA Relay Origin"
                spellCheck={false}
              />
            </label>
          </details>
        </div>
      )}
    </div>
  );
}
