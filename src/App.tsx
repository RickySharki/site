import { lazy, Suspense, useEffect, useState } from "react";
import { Signature } from "./components/Signature";
import { GITHUB_URL, SITE_COPY, SPECIFIC_AI_URL, type DeckId } from "./data/content";
import { useLocale } from "./state/locale";
import { Stage, Lab } from "./components/Portfolio";

const LazyWorkDeck = lazy(() =>
  import("./components/WorkDeck").then((m) => ({ default: m.WorkDeck })),
);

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
  const [shelfOpen, setShelfOpen] = useState<boolean>(() => readHashDeck() !== null);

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
        setShelfOpen(true);
        const shelf = document.querySelector<HTMLDetailsElement>("#shelf");
        if (shelf) {
          shelf.open = true;
          shelf.scrollIntoView({ block: "start", behavior: "instant" });
        }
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
  const localeAria = `${copy.localeSwitcherLabel} · ${nextLocale === "en" ? "English" : "简体中文"}`;

  return (
    <>
      <a className="skip-link" href="#main-content">{copy.skipToContent}</a>
      <div className="letter-shell" id="top">
        <header className="masthead">
          <div className="identity">
            <Signature ariaLabel={copy.signatureLabel} />
          </div>
          <div className="actions">
            <a href="#cloud">{locale === "zh" ? "云端 Agent" : "Cloud Agent"}</a>
            <a href="#byoa">BYOA</a>
            <a href="#cli">wuse-cli</a>
            <button
              type="button"
              className="locale-toggle"
              aria-label={localeAria}
              onClick={() => selectLocale(nextLocale)}
            >
              <span className="swap" key={locale}>{nextLocale === "en" ? "EN" : "中文"}</span>
            </button>
          </div>
        </header>
        <main id="main-content">
          <Stage />
          <Lab />
        </main>
        <footer>
          <details
            id="shelf"
            open={shelfOpen}
            onToggle={(e) => setShelfOpen((e.currentTarget as HTMLDetailsElement).open)}
          >
            <summary>{copy.decks[2].title}</summary>
            {shelfOpen && (
              <Suspense fallback={<div id="deck" aria-busy="true" />}>
                <LazyWorkDeck
                  decks={copy.decks}
                  activeDeck={activeDeck}
                  ariaLabel={copy.deckTabsLabel}
                  detailsLabel={copy.details}
                  collapseLabel={copy.collapse}
                  onSelect={chooseDeck}
                />
              </Suspense>
            )}
          </details>
          <a href="#top">Ricky ↑</a>
          <div className="actions">
            <a href={GITHUB_URL}>GitHub ↗</a>
            <a href="/llms.txt">llms.txt</a>
            <a href={SPECIFIC_AI_URL} target="_blank" rel="noreferrer">Specific AI <span aria-hidden="true">↗</span></a>
          </div>
        </footer>
      </div>
    </>
  );
}
