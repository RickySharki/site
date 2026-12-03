export interface FocusItem {
  readonly title: string;
  readonly description: string;
}

export interface NoteItem {
  readonly id: string;
  readonly title: string;
  readonly date: string;
  readonly body: string;
  readonly defaultOpen?: boolean;
}

export const focusItems: readonly FocusItem[] = [
  {
    title: "Enduring agent runtimes",
    description:
      "Designing reasoning loops, schema-checked tool boundaries, and rewindable checkpoints so long-running tasks survive interruptions cleanly.",
  },
  {
    title: "Full-stack foundations",
    description:
      "Connecting streaming web interfaces, lightweight typed APIs, and relational plus document persistence into clean monorepos that scale without friction.",
  },
  {
    title: "Interface restraint and local speed",
    description:
      "Replacing tangled boolean flags with explicit state machines, crisp typography, and software that responds at native speed.",
  },
];

export const noteItems: readonly NoteItem[] = [
  {
    id: "reliability",
    title: "Why demos lie about reliability",
    date: "Nov 2026",
    body: "Almost every agent looks magical on a clean fixture. Real engineering begins on the third retry, when a network call stalls halfway through a side effect and the runtime has to know exactly what already happened.",
    defaultOpen: true,
  },
  {
    id: "ornament",
    title: "Removing everything ornamental",
    date: "Oct 2026",
    body: "Decorative badges, glowing containers, and stacked cards usually hide uncertainty about hierarchy. When proportion, spacing, and typography carry the page, interfaces grow quieter and easier to trust.",
  },
  {
    id: "state-machines",
    title: "State machines over boolean flags",
    date: "Sep 2026",
    body: "Four booleans create sixteen theoretical states, half of which should never exist. Modeling workflows as explicit transitions turns brittle interface bugs into impossible paths.",
  },
  {
    id: "local-speed",
    title: "Local speed as a design material",
    date: "Aug 2026",
    body: "When feedback arrives in ten milliseconds instead of half a second, a tool stops feeling like a remote service and starts feeling like an extension of your own hand.",
  },
];
