import { useEffect, useState } from "react";
import { GlassButton } from "./components/liquid-glass";
import { Signature } from "./components/Signature";
import { WorkDeck } from "./components/WorkDeck";
import { GITHUB_URL, SITE_COPY, SPECIFIC_AI_URL, type DeckId } from "./data/content";
import { useLocale } from "./state/locale";

function readHashDeck(): DeckId | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash.replace(/^#/, "");
  if (hash === "platform" || hash === "images" || hash === "tech") {
    return hash;
  }
  return null;
}

export function HomePage() {
  const { locale, selectLocale } = useLocale();
  const [activeDeck, setActiveDeck] = useState<DeckId>(() => readHashDeck() ?? "platform");

  const copy = SITE_COPY[locale];

  useEffect(() => {
    const onHashChange = () => {
      const raw = window.location.hash;
      if (!raw || raw === "#") {
        setActiveDeck("platform");
        return;
      }
      const next = readHashDeck();
      if (next) {
        setActiveDeck(next);
        document.getElementById("deck")?.scrollIntoView({ block: "start", behavior: "instant" });
      }
    };
    const frame = window.requestAnimationFrame(onHashChange);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  function chooseDeck(id: DeckId) {
    setActiveDeck(id);
    history.replaceState(history.state, "", `#${id}`);
  }

  const nextLocale = locale === "zh" ? "en" : "zh";

  return (
    <>
      <a className="skip-link" href="#main-content">{copy.skipToContent}</a>
      <div className="afterglow" aria-hidden="true">
        <svg width="100%" height="100%">
          <filter id="grain">
            <feTurbulence baseFrequency=".76" numOctaves="3" stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#grain)" />
        </svg>
      </div>
      <div className="letter-shell">
        <header className="masthead">
          <div className="actions">
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">{copy.footerGithub} <span aria-hidden="true">↗</span></a>
            <GlassButton
              size="sm"
              tint={0.32}
              aria-label={`${copy.localeSwitcherLabel} · ${nextLocale === "en" ? "English" : "简体中文"}`}
              onClick={() => selectLocale(nextLocale)}
            >
              <span className="swap" key={locale}>{nextLocale === "en" ? "EN" : "中文"}</span>
            </GlassButton>
          </div>
        </header>
        <main id="main-content">
          <h1>Ricky</h1>
          <div key={locale} className="profile-copy">
            <p className="role">{copy.roleSubtitle}</p>
            <p className="bio">{copy.intro}</p>
          </div>
          <WorkDeck
            decks={copy.decks}
            activeDeck={activeDeck}
            ariaLabel={copy.deckTabsLabel}
            detailsLabel={copy.details}
            collapseLabel={copy.collapse}
            onSelect={chooseDeck}
          />
        </main>
        <footer>
          <Signature ariaLabel={copy.signatureLabel} />
          <div className="actions">
            <a href="/llms.txt">llms.txt</a>
            <a href={SPECIFIC_AI_URL} target="_blank" rel="noreferrer">Specific AI <span aria-hidden="true">↗</span></a>
          </div>
        </footer>
      </div>
    </>
  );
}
