import { createSignal, onSettled } from "solid-js";
import avatarUrl from "./assets/avatar.jpg";
import { LocaleToggle } from "./components/LocaleToggle";
import { Signature } from "./components/Signature";
import { ViceSky } from "./components/ViceSky";
import { WorkDeck } from "./components/WorkDeck";
import { GITHUB_URL, SITE_COPY, SPECIFIC_AI_URL, type DeckId } from "./data/content";
import { createLocaleState } from "./state/locale";

function readHashDeck(): DeckId | null {
  const hash = window.location.hash.replace(/^#/, "");
  if (hash === "platform" || hash === "images" || hash === "tech") {
    return hash;
  }
  return null;
}

export function App() {
  const { locale, selectLocale } = createLocaleState();
  const [activeDeck, setActiveDeck] = createSignal<DeckId>(readHashDeck() ?? "platform");

  const copy = () => SITE_COPY[locale()];

  onSettled(() => {
    const onHashChange = () => {
      const raw = window.location.hash;
      if (!raw || raw === "#") {
        setActiveDeck("platform");
        return;
      }
      const next = readHashDeck();
      if (next) {
        setActiveDeck(next);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
    };
  });

  const chooseDeck = (id: DeckId, scrollToDeck = false) => {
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
  };

  return (
    <>
      <a class="skip-link" href="#main-content">
        {copy().skipToContent}
      </a>

      <ViceSky />

      <main class="letter-shell" id="main-content">
        <header class="identity" id="top">
          <div class="id-left">
            <div class="avatar-ring">
              <div class="avatar-inner">
                <img
                  src={avatarUrl}
                  width={60}
                  height={60}
                  decoding="async"
                  alt={copy().avatarAlt}
                />
              </div>
            </div>
            <div class="name-block">
              <h1 class="name-wordmark">Ricky</h1>
              <span class="name-sub">{copy().roleSubtitle}</span>
            </div>
          </div>

          <LocaleToggle
            locale={locale()}
            ariaLabel={copy().localeSwitcherLabel}
            onSelect={selectLocale}
          />
        </header>

        <article class="prose">
          <p class="lead">{copy().lead}</p>

          <p>
            {copy().workLead}
            <a
              class="inline-btn"
              href={copy().companyUrl}
              target="_blank"
              rel="noreferrer"
            >
              <span class="dot-ico dot-company" aria-hidden="true" />
              {copy().companyName}
            </a>
            {copy().workMiddle}
            <button
              class="inline-btn"
              type="button"
              aria-pressed={activeDeck() === "platform" ? "true" : "false"}
              onClick={() => chooseDeck("platform", true)}
            >
              <span class="dot-ico dot-platform" aria-hidden="true" />
              {copy().platformToken}
            </button>
            {copy().workConnector}
            <button
              class="inline-btn"
              type="button"
              aria-pressed={activeDeck() === "images" ? "true" : "false"}
              onClick={() => chooseDeck("images", true)}
            >
              <span class="dot-ico dot-images" aria-hidden="true" />
              {copy().imagesToken}
            </button>
            {copy().workEnding}
          </p>

          <p>
            {copy().craftLead}
            <button
              class="vice-link l-cyan link-btn"
              type="button"
              onClick={() => chooseDeck("tech", true)}
            >
              {copy().techShelfLink}
            </button>
            {copy().craftEnding}
          </p>

          <p>
            {copy().contactLead}
            <a class="vice-link l-pink" href={GITHUB_URL} target="_blank" rel="noreferrer">
              {copy().githubLabel}
            </a>
            {copy().contactMiddle}
            <a class="vice-link l-gold" href={SPECIFIC_AI_URL} target="_blank" rel="noreferrer">
              {copy().companyDomain}
            </a>
            {copy().contactEnding}
          </p>
        </article>

        <WorkDeck
          decks={copy().decks}
          activeDeck={activeDeck()}
          ariaLabel={copy().deckTabsLabel}
          onSelect={(id) => chooseDeck(id, false)}
        />

        <footer class="footer">
          <Signature ariaLabel={copy().signatureLabel} />
          <div class="footer-links">
            <a href={SPECIFIC_AI_URL} target="_blank" rel="noreferrer">
              Specific AI
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              {copy().footerGithub}
            </a>
            <a href="/llms.txt">llms.txt</a>
          </div>
        </footer>
      </main>
    </>
  );
}
