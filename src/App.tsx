import { useCallback, useEffect, useState } from "react";
import avatarUrl from "./assets/avatar.jpg";
import { GlassButton } from "./components/liquid-glass";
import { LocaleToggle } from "./components/LocaleToggle";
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

  const chooseDeck = useCallback((id: DeckId, scrollToDeck = false) => {
    setActiveDeck(id);
    if (window.location.hash !== `#${id}`) {
      history.replaceState(null, "", `#${id}`);
    }
    if (scrollToDeck) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document
        .getElementById("deck")
        ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
    }
  }, []);

  return (
    <>
      <a className="skip-link" href="#main-content">
        {copy.skipToContent}
      </a>

      <main className="letter-shell" id="main-content">
        <header className="identity" id="top">
          <div className="id-left">
            <div className="avatar-ring">
              <div className="avatar-inner">
                <img
                  src={avatarUrl}
                  width={60}
                  height={60}
                  decoding="async"
                  alt={copy.avatarAlt}
                />
              </div>
            </div>
            <div className="name-block">
              <h1 className="name-wordmark">Ricky</h1>
              <span className="name-sub">{copy.roleSubtitle}</span>
            </div>
          </div>

          <LocaleToggle
            locale={locale}
            ariaLabel={copy.localeSwitcherLabel}
            onSelect={selectLocale}
          />
        </header>

        <article className="prose" onClick={(event) => {
          const control = event.target instanceof Element && event.target.closest("button, .inline-btn");
          if (!control || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
          for (const animation of control.getAnimations()) {
            if (animation.id === "press-feedback") animation.cancel();
          }
          control.animate([
            { scale: "0.96" }, { scale: "0.96", offset: 0.2 }, { scale: "1" },
          ], { id: "press-feedback", duration: 160, easing: "linear" });
        }}>
          <p className="lead">{copy.lead}</p>

          <p>
            {copy.workLead}
            <a
              className="inline-btn"
              href={copy.companyUrl}
              target="_blank"
              rel="noreferrer"
            >
              <span className="dot-ico dot-company" aria-hidden="true" />
              {copy.companyName}
            </a>
            {copy.workMiddle}
            <button
              className="inline-btn"
              type="button"
              aria-pressed={activeDeck === "platform"}
              onClick={() => chooseDeck("platform", true)}
            >
              <span className="dot-ico dot-platform" aria-hidden="true" />
              {copy.platformToken}
            </button>
            {copy.workConnector}
            <button
              className="inline-btn"
              type="button"
              aria-pressed={activeDeck === "images"}
              onClick={() => chooseDeck("images", true)}
            >
              <span className="dot-ico dot-images" aria-hidden="true" />
              {copy.imagesToken}
            </button>
            {copy.workEnding}
          </p>

          <p>
            {copy.craftLead}
            <button
              className="vice-link l-cyan link-btn"
              type="button"
              onClick={() => chooseDeck("tech", true)}
            >
              {copy.techShelfLink}
            </button>
            {copy.craftEnding}
          </p>

          <p>
            {copy.contactLead}
            <a className="vice-link l-pink" href={GITHUB_URL} target="_blank" rel="noreferrer">
              {copy.githubLabel}
            </a>
            {copy.contactMiddle}
            <a className="vice-link l-gold" href={SPECIFIC_AI_URL} target="_blank" rel="noreferrer">
              {copy.companyDomain}
            </a>
            {copy.contactEnding}
          </p>
        </article>

        <WorkDeck
          decks={copy.decks}
          activeDeck={activeDeck}
          ariaLabel={copy.deckTabsLabel}
          onSelect={(id) => chooseDeck(id, false)}
        />

        <footer className="footer">
          <Signature ariaLabel={copy.signatureLabel} />
          <div className="footer-actions">
            <GlassButton asChild size="sm" pull={false} tint={0.35}>
              <a href={SPECIFIC_AI_URL} target="_blank" rel="noreferrer">
                Specific AI
              </a>
            </GlassButton>
            <GlassButton asChild size="sm" pull={false} tint={0.35}>
              <a href={GITHUB_URL} target="_blank" rel="noreferrer">
                {copy.footerGithub}
              </a>
            </GlassButton>
            <a className="footer-plain-link" href="/llms.txt">
              llms.txt
            </a>
          </div>
        </footer>
      </main>
    </>
  );
}
