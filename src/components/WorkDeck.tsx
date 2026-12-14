import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { GlassCard, GlassTabs, type GlassOptics, type GlassTabOption } from "./liquid-glass";
import { getGlassEngine } from "./liquid-glass/engine";
import type { DeckId, DeckSection } from "../data/content";

export interface WorkDeckProps {
  readonly decks: readonly DeckSection[];
  readonly activeDeck: DeckId;
  readonly ariaLabel: string;
  readonly detailsLabel: string;
  readonly collapseLabel: string;
  readonly onSelect: (id: DeckId) => void;
}

const AFTERGLOW_OPTICS: GlassOptics = {
  light: 0.15,
  cursorLight: true,
  saturation: 1.12,
  dark: {
    tintColor: "#271425",
    borderColor: "#fff1df",
    borderAlpha: 0.32,
  },
};

function trackLight(event: PointerEvent<HTMLButtonElement>) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const button = event.currentTarget;
  const bounds = button.getBoundingClientRect();
  button.style.setProperty("--touch-x", `${event.clientX - bounds.left}px`);
  button.style.setProperty("--touch-y", `${event.clientY - bounds.top}px`);
}

export function WorkDeck({ decks, activeDeck, ariaLabel, detailsLabel, collapseLabel, onSelect }: WorkDeckProps) {
  const [expanded, setExpanded] = useState(false);
  const deckRef = useRef<HTMLElement>(null);
  const progress = useRef(0);

  useLayoutEffect(() => {
    const card = deckRef.current?.querySelector<HTMLElement>(".work-card");
    if (!card) return;
    const start = progress.current;
    const target = expanded ? 1 : 0;
    if (start === target) return;
    const render = (value: number) => {
      progress.current = value;
      card.style.setProperty("--reveal", `${value}fr`);
      card.dispatchEvent(new Event("glass-measure"));
    };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const engine = getGlassEngine();
    if (!engine || reduced.matches) {
      render(target);
      return;
    }
    const duration = 0.36 * Math.sqrt(Math.abs(target - start));
    let elapsed = 0;
    return engine.drive(seconds => {
      elapsed += seconds;
      const time = reduced.matches ? 1 : Math.min(1, elapsed / duration);
      const eased = time * time * (3 - 2 * time);
      render(time === 1 ? target : start + (target - start) * eased);
      return time < 1;
    });
  }, [expanded]);

  useLayoutEffect(() => {
    const shell = deckRef.current?.closest<HTMLElement>(".letter-shell");
    if (!shell) return;
    const releaseSpace = () => {
      const reserved = parseFloat(shell.style.minHeight);
      if (!reserved) return;
      const bottom = window.innerHeight + window.scrollY;
      if (window.scrollY <= 0) shell.style.removeProperty("min-height");
      else if (bottom < reserved) shell.style.minHeight = `${bottom}px`;
    };
    window.addEventListener("scroll", releaseSpace, { passive: true });
    window.addEventListener("resize", releaseSpace);
    return () => {
      window.removeEventListener("scroll", releaseSpace);
      window.removeEventListener("resize", releaseSpace);
      shell.style.removeProperty("min-height");
    };
  }, []);

  function toggleDetails() {
    const deck = deckRef.current;
    if (!deck) return;
    const shell = deck.closest<HTMLElement>(".letter-shell");
    if (expanded && shell && window.scrollY > 0) {
      shell.style.minHeight = `${window.innerHeight + window.scrollY}px`;
    }
    setExpanded(open => !open);
  }
  const options = useMemo<readonly GlassTabOption<DeckId>[]>(
    () => decks.map((deck) => ({ value: deck.id, label: deck.tabLabel })),
    [decks],
  );

  const current = decks.find((deck) => deck.id === activeDeck) ?? decks[0];

  return (
    <section ref={deckRef} id="deck" aria-labelledby="deck-panel-heading">
      <GlassCard blur={14} tint={0.55} optics={AFTERGLOW_OPTICS} className="work-card">
        <GlassTabs<DeckId>
          aria-label={ariaLabel}
          value={activeDeck}
          onValueChange={onSelect}
          options={options}
          size="md"
          className="work-tabs"
          highlightClassName="work-selection"
        />
        <div className="deck-meta" aria-hidden="true">
          <span>{current.id === "tech" ? current.tabLabel : "Specific AI"}</span>
          <span><span key={current.id} className="swap">{String(decks.indexOf(current) + 1).padStart(2, "0")}</span> / {String(decks.length).padStart(2, "0")}</span>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <div key={current.title} className="deck-copy">
            <h2 id="deck-panel-heading">{current.title}</h2>
            <p className="deck-summary">{current.summary}</p>
          </div>
        </div>
        <div className="disclosure">
          <button
            type="button"
            className="detail-trigger"
            aria-expanded={expanded}
            aria-controls="work-details"
            onPointerDown={trackLight}
            onPointerMove={trackLight}
            onClick={toggleDetails}
          >
            <span className="detail-label">
              <span aria-hidden={expanded}>{detailsLabel}</span>
              <span aria-hidden={!expanded}>{collapseLabel}</span>
            </span>
            <span className="detail-icon" aria-hidden="true" />
          </button>
          <div className="detail-panel" id="work-details" inert={!expanded}>
            <dl>
              {current.rows.map((row) => (
                <div className="deck-row" key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>{row.detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </GlassCard>
    </section>
  );
}
