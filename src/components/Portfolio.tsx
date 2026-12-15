import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { GITHUB_URL, SITE_COPY, SPECIFIC_AI_URL } from "../data/content";
import { useLocale } from "../state/locale";
import rooftop from "../assets/rooftop.webp";
import rooftopSm from "../assets/rooftop-sm.webp";

const LazyCliPanel = lazy(() =>
  import("./CliPanel").then((m) => ({ default: m.CliPanel })),
);

const LazyByoaLivePanel = lazy(() =>
  import("./ByoaLivePanel").then((m) => ({ default: m.ByoaLivePanel })),
);

export function Stage() {
  const { locale } = useLocale();
  const zh = locale === "zh";
  const copy = SITE_COPY[locale];
  const [motionOn, setMotionOn] = useState(true);

  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setMotionOn(!reduced.matches);
    sync();
    reduced.addEventListener("change", sync);
    return () => reduced.removeEventListener("change", sync);
  }, []);

  return (
    <>
      <div className="stage">
        <div className="poster">
          <div className="hero-scene" data-motion={motionOn} aria-hidden="true">
            <picture>
              <source media="(max-width: 820px)" srcSet={rooftopSm} type="image/webp" />
              <img
                src={rooftop}
                width={1280}
                height={720}
                alt=""
                fetchPriority="high"
                decoding="async"
              />
            </picture>
            <div className="hero-sky" />
            <div className="hero-glow" />
          </div>
          <div className="profile-copy">
            <small>◆ &nbsp; FULL-STACK &amp; HARNESS ENGINEER</small>
            <h1>Ricky</h1>
            <p className="role">{zh ? "把活放心交给 Agent。" : "Building for the Agent Era."}</p>
            <p className="bio" key={locale}>{copy.intro}</p>
            <div className="links">
              <a className="explore" href="#cloud">{copy.work} <span>↘</span></a>
              <a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub ↗</a>
            </div>
          </div>
          <div className="manifesto" aria-hidden="true">
            <small>02 / 02 &nbsp; ◆ &nbsp; AGENT ERA</small>
            {zh ? <>划清边界。<br/>放手，验结果。</> : <>HAND IT OFF.<br/>CHECK PROOF.</>}
          </div>
          <button
            className="actor"
            aria-label={zh ? "开启或暂停夜景微动效" : "Play or pause ambient scene motion"}
            aria-pressed={motionOn}
            onClick={() => setMotionOn((v) => !v)}
          >
            {motionOn ? "Ⅱ" : "▶"} &nbsp; {zh ? "动效" : "MOTION"}
          </button>
          <span className="scroll-cue" aria-hidden="true">SCROLL ↓</span>
        </div>
      </div>
    </>
  );
}

const chapters = ["cloud", "byoa", "cli"] as const;
type Chapter = typeof chapters[number];

const glyphs = {
  tender: "M3 1h7v2H5v10h6V6H9V3h2v1h2v11H3zM6 7h4v1H6zm0 3h4v1H6z",
  sales: "M1 3h14v10H1zm2 2v1h2v2h2v2h2V8h2V6h2V5h-2v1H9v2H7V6H5V5z",
  risk: "M7 1h2v1h3v1h2v7h-2v2h-2v2H9v1H7v-1H6v-2H4v-2H2V3h2V2h3zm0 4v5h2V5zm0 6v2h2v-2z",
  local: "M1 2h14v10H9v1h3v2H4v-2h3v-1H1zm2 2v6h10V4zM5 5h2v1h2v2H7v1H5V8h2V6H5z",
  plug: "M4 1h2v4h4V1h2v4h2v2h-1v3h-2v2H9v3H7v-3H5v-2H3V7H2V5h2z",
};

function Pixel({ icon }: { icon: keyof typeof glyphs }) {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" shapeRendering="crispEdges">
    <path d={glyphs[icon]} fillRule="evenodd" />
  </svg>;
}

type Step = readonly [keyof typeof glyphs, string, string, string];

