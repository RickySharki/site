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
    intro: "I build AI teammates at Specific AI. My work spans cloud runtimes, tools for agents you bring yourself, and command lines agents can learn from.",
    work: "Explore my work",
    projects: [
      ["Cloud Agent", "What survives a disconnect?", "I built a PostgreSQL-backed cloud runtime with workspace checkpoints. Drop the connection after a send, then recover without sending twice."],
      ["BYOA", "Bring your own agent.", "I explore how different agents can work from the same context. Pick a topic and take a source-backed prompt to your own agent."],
      ["CLI", "Make errors actionable.", "I design CLI schemas and error responses for agents. Run this sample command, then use the returned constraint to correct it."],
    ],
    details: "Details",
    collapse: "Hide details",
    skipToContent: "Skip to content",
    roleSubtitle: "Full-stack & Harness Engineer",
    avatarAlt: "Ricky portrait icon",
    localeSwitcherLabel: "Language",
    deckTabsLabel: "Work and technical areas",
    signatureLabel: "Ricky signature",
    lead: "i'm ricky, a full-stack and harness engineer building autonomous software that holds up long after the first demo.",
    workLead: "currently at ",
    companyName: "Specific AI",
    companyUrl: SPECIFIC_AI_URL,
    workMiddle:
      ", where we build 24/7 AI teammates for global growth. i lead core engineering across the ",
    platformToken: "AI teammate platform",
    workConnector: " and the ",
    imagesToken: "container base images",
    workEnding: " that power isolated production instances.",
    craftLead:
      "my day-to-day sits across typed web consoles, CLI gateways, multi-channel execution loops, and reproducible container delivery. i also keep a growing ",
    techShelfLink: "tech shelf",
    craftEnding: " for engineering writeups, harness patterns, and technical experiments.",
    contactLead: "reach out on ",
    githubLabel: "github",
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
          "Building the web workspace, admin console, CLI gateway, and multi-channel execution workflows behind Specific AI's 24/7 global growth teammates.",
        rows: [
          {
            label: "Web & Admin Console",
            detail: "Typed TypeScript interfaces & observability",
          },
          {
            label: "CLI Gateway & Channels",
            detail: "Reliable multi-channel routing & receipts",
          },
          {
            label: "Multi-Tenant Isolation",
            detail: "Strict tenant boundaries & safe state transitions",
          },
        ],
      },
      {
        id: "images",
        tabLabel: "Base Images",
        title: "Container Base Images",
        summary:
          "Owning the container base images, skill packaging, and delivery harness that keep every autonomous teammate reproducible across environments.",
        rows: [
          {
            label: "Hardened Base Images",
            detail: "Reproducible container builds & lean boot",
          },
          {
            label: "Skill & Tool Packaging",
            detail: "Versioned bundles & predictable execution",
          },
          {
            label: "Release & Rollback Flow",
            detail: "Safe upgrades across isolated hosts",
          },
        ],
      },
      {
        id: "tech",
        tabLabel: "Tech Shelf",
        title: "Tech Shelf",
        summary:
          "Three engineering decisions behind this site, from the way a glass panel opens to how a new release goes live.",
        rows: [
          {
            label: "Motion",
            detail: "The panel and its glass edge share one animation clock.",
          },
          {
            label: "Accessibility",
            detail: "Reduced motion opens the panel immediately.",
          },
          {
            label: "Delivery",
            detail: "Each release switches atomically and gets an HTTP check.",
          },
        ],
      },
    ],
  },
  zh: {
    intro: "我在 Specific AI 做 AI 员工。我构建云端 Agent，探索如何接入你自己的 Agent，也设计让它读懂错误、自己修正的 CLI。",
    work: "看看我的工作",
    projects: [
      ["云端 Agent", "断线之后，任务怎么办？", "我为云端 Agent 构建了基于 PostgreSQL 的运行时，把任务进度和工作区关联起来。试试在发送后断网，再从检查点恢复。"],
      ["BYOA", "带上你自己的 Agent。", "我在探索如何让不同 Agent 使用同一份上下文。选择主题，生成一条带公开资料地址的任务，交给你常用的 Agent。"],
      ["CLI", "让错误也能指导下一步。", "我设计面向 Agent 的命令结构、参数约束和错误反馈。先运行一次，再按返回的提示修正参数。这里用一条示例命令演示。"],
    ],
    details: "工作细节",
    collapse: "收起细节",
    skipToContent: "跳至正文",
    roleSubtitle: "全栈 & Harness Engineer",
    avatarAlt: "Ricky 头像",
    localeSwitcherLabel: "切换语言",
    deckTabsLabel: "负责方向与技术货架",
    signatureLabel: "Ricky 签名",
    lead: "我是 Ricky，一名全栈与 Harness 工程师，专注打造在真实生产环境里能长期稳定运行的自主软件。",
    workLead: "目前在 ",
    companyName: "Specific AI",
    companyUrl: SPECIFIC_AI_URL,
    workMiddle: " 参与打造面向海外增长的 7×24 AI 员工。我负责 ",
    platformToken: "AI 员工核心平台",
    workConnector: " 与支撑隔离实例稳定运行的 ",
    imagesToken: "容器基础镜像",
    workEnding: "。",
    craftLead:
      "日常工作横跨强类型 Web 控制台、CLI 网关、多渠道执行闭环，以及可复现的容器交付体系。我也在持续整理一个 ",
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
        title: "AI 员工核心平台",
        summary:
          "负责 Specific AI 面向海外增长的 7×24 AI 员工平台核心研发，覆盖 Web 工作台、管理后台、CLI 网关与多渠道执行流程。",
        rows: [
          {
            label: "Web 与管理后台",
            detail: "强类型 TypeScript 界面与可观测面板",
          },
          {
            label: "CLI 网关与多渠道",
            detail: "稳定可靠的消息路由与回执闭环",
          },
          {
            label: "多租户隔离",
            detail: "严格租户边界与安全状态流转",
          },
        ],
      },
      {
        id: "images",
        tabLabel: "基础镜像",
        title: "容器基础镜像",
        summary:
          "负责底层容器基础镜像、技能与工具链打包，以及标准化交付 Harness，让每个隔离实例在不同环境中都能一致启动并长周期运行。",
        rows: [
          {
            label: "标准化基础镜像",
            detail: "可复现镜像构建与轻量快速启动",
          },
          {
            label: "技能与工具封装",
            detail: "版本化能力包与可控执行边界",
          },
          {
            label: "发布与回滚机制",
            detail: "跨隔离宿主的平滑升级与容错",
          },
        ],
      },
      {
        id: "tech",
        tabLabel: "技术货架",
        title: "技术货架",
        summary:
          "从眼前这张玻璃卡片如何展开，到新版网站如何上线，这里收录了我建站时做的三个技术选择。",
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
