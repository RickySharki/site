import { useMemo } from "react";
import { GlassCard, GlassTabs, type GlassOptics, type GlassTabOption } from "./liquid-glass";
import type { DeckId, DeckSection } from "../data/content";

export interface WorkDeckProps {
  readonly decks: readonly DeckSection[];
  readonly activeDeck: DeckId;
  readonly ariaLabel: string;
  readonly onSelect: (id: DeckId) => void;
}

const VICE_CARD_OPTICS: GlassOptics = {
  dark: {
    tintColor: "#1d1030",
    tint: 0.72,
    borderColor: "#ffa8c6",
    borderAlpha: 0.34,
    outlineColor: "#11091c",
    outlineAlpha: 0.28,
  },
};

export function WorkDeck({ decks, activeDeck, ariaLabel, onSelect }: WorkDeckProps) {
  const options = useMemo<readonly GlassTabOption<DeckId>[]>(
    () => decks.map((deck) => ({ value: deck.id, label: deck.tabLabel })),
    [decks],
  );

  const current = decks.find((deck) => deck.id === activeDeck) ?? decks[0];

  return (
    <section className="deck-section" id="deck" aria-labelledby="deck-panel-heading">
      <div className="deck-controls">
        <GlassTabs<DeckId>
          aria-label={ariaLabel}
          value={activeDeck}
          onValueChange={onSelect}
          options={options}
          size="md"
          className="border border-pink-200/20 bg-[#1b102d]/70"
          highlightClassName="bg-[#ff9459]/30 dark:bg-[#ff9459]/35"
        />
      </div>

      <GlassCard
        blur={6}
        tint={0.72}
        optics={VICE_CARD_OPTICS}
        className="rounded-[24px] p-6 sm:p-7"
        role="region"
        aria-live="polite"
      >
        <h2 className="deck-heading" id="deck-panel-heading">
          {current.title}
        </h2>
        <p className="deck-summary">{current.summary}</p>
        <ul className="deck-list">
          {current.rows.map((row) => (
            <li className="deck-row" key={row.label}>
              <span className="deck-row-label">{row.label}</span>
              <span className="deck-row-detail">{row.detail}</span>
            </li>
          ))}
        </ul>
      </GlassCard>
    </section>
  );
}
