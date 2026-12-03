import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@ui-sdk/solid/accordion";
import { createSignal, For, onSettled } from "solid-js";
import type { NoteItem } from "../data/content";

export interface NotesAccordionProps {
  items: readonly NoteItem[];
}

function readHashNoteId(): string | null {
  return window.location.hash.startsWith("#note-")
    ? window.location.hash.slice("#note-".length)
    : null;
}

function resolveInitialOpen(items: readonly NoteItem[]): string[] {
  const hashId = readHashNoteId();
  if (hashId && items.some((item) => item.id === hashId)) {
    return [hashId];
  }
  return items.filter((item) => item.defaultOpen).map((item) => item.id);
}

export function NotesAccordion(props: NotesAccordionProps) {
  const [openIds, setOpenIds] = createSignal<string[]>(() => resolveInitialOpen(props.items));

  onSettled(() => {
    const onHashChange = () => {
      const targetId = readHashNoteId();
      if (!targetId || !props.items.some((item) => item.id === targetId)) return;
      setOpenIds([targetId]);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
    };
  });

  const handleValueChange = (next: string[]) => {
    const previous = openIds();
    const added = next.find((id) => !previous.includes(id));
    setOpenIds(next);

    if (added) {
      history.replaceState(null, "", `#note-${added}`);
    } else if (next.length === 0) {
      if (window.location.hash.startsWith("#note-")) {
        history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    } else {
      const currentHashId = readHashNoteId();
      if (currentHashId && !next.includes(currentHashId)) {
        history.replaceState(null, "", `#note-${next[next.length - 1]}`);
      }
    }
  };

  return (
    <Accordion
      class="notes-list"
      multiple
      hiddenUntilFound
      value={openIds()}
      onValueChange={handleValueChange}
    >
      <For each={props.items}>
        {(item) => (
          <AccordionItem class="note-entry" id={`note-${item.id}`} value={item.id}>
            <AccordionHeader class="note-header">
              <AccordionTrigger class="note-btn">
                <span class="note-title">{item.title}</span>
                <span class="note-date">{item.date}</span>
              </AccordionTrigger>
            </AccordionHeader>
            <AccordionPanel class="note-panel">
              <div class="note-body">
                <p>{item.body}</p>
              </div>
            </AccordionPanel>
          </AccordionItem>
        )}
      </For>
    </Accordion>
  );
}
