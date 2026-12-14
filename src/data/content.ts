import type { Locale } from "../state/locale.tsx";

export type DeckId = "platform" | "images" | "tech";

export interface DeckRow {
  readonly label: string;
  readonly detail: string;
}

export interface DeckSection {
  readonly id: DeckId;
  readonly tabLabel: string;
  readonly title: string;
  readonly summary: string;
  readonly rows: readonly DeckRow[];
}

export interface SiteCopy {
  readonly work: string;
  readonly projects: readonly (readonly [string, string, string])[];
  readonly intro: string;
  readonly details: string;
  readonly collapse: string;
  readonly skipToContent: string;
  readonly roleSubtitle: string;
  readonly avatarAlt: string;
  readonly localeSwitcherLabel: string;
  readonly deckTabsLabel: string;
  readonly signatureLabel: string;
  readonly lead: string;
  readonly workLead: string;
  readonly companyName: string;
  readonly companyUrl: string;
  readonly workMiddle: string;
  readonly platformToken: string;
  readonly workConnector: string;
  readonly imagesToken: string;
  readonly workEnding: string;
  readonly craftLead: string;
  readonly techShelfLink: string;
  readonly craftEnding: string;
  readonly contactLead: string;
  readonly githubLabel: string;
  readonly contactMiddle: string;
  readonly companyDomain: string;
  readonly contactEnding: string;
  readonly footerGithub: string;
  readonly decks: readonly DeckSection[];
}

export const GITHUB_URL = "https://github.com/RickySharki";
export const SPECIFIC_AI_URL = "https://specific-ai.com";

