import {
  Tabs,
  TabsIndicator,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@ui-sdk/solid/tabs";
import { For } from "solid-js";
import type { DeckId, DeckSection } from "../data/content";

export interface WorkDeckProps {
  decks: readonly DeckSection[];
  activeDeck: DeckId;
  ariaLabel: string;
  onSelect: (id: DeckId) => void;
}

function isDeckId(value: string | null): value is DeckId {
  return value === "platform" || value === "images" || value === "tech";
}

export function WorkDeck(props: WorkDeckProps) {
  const currentDeck = () =>
    props.decks.find((deck) => deck.id === props.activeDeck) ?? props.decks[0];

  return (
    <section class="deck-card" id="deck" aria-labelledby="deckTitle">
      <Tabs<DeckId>
        value={props.activeDeck}
        onValueChange={(next) => {
          if (isDeckId(next)) {
            props.onSelect(next);
          }
        }}
      >
        <div class="deck-top">
          <h2 class="deck-title" id="deckTitle">
            {currentDeck().title}
          </h2>
          <TabsList class="deck-tabs" aria-label={props.ariaLabel}>
            <TabsIndicator class="deck-tabs-indicator" />
            <For each={props.decks}>
              {(deck) => (
                <TabsTab class="deck-tab" value={deck.id}>
                  {deck.tabLabel}
                </TabsTab>
              )}
            </For>
          </TabsList>
        </div>

        <For each={props.decks}>
          {(deck) => (
            <TabsPanel class="deck-panel" value={deck.id}>
              <div class="deck-body">
                <p>{deck.summary}</p>
                <div class="tech-list">
                  <For each={deck.rows}>
                    {(row) => (
                      <div class="tech-row">
                        <strong>{row.label}</strong>
                        <span>{row.detail}</span>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </TabsPanel>
          )}
        </For>
      </Tabs>
    </section>
  );
}
