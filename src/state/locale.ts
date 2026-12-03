import { createEffect, createSignal, onSettled } from "solid-js";

export type Locale = "en" | "zh";

const STORAGE_KEY = "ricky-locale";

const DOCUMENT_META: Record<Locale, { lang: string; title: string; description: string }> = {
  en: {
    lang: "en",
    title: "Ricky",
    description:
      "Ricky is a full-stack and harness engineer at Specific AI building 24/7 AI teammates and reproducible container base images.",
  },
  zh: {
    lang: "zh-CN",
    title: "Ricky",
    description:
      "Ricky，Specific AI 全栈与 Harness 工程师，负责 AI 员工核心平台与标准化容器基础镜像交付。",
  },
};

function readStoredLocale(): Locale | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "zh" || saved === "en" ? saved : null;
  } catch {
    return null;
  }
}

export function detectBrowserLocale(): Locale {
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : [];

  for (const raw of candidates) {
    const tag = String(raw || "").trim().toLowerCase();
    if (!tag) continue;
    if (tag === "zh" || tag.startsWith("zh-")) return "zh";
    if (tag === "en" || tag.startsWith("en-")) return "en";
  }

  return "en";
}

function getInitialLocale(): Locale {
  const stored = readStoredLocale();
  if (stored) return stored;

  const preset = document.documentElement.dataset.locale;
  if (preset === "zh" || preset === "en") return preset;

  return detectBrowserLocale();
}

function syncDocumentLocale(locale: Locale): void {
  const meta = DOCUMENT_META[locale];
  document.documentElement.dataset.locale = locale;
  document.documentElement.lang = meta.lang;
  document.title = meta.title;

  const desc = document.getElementById("metaDescription");
  if (desc) {
    desc.setAttribute("content", meta.description);
  }
}

export function createLocaleState() {
  let hasManualSelection = readStoredLocale() !== null;
  const [locale, setLocaleSignal] = createSignal<Locale>(getInitialLocale());

  createEffect(
    () => locale(),
    (next) => {
      syncDocumentLocale(next);
    },
  );

  onSettled(() => {
    const onLanguageChange = () => {
      if (hasManualSelection || readStoredLocale() !== null) return;
      setLocaleSignal(detectBrowserLocale());
    };
    window.addEventListener("languagechange", onLanguageChange);
    return () => {
      window.removeEventListener("languagechange", onLanguageChange);
    };
  });

  const selectLocale = (next: Locale) => {
    hasManualSelection = true;
    setLocaleSignal(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  };

  return { locale, selectLocale };
}
