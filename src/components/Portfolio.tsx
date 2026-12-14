import { useEffect, useRef, useState } from "react";
import { GITHUB_URL, SITE_COPY } from "../data/content";
import { useLocale } from "../state/locale";
import rooftop from "../assets/rooftop.webp";
import film from "../assets/rooftop.mp4";

export function Stage() {
  const { locale } = useLocale();
  const zh = locale === "zh";
  const copy = SITE_COPY[locale];
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const player = video.current!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (reduced.matches) player.pause();
      else void player.play().catch(() => setPlaying(false));
    };
    sync();
    reduced.addEventListener("change", sync);
    return () => reduced.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const host = stage.current!;
    const update = () => {
      const bounds = host.getBoundingClientRect();
      const range = bounds.height - host.firstElementChild!.clientHeight;
      const progress = range > 0 ? Math.max(0, Math.min(1, -bounds.top / range)) : 0;
      host.style.setProperty("--progress", String(progress));
      host.classList.toggle("second", progress > .54);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <>
      <div className="stage" ref={stage}>
        <div className="poster">
          <video ref={video} poster={rooftop} muted loop playsInline preload="none" aria-hidden="true"
            onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}>
            <source src={film} type="video/mp4" />
          </video>
          <div className="profile-copy">
            <small>◆ &nbsp; FULL-STACK &amp; HARNESS ENGINEER</small>
            <h1>Ricky</h1>
            <p className="role">{zh ? "为智能体时代造工具。" : "Building for the Agent Era."}</p>
            <p className="bio" key={locale}>{copy.intro}</p>
            <div className="links">
              <a className="explore" href="#cloud">{copy.work} <span>↘</span></a>
              <a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub ↗</a>
            </div>
          </div>
          <div className="manifesto" aria-hidden="true">
            <small>02 / 02 &nbsp; ◆ &nbsp; AGENT ERA</small>
            {zh ? <>让人定目标。<br/>让系统接手。</> : <>HUMAN INTENT.<br/>AGENT ACTION.</>}
          </div>
          <button className="actor" aria-label={zh ? "播放背景短片" : "Play background film"} aria-pressed={playing}
            onClick={() => {
              const player = video.current!;
              if (player.paused) void player.play().catch(() => setPlaying(false));
              else player.pause();
            }}>
            {playing ? "Ⅱ" : "▶"} &nbsp; {zh ? "短片" : "FILM"}
          </button>
          <span className="scroll-cue" aria-hidden="true">SCROLL ↓</span>
        </div>
      </div>
    </>
  );
}

const checkpointKey = "ricky-demo-receipt";

function readCheckpoint() {
  try {
    const stored = sessionStorage.getItem(checkpointKey);
    return stored === "pending" || stored === "verified" ? stored : "ready";
  } catch {
    return "ready";
  }
}

function CloudDemo({ zh }: { zh: boolean }) {
  const [receipt, setReceipt] = useState(readCheckpoint);
  const [persistent, setPersistent] = useState(true);
  const step = receipt === "ready" ? 0 : receipt === "pending" ? 1 : 2;
  const reports = zh
    ? ["任务已入队", "网络中断，回执待核对。", "已找到回执 #01，无需重发。"]
    : ["Task queued", "Disconnected. Receipt not yet checked.", "Receipt #01 found. Duplicate skipped."];

  function run() {
    const next = receipt === "ready" ? "pending" : receipt === "pending" ? "verified" : "ready";
    setReceipt(next);
    try {
      if (next === "ready") sessionStorage.removeItem(checkpointKey);
      else sessionStorage.setItem(checkpointKey, next);
      setPersistent(true);
    } catch {
      setPersistent(false);
    }
  }

  return (
    <>
      <div className="flow">
        {["QUEUE", "WORKER", "RECEIPT"].map((name, index) => <span key={name} className={index <= step ? "lit" : ""}>{name}</span>)}
      </div>
      <output key={step}>{reports[step]}<br/>send_count = {step ? 1 : 0}</output>
      {step === 1 && persistent && <span>{zh ? "现在可以刷新页面，检查断点是否保留。" : "Try reloading this tab. The checkpoint survives."}</span>}
      <button onClick={run}>{(zh ? ["执行并模拟断网", "从检查点恢复", "重置"] : ["Run & disconnect", "Resume checkpoint", "Reset"])[step]} ↗</button>
    </>
  );
}

export function Lab() {
  const { locale } = useLocale();
  const zh = locale === "zh";
  const [topic, setTopic] = useState("platform");
  const [limit, setLimit] = useState("0");
  const [output, setOutput] = useState("");
  const [ready, setReady] = useState(false);
  const source = `https://wuse.dev/llms/${topic}.txt`;
  const prompt = zh ? `请读取 ${source}，根据文中内容向我介绍 Ricky 的工程实践，并提出一个值得追问的技术问题。` : `Read ${source}. Explain Ricky’s engineering work from this source and suggest one technical follow-up question.`;
  const projects = SITE_COPY[locale].projects;
  return (
    <div id="lab">
      {projects.map(([name, title, description], project) => (
      <section className="experiment" id={["cloud", "byoa", "cli"][project]} key={project}>
        <div className="project-copy">
          <small>◆ &nbsp; 0{project + 1} / 03</small>
          <h2>{name}</h2>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <div className="console">
          <small>● &nbsp; {project === 1 ? "WUSE.DEV / BYOA" : zh ? "本地模拟 · 不发送消息" : "LOCAL SIMULATION · NO MESSAGES SENT"}</small>
          {project === 0 && <CloudDemo zh={zh} />}
          {project === 1 && <>
            <select aria-label={zh ? "资料主题" : "Source topic"} value={topic} onChange={event => { setTopic(event.target.value); setReady(false); }}>
              {SITE_COPY[locale].decks.map(deck => <option key={deck.id} value={deck.id}>{deck.title}</option>)}
            </select>
            <a href={source} target="_blank" rel="noreferrer">{source} ↗</a>
            <button aria-expanded={ready} onClick={() => setReady(value => !value)}>{ready ? (zh ? "收起任务" : "Hide prompt") : (zh ? "生成任务" : "Build prompt")} ↗</button>
            {ready && <textarea aria-label={zh ? "任务提示" : "Prompt"} readOnly value={prompt} onFocus={event => event.target.select()} />}
          </>}
          {project === 2 && <form onSubmit={event => {
            event.preventDefault();
            const valid = /^\d+$/.test(limit) && Number(limit) >= 1 && Number(limit) <= 3;
            setOutput(JSON.stringify(valid ? {ok: true, tasks: ["draft", "verify", "report"].slice(0, Number(limit))} :
              {ok: false, error: "INVALID_LIMIT", hint: zh ? "请输入 1 到 3 的整数" : "Use an integer from 1 to 3"}));
          }}>
            <label>$ tasks list --limit <input value={limit} inputMode="numeric" maxLength={4} onChange={event => {setLimit(event.target.value); setOutput("");}} /></label>
            <output>{output || "schema: integer [1, 3]"}</output>
            <button>{zh ? "运行命令" : "Run command"} ↵</button>
          </form>}
        </div>
        <a className="next" href={["#byoa", "#cli", "#top"][project]}>{project === 2 ? "RICKY ↑" : `${projects[project + 1][0]} ↓`}</a>
      </section>
      ))}
    </div>
  );
}
