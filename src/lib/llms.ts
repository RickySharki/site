import {
  GITHUB_URL,
  SITE_COPY,
  SPECIFIC_AI_URL,
  type DeckId,
  type DeckSection,
} from "../data/content.ts";

export interface GeneratedTextFile {
  readonly fileName: string;
  readonly source: string;
}

const DECK_ORDER: readonly DeckId[] = ["platform", "images", "tech"];

function findDeck(decks: readonly DeckSection[], id: DeckId): DeckSection {
  const match = decks.find((deck) => deck.id === id);
  if (!match) {
    throw new Error(`Missing deck "${id}" in SITE_COPY`);
  }
  return match;
}

function formatDeckRows(deck: DeckSection): string {
  return deck.rows.map((row) => `- **${row.label}**: ${row.detail}`).join("\n");
}

function buildTopicDoc(id: DeckId): string {
  const en = findDeck(SITE_COPY.en.decks, id);
  const zh = findDeck(SITE_COPY.zh.decks, id);

  return [
    `# Ricky: ${en.title}`,
    "",
    `> ${en.summary}`,
    "",
    `- Person: Ricky (${SITE_COPY.en.roleSubtitle})`,
    `- Company: [Specific AI](${SPECIFIC_AI_URL})`,
    `- GitHub: ${GITHUB_URL}`,
    `- Web Section: /#${id}`,
    "- Index: /llms.txt",
    "",
    "## English",
    "",
    en.summary,
    "",
    formatDeckRows(en),
    "",
    "## 中文",
    "",
    `### ${zh.title}`,
    "",
    zh.summary,
    "",
    formatDeckRows(zh),
    "",
  ].join("\n");
}

function buildLlmsIndex(): string {
  const en = SITE_COPY.en;
  const platform = findDeck(en.decks, "platform");
  const images = findDeck(en.decks, "images");
  const tech = findDeck(en.decks, "tech");

  return [
    "# Ricky",
    "",
    `> Personal site of Ricky, a ${en.roleSubtitle} at Specific AI. Explore cloud agents, BYOA workflows and plug-and-play sales capabilities.`,
    "",
    "Read the linked Markdown files for Ricky’s public profile, engineering work and tech shelf in English and Chinese. No browser JavaScript is required.",
    "",
    "## Core Areas",
    "",
    "- [wuse-cli](/#cli): Standalone Go binary (no Node.js, no API key) for local keyword search over this site's public profile, with an on-demand local daemon and the read-only search_ricky MCP tool (`/install.sh`, `/cli/checksums.txt`).",
    `- [${platform.title}](/llms/platform.txt): ${platform.summary}`,
    `- [${images.title}](/llms/images.txt): ${images.summary}`,
    `- [${tech.title}](/llms/tech.txt): ${tech.summary}`,
    "",
    "## Full Context",
    "",
    "- [Complete Bilingual Profile](/llms-full.txt): Single-file English and Chinese reference covering bio, Specific AI work, and technical shelf.",
    "",
    "## Profiles",
    "",
    `- [GitHub](${GITHUB_URL}): Public GitHub profile for Ricky.`,
    `- [Specific AI](${SPECIFIC_AI_URL}): Public website for Specific AI (24/7 AI teammates for global growth).`,
    "",
    "## Optional",
    "",
    `- [Web View: ${platform.title}](/#platform): Interactive browser view of the platform overview.`,
    `- [Web View: ${images.title}](/#images): Interactive browser view of the container base images overview.`,
    `- [Web View: ${tech.title}](/#tech): Interactive browser view of the technical shelf.`,
    "",
  ].join("\n");
}

function buildLlmsFull(): string {
  const en = SITE_COPY.en;
  const zh = SITE_COPY.zh;

  const enBio = [
    en.lead,
    `${en.workLead}${en.companyName} (${SPECIFIC_AI_URL})${en.workMiddle}${en.platformToken}${en.workConnector}${en.imagesToken}${en.workEnding}`,
    `${en.craftLead}${en.techShelfLink}${en.craftEnding}`,
    `${en.contactLead}${en.githubLabel} (${GITHUB_URL})${en.contactMiddle}${en.companyDomain} (${SPECIFIC_AI_URL})${en.contactEnding}`,
  ].join("\n\n");

  const zhBio = [
    zh.lead,
    `${zh.workLead}${zh.companyName}（${SPECIFIC_AI_URL}）${zh.workMiddle}${zh.platformToken}${zh.workConnector}${zh.imagesToken}${zh.workEnding}`,
    `${zh.craftLead}${zh.techShelfLink}${zh.craftEnding}`,
    `${zh.contactLead}${zh.githubLabel}（${GITHUB_URL}）${zh.contactMiddle}${zh.companyDomain}（${SPECIFIC_AI_URL}）${zh.contactEnding}`,
  ]
    .map((line) =>
      line
        .replace(/）\s+/g, "）")
        .replace(/\s+([，。、：；！？])/g, "$1")
        .replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, "$1$2")
        .replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, "$1$2"),
    )
    .join("\n\n");

  const enSections = DECK_ORDER.map((id) => {
    const deck = findDeck(en.decks, id);
    return [`### ${deck.title}`, "", deck.summary, "", formatDeckRows(deck)].join("\n");
  }).join("\n\n");

  const zhSections = DECK_ORDER.map((id) => {
    const deck = findDeck(zh.decks, id);
    return [`### ${deck.title}`, "", deck.summary, "", formatDeckRows(deck)].join("\n");
  }).join("\n\n");

  return [
    "# Ricky (Full Agent Context)",
    "",
    `> English and Chinese reference for Ricky, ${en.roleSubtitle} at Specific AI. The three playback examples use illustrative data.`,
    "",
    "## Identity",
    "",
    "- Name: Ricky",
    `- Role: ${en.roleSubtitle} / ${zh.roleSubtitle}`,
    `- Company: Specific AI (${SPECIFIC_AI_URL})`,
    `- GitHub: ${GITHUB_URL}`,
    "- Supported Languages: English (`en`), Simplified Chinese (`zh-CN`)",
    "- Index: /llms.txt",
    "",
    "## Bio (English)",
    "",
    enBio,
    "",
    ...en.projects.map(([name, title, description]) => `## ${name}\n\n${title} ${description}\n`),
    "",
    "## Work & Tech Shelf (English)",
    "",
    enSections,
    "",
    "## 简介（中文）",
    "",
    zhBio,
    "",
    ...zh.projects.map(([name, title, description]) => `## ${name}\n\n${title} ${description}\n`),
    "",
    "## 负责方向与技术货架（中文）",
    "",
    zhSections,
    "",
    "## Retrieval Index",
    "",
    "- /llms.txt",
    "- /llms-full.txt",
    "- /llms/platform.txt",
    "- /llms/images.txt",
    "- /llms/tech.txt",
    "",
  ].join("\n");
}

export function buildLlmsFiles(): readonly GeneratedTextFile[] {
  return [
    { fileName: "llms.txt", source: buildLlmsIndex() },
    { fileName: "llms-full.txt", source: buildLlmsFull() },
    ...DECK_ORDER.map((id) => ({
      fileName: `llms/${id}.txt`,
      source: buildTopicDoc(id),
    })),
  ];
}
