import { useEffect, useRef, useState } from "react";
import { GITHUB_URL, SITE_COPY } from "../data/content";
import { useLocale } from "../state/locale";
import rooftop from "../assets/rooftop.webp";
import film from "../assets/rooftop.mp4";

export function Stage() {
  const { locale } = useLocale();
  const zh = locale === "zh";
  const copy = SITE_COPY[locale];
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

  return (
    <>
      <div className="stage">
        <div className="poster">
          <video ref={video} poster={rooftop} muted loop playsInline preload="none" aria-hidden="true"
            onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}>
            <source src={film} type="video/mp4" />
          </video>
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
          <button className="actor" aria-label={zh ? "播放或暂停背景短片" : "Play or pause background film"} aria-pressed={playing}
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

const chapters = ["cloud", "byoa", "cli"] as const;
type Chapter = typeof chapters[number];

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
        <span>{zh ? "示例数据" : "SAMPLE DATA"} / {chapter.toUpperCase()}</span>
        <button onClick={() => { setCycle(value => value + 1); setPaused(false); }}
          aria-label={zh ? "重新播放" : "Replay"}>↻</button>
        <button onClick={() => setPaused(value => !value)} aria-label={zh ? "暂停回放" : "Pause playback"}
          aria-pressed={paused}>{paused ? "▶" : "Ⅱ"}</button>
      </figcaption>
      <div key={cycle} className="sequence">
        {chapter === "cloud" && <>
          <div className="request">{zh ? "每天早上 8 点，把续约提醒发给团队。" : "Send the team a renewal brief every morning at 8."}</div>
          <div><b>08:00:00</b> {zh ? "已整理 3 个即将到期的账户" : "3 accounts due for renewal"}</div>
          <div className="artifact"><strong>▤ &nbsp; {zh ? "续约简报" : "Renewal brief"} · #042</strong>
            <span className="accounts"><span>Orchid 06/12</span><span>Nova 06/13</span><span>Arc 06/15</span></span></div>
          <div><b>08:00:03</b> {zh ? "连接中断，恢复检查点 #042" : "Offline → restoring checkpoint #042"}</div>
          <div className="result">✓ {zh ? "核对到原回执，团队只收到一份简报。" : "Receipt matched. One brief delivered."}</div>
        </>}
        {chapter === "byoa" && <>
          <div className="request">{zh ? "把刚才的简报交给我的 Agent，准备跟进。" : "Hand the brief to my agent for follow-up."}</div>
          <div><b>01 / {zh ? "云端" : "CLOUD"}</b>　{zh ? "共享只读简报" : "Share read-only brief"} #042</div>
          <div className="artifact"><strong>▤ &nbsp; brief-042.md</strong><span>{zh ? "可读 3 条记录　·　无发送权限" : "3 records readable　·　Send disabled"}</span></div>
          <div><b>02 / BYOA</b>　{zh ? "接手上下文，按到期时间排序" : "Context loaded. Sorted by due date."}</div>
          <div className="result">✓ {zh ? "Orchid 最先到期，跟进草稿待你确认。" : "Orchid is up first. Draft ready for your review."}</div>
        </>}
        {chapter === "cli" && <>
          <div className="command">$ brief list --due 7d --limit all</div>
          <div className="error">× INVALID_LIMIT</div>
          <div className="artifact"><strong>schema → integer [1, 100]</strong><span>{zh ? "要求正整数，Agent 自动修正参数" : "Integer required. Agent revises the argument."}</span></div>
          <div className="command">$ brief list --due 7d --limit 3</div>
          <div className="result">✓ {`{"accounts":["Orchid","Nova","Arc"]}`}</div>
        </>}
      </div>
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
            </div>
            <Replay chapter={chapter} zh={locale === "zh"} />
            <a className="next" href={`#${chapters[index + 1] ?? "top"}`}>
              {projects[index + 1] ? `${projects[index + 1][0]} ↓` : "RICKY ↑"}
            </a>
          </section>
        );
      })}
    </div>
  );
}