function Workspace({ chapter, zh }: { chapter: Chapter; zh: boolean }) {
  const steps: Record<Chapter, Step[]> = {
    cloud: [
      ["tender", "Owen", zh ? "招投标" : "Bidding", zh ? "发现德国采购公告，提取 500 台水泵的交付要求。" : "Found a German tender for 500 pumps and extracted delivery terms."],
      ["sales", "Lucy", zh ? "销售" : "Sales", zh ? "匹配采购方 Orchid，找到负责采购的联系人。" : "Matched Orchid to the tender and identified its purchasing lead."],
      ["risk", "Rick", zh ? "风控" : "Risk", zh ? "比对登记信息，标出需要核实的收货地址。" : "Flagged a delivery address that differs from the registered office."],
    ],
    byoa: [
      ["sales", "Lucy", zh ? "云端分派" : "Cloud handoff", zh ? "把商机 #042 分给本地 Agent，授予只读权限。" : "Assigned lead #042 to the local agent with read-only access."],
      ["local", "Codex", zh ? "本地执行" : "Local sandbox", zh ? "查阅本地产品目录，选出符合交付要求的泵型。" : "Checked the local catalog and selected a model that meets the terms."],
      ["tender", zh ? "工作台" : "Workspace", zh ? "等待审核" : "In review", zh ? "收到报价草稿，附上收货地址确认请求。" : "Received a quote draft asking the buyer to confirm the address."],
    ],
    cli: [
      ["plug", "Skills + CLI", zh ? "接入" : "Connect", zh ? "登录授权，按任务发现查客户、存草稿和排程工具。" : "Sign in and discover tools for contacts, drafts and scheduling."],
      ["sales", zh ? "业务平台" : "Platform", "09:00", zh ? "按已确认的收件人、内容和时间发送，回执写入客户档案。" : "Send the approved quote on schedule and file the receipt with Orchid."],
      ["local", "Agent", "09:42", zh ? "收到买家回复，唤醒负责的 Agent，回到原会话跟进。" : "Route the buyer’s reply back to the assigned agent in the original thread."],
    ],
  };
  const result = {
    cloud: zh ? "商机简报已生成" : "Opportunity brief ready",
    byoa: zh ? "报价草稿待确认 · 未发送" : "Quote awaits approval · Unsent",
    cli: zh ? "新待办 · 确认样品交期" : "Next task · Confirm sample lead time",
  };
  return (
    <div className="sequence">
      <div className="workspace-title">
        <small>{chapter === "cli" ? "SPECIFIC CLI" : "SPECIFIC AI"}　/　#042</small>
        <strong>{zh ? "德国 · 工业水泵采购" : "Germany · Industrial pumps"}</strong>
        {chapter === "byoa" && <span>{zh ? "云端 → 本地 Sandbox → 审核" : "Cloud → Local Sandbox → Review"}</span>}
        {chapter === "cloud" && <span>{zh ? "德国　/　欧盟　/　500 台" : "DE　/　EU　/　500 UNITS"}</span>}
      </div>
      {steps[chapter].map(([icon, name, role, detail]) => (
        <div className="assignment" key={name}>
          <Pixel icon={icon} />
          <div><strong>{name}</strong><span>{role}</span><div>{detail}</div></div>
        </div>
      ))}
      <div className="result">✓　{result[chapter]}</div>
    </div>
  );
}

function Replay({ chapter, zh }: { chapter: Chapter; zh: boolean }) {
  const panel = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [cycle, setCycle] = useState(0);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.intersectionRatio >= .25);
    }, { threshold: 0.25 });
    observer.observe(panel.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <figure ref={panel} className="replay" data-running={visible && !paused}>
      <figcaption>
        <span>{chapter === "cloud" ? (zh ? "示例数据 / 云端" : "SAMPLE DATA / CLOUD") :
          `${zh ? "设计示例" : "CONCEPT"} / ${chapter === "byoa" ? "BYOA" : zh ? "系统" : "SYSTEM"}`}</span>
        <button onClick={() => { setCycle(value => value + 1); setPaused(false); }}
          aria-label={zh ? "重新播放" : "Replay"}>↻</button>
        <button onClick={() => setPaused(value => !value)} aria-label={zh ? "暂停回放" : "Pause playback"}
          aria-pressed={paused}>{paused ? "▶" : "Ⅱ"}</button>
      </figcaption>
      <Workspace key={cycle} chapter={chapter} zh={zh} />
    </figure>
  );
}

export function Lab() {
  const { locale } = useLocale();
  const projects = SITE_COPY[locale].projects;
  return (
    <div id="lab">
      {chapters.map((chapter, index) => {
        const [name, title, description] = projects[index];
        return (
          <section className="experiment" id={chapter} key={chapter}>
            <div className="project-copy">
              <small>◆ &nbsp; 0{index + 1} / 03</small>
              <h2>{name}</h2>
              <h3>{title}</h3>
              <p>{description}</p>
              {chapter !== "byoa" && (
                <a className="project-link" href={`${SPECIFIC_AI_URL}/${locale === "zh" ? "zh-CN" : "en-US"}${chapter === "cloud" ? "#products" : "/cli"}`}
                  target="_blank" rel="noreferrer">
                  <Pixel icon={chapter === "cloud" ? "local" : "plug"} />
                  <span>{chapter === "cloud" ? (locale === "zh" ? "在 Specific AI 查看我的工作" : "See my work at Specific AI") :
                    (locale === "zh" ? "查看 Specific CLI 接入指南" : "Explore Specific CLI setup")}</span>
                  <b aria-hidden="true">↗</b>
                </a>
              )}
            </div>
            {chapter === "cli" ? (
              <Suspense fallback={<div className="cli-panel cli-skeleton" aria-busy="true" />}>
                <LazyCliPanel zh={locale === "zh"}><Replay chapter={chapter} zh={locale === "zh"} /></LazyCliPanel>
              </Suspense>
            ) : chapter === "byoa" ? (
              <Suspense fallback={<div className="cli-panel cli-skeleton" aria-busy="true" />}>
                <LazyByoaLivePanel zh={locale === "zh"}><Replay chapter={chapter} zh={locale === "zh"} /></LazyByoaLivePanel>
              </Suspense>
            ) : <Replay chapter={chapter} zh={locale === "zh"} />}
            <a className="next" href={`#${chapters[index + 1] ?? "top"}`}>
              {projects[index + 1] ? `${projects[index + 1][0]} ↓` : "RICKY ↑"}
            </a>
          </section>
        );
      })}
    </div>
  );
}