export const SITE_COPY: Record<Locale, SiteCopy> = {
  en: {
    intro: "At Specific AI, I build AI teammates for global growth. I design cloud runtimes and CLIs that help agents recover from errors.",
    work: "See the work",
    projects: [
      ["Cloud Agent", "Drop the line. Keep the state.", "I built a PostgreSQL-backed runtime that saves each workspace’s progress. When a connection drops, the agent can check the receipt before sending again."],
      ["BYOA", "Your agent. The same context.", "I explore Bring Your Own Agent workflows. Here, a personal agent gets read-only access to a brief and drafts a follow-up. You decide whether to send it."],
      ["CLI", "Errors an agent can act on.", "I design CLI argument contracts and structured errors. The agent reads the allowed range, fixes its command and retrieves the accounts without asking for help."],
    ],
    details: "Inspect",
    collapse: "Collapse",
    skipToContent: "Skip to content",
    roleSubtitle: "Full-Stack & Harness Engineer",
    avatarAlt: "Ricky portrait icon",
    localeSwitcherLabel: "Language",
    deckTabsLabel: "Work areas and tech shelf",
    signatureLabel: "Ricky signature",
    lead: "I'm Ricky, a Full-Stack & Harness Engineer building systems for the Agent Era.",
    workLead: "At ",
    companyName: "Specific AI",
    companyUrl: SPECIFIC_AI_URL,
    workMiddle:
      ", we build 24/7 AI teammates for global growth. I work on the ",
    platformToken: "AI teammate platform",
    workConnector: " and the ",
    imagesToken: "container base images",
    workEnding: " that power isolated production instances.",
    craftLead:
      "My work spans PostgreSQL-backed cloud runtimes, Bring Your Own Agent (BYOA) handoffs and CLI contracts with actionable errors. I keep a ",
    techShelfLink: "tech shelf",
    craftEnding: " for engineering writeups, harness patterns, and technical experiments.",
    contactLead: "Find me on ",
    githubLabel: "GitHub",
    contactMiddle: " or explore what we're building at ",
    companyDomain: "specific-ai.com",
    contactEnding: ".",
    footerGithub: "GitHub",
    decks: [
      {
        id: "platform",
        tabLabel: "Platform",
        title: "AI Teammate Platform",
        summary:
          "I build the web workspace, admin console and CLI gateway behind Specific AI’s 24/7 AI teammates for global growth.",
        rows: [
          {
            label: "Web & Admin Console",
            detail: "TypeScript interfaces show operators what each agent is doing.",
          },
          {
            label: "CLI Gateway & Channels",
            detail: "Route work across channels and verify delivery receipts.",
          },
          {
            label: "Tenant Boundaries",
            detail: "Each tenant has an isolated workspace and explicit state transitions.",
          },
        ],
      },
      {
        id: "images",
        tabLabel: "Base Images",
        title: "Container Base Images",
        summary:
          "I package tools and build the base images that keep isolated agents consistent from boot to upgrade.",
        rows: [
          {
            label: "Base Image Builds",
            detail: "Lean, reproducible images with predictable startup.",
          },
          {
            label: "Skill & Tool Bundles",
            detail: "Pinned tool versions and explicit execution boundaries.",
          },
          {
            label: "Rollout & Rollback",
            detail: "Upgrade isolated hosts with a path back to the previous release.",
          },
        ],
      },
      {
        id: "tech",
        tabLabel: "Tech Shelf",
        title: "Tech Shelf",
        summary:
          "A shelf for harness notes and experiments, starting with three engineering choices behind this site.",
        rows: [
          {
            label: "Motion",
            detail: "Panel disclosure and glass refraction share one clock.",
          },
          {
            label: "Accessibility",
            detail: "With reduced motion enabled, panels open immediately.",
          },
          {
            label: "Delivery",
            detail: "An HTTP check verifies each atomic release.",
          },
        ],
      },
    ],
  },
  zh: {
    intro: "我在 Specific AI 做面向海外增长的 AI 员工，设计能断线续跑的云端运行时和让 Agent 自己纠错的 CLI。",
    work: "看三段回放",
    projects: [
      ["云端 Agent", "断线之后，别再发一遍。", "我用 PostgreSQL 搭建云端运行时，为每个工作区保存检查点。连接中断后，Agent 先核对回执，确认简报已送达就跳过重发。"],
      ["BYOA", "换个 Agent，上下文别丢。", "我在探索 BYOA，让你自己的 Agent 接手任务。这里它只能读取简报、起草跟进邮件。发不发送，由你决定。"],
      ["CLI", "让报错给出下一步。", "我为 Agent 设计 CLI 参数契约和结构化报错。参数填错时，Agent 能读出允许的范围，修正命令，自己取回所需记录。"],
    ],
    details: "展开细节",
    collapse: "收起",
    skipToContent: "跳至正文",
    roleSubtitle: "全栈 & Harness Engineer",
    avatarAlt: "Ricky 头像",
    localeSwitcherLabel: "切换语言",
    deckTabsLabel: "工作方向与技术货架",
    signatureLabel: "Ricky 签名",
    lead: "我是 Ricky，全栈与 Harness Engineer。我为智能体时代设计系统，让人能划清权限、交出任务、核验结果。",
    workLead: "目前在 ",
    companyName: "Specific AI",
    companyUrl: SPECIFIC_AI_URL,
    workMiddle: " 参与打造面向海外增长的 7×24 AI 员工。我负责 ",
    platformToken: "AI 员工平台",
    workConnector: " 与支撑隔离实例稳定运行的 ",
    imagesToken: "容器基础镜像",
    workEnding: "。",
    craftLead:
      "我的工作涵盖基于 PostgreSQL 的云端运行时、工作区检查点恢复、BYOA 上下文交接和面向 Agent 的 CLI 参数契约。我也在整理一个 ",
    techShelfLink: "技术货架",
    craftEnding: "，用来沉淀 Harness 工程实践、架构笔记与技术实验。",
    contactLead: "可以在 ",
    githubLabel: "GitHub",
    contactMiddle: " 联系我，或访问 ",
    companyDomain: "specific-ai.com",
    contactEnding: " 了解我们正在做的产品。",
    footerGithub: "GitHub",
    decks: [
      {
        id: "platform",
        tabLabel: "核心平台",
        title: "AI 员工平台",
        summary:
          "负责 Specific AI 面向海外增长的 7×24 AI 员工平台核心研发，覆盖 Web 工作台、管理后台、CLI 网关与多渠道执行流程。",
        rows: [
          {
            label: "Web 与管理后台",
            detail: "在 TypeScript 界面里查看每个 Agent 的运行状态。",
          },
          {
            label: "CLI 网关与多渠道",
            detail: "统一分派多渠道任务，逐步核验回执。",
          },
          {
            label: "多租户隔离",
            detail: "隔离租户和工作区，记录每次状态变化。",
          },
        ],
      },
      {
        id: "images",
        tabLabel: "基础镜像",
        title: "容器基础镜像",
        summary:
          "我负责基础镜像、工具链打包和发布流程，让隔离实例在不同环境里按同一套规则启动、升级与回退。",
        rows: [
          {
            label: "标准化基础镜像",
            detail: "精简依赖，确保构建可复现。",
          },
          {
            label: "技能与工具封装",
            detail: "锁定工具版本，明确执行权限。",
          },
          {
            label: "发布与回滚机制",
            detail: "分批升级隔离实例，保留回滚路径。",
          },
        ],
      },
      {
        id: "tech",
        tabLabel: "技术货架",
        title: "技术货架",
        summary:
          "这里收录 Harness 笔记和工程实验，先从建站时的三个技术选择说起。",
        rows: [
          {
            label: "动效",
            detail: "卡片展开与玻璃边缘共用同一个动画时钟。",
          },
          {
            label: "无障碍",
            detail: "开启减少动态效果后，面板直接展开。",
          },
          {
            label: "发布",
            detail: "原子切换版本，上线后检查 HTTP 响应。",
          },
        ],
      },
    ],
  },
};
