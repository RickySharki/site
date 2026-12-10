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

export interface NotFoundCopy {
  readonly heading: string;
  readonly message: string;
  readonly backHome: string;
}

export interface SiteCopy {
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
  readonly notFound: NotFoundCopy;
}

export const GITHUB_URL = "https://github.com/RickySharki";
export const SPECIFIC_AI_URL = "https://specific-ai.com";

export const SITE_COPY: Record<Locale, SiteCopy> = {
  en: {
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
          "Reserved shelf for upcoming engineering writeups, harness architecture notes, and technical tools as I publish them here.",
        rows: [
          {
            label: "Harness Engineering",
            detail: "Durable loops, typed contracts & recovery",
          },
          {
            label: "Modern Frontend Craft",
            detail: "React, TanStack Router & WebGL2 Liquid Glass",
          },
          {
            label: "Zero-Downtime Delivery",
            detail: "Atomic deploys, base images & observability",
          },
        ],
      },
    ],
    notFound: {
      heading: "Page not found",
      message: "The path you requested does not exist on this site.",
      backHome: "Back to home",
    },
  },
  zh: {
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
          "为后续持续补充的技术项预留的展架，将用来分享 Harness 工程实践、系统笔记与自研工具。",
        rows: [
          {
            label: "Harness 工程实践",
            detail: "长周期执行闭环、类型契约与异常恢复",
          },
          {
            label: "现代前端架构",
            detail: "React、TanStack Router 与 WebGL2 液态玻璃",
          },
          {
            label: "零停机交付基建",
            detail: "原子发布、基础镜像与可观测性",
          },
        ],
      },
    ],
    notFound: {
      heading: "页面未找到",
      message: "你访问的路径不存在。",
      backHome: "返回首页",
    },
  },
};
