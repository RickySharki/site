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
    intro: "I build AI teammates at Specific AI and design plug-and-play tools that bring the same sales workflows to your own agent.",
    work: "See the work",
    projects: [
      ["Cloud Agent", "One opportunity. Three AI teammates.", "I build the cloud workspace and runtime at Specific AI. Owen spots a tender, Lucy finds the buyer, and Rick flags risks before the team commits."],
      ["BYOA", "Prefer your local sandbox? Connect your own agent.", "Bring Your Own Agent keeps your tools and product knowledge close. In this design, a local agent picks up Lucy’s lead, checks your catalog and returns a draft for review."],
      ["Plug & Play", "Try wuse-cli with your own agent.", "Search my work from your terminal or your agent. Both use the same local daemon. The workflow tab shows how I apply this idea to sales with Skills, Specific CLI and a platform that manages permissions, schedules and replies."],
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
      "My work spans cloud runtimes, Bring Your Own Agent (BYOA) handoffs and a plug-and-play system that combines Skills, Specific CLI and shared business services. I keep a ",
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
    intro: "我在 Specific AI 构建云端 AI 员工，也在设计一套即插即用的系统，让你自己的 Agent 学会做外贸。",
    work: "查看项目",
    projects: [
      ["云端 Agent", "一条商机，三位 AI 队友。", "我在 Specific AI 构建云端工作台和 Agent 运行时。Owen 发现招标项目，Lucy 找到采购负责人，Rick 在签约前标出需要核实的风险。"],
      ["BYOA", "不想离开你的本地 Sandbox？连接你自己的 Agent。", "保留你熟悉的工具和产品资料。我的 BYOA 设计让本地 Agent 接手 Lucy 找到的商机，对照本地产品目录拟好邮件，再把草稿交回工作台。"],
      ["即插即用", "用 wuse-cli 了解我。", "在终端查我的项目，或让 Agent 读取 SKILL.md 直接调用 CLI 来查。两者共用一个本地 daemon。切到「业务回放」，看我如何把同样的思路用在外贸系统里，由 Skills 引导操作、Specific CLI 提供工具、平台负责权限、排程和回信。"],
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
      "我的工作涵盖云端运行时、BYOA 上下文交接，以及由 Skills、Specific CLI 与业务服务组成的即插即用系统。我也在整理一个 ",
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
