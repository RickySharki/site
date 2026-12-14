import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type Locale = "en" | "zh";

const STORAGE_KEY = "ricky-locale";

const DOCUMENT_META: Record<Locale, { lang: string; title: string; description: string }> = {
  en: {
    lang: "en",
    title: "Ricky — Full-Stack & Harness Engineer",
    description:
      "Ricky is a Full-Stack & Harness Engineer at Specific AI. Explore cloud agent runtimes, Bring Your Own Agent workflows and CLIs designed for agents.",
  },
  zh: {
    lang: "zh-CN",
    title: "Ricky — 全栈 & Harness Engineer",
    description:
      "Ricky，Specific AI 全栈与 Harness Engineer，打造面向海外增长的 AI 员工平台与容器基础镜像，专注云端 Agent 运行时、BYOA 与 CLI 参数契约。",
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
  if (typeof navigator === "undefined") return "en";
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
  if (typeof window === "undefined") return "en";
  const stored = readStoredLocale();
  if (stored) return stored;

  const preset = document.documentElement.dataset.locale;
  if (preset === "zh" || preset === "en") return preset;

  return detectBrowserLocale();
}

function syncDocumentLocale(locale: Locale): void {
  if (typeof document === "undefined") return;
  const meta = DOCUMENT_META[locale];
  document.documentElement.dataset.locale = locale;
  document.documentElement.lang = meta.lang;
  document.title = meta.title;

  const desc = document.getElementById("metaDescription");
  if (desc) {
    desc.setAttribute("content", meta.description);
  }
}

interface LocaleContextValue {
  readonly locale: Locale;
  readonly selectLocale: (next: Locale) => void;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const hasManualRef = useRef<boolean>(readStoredLocale() !== null);
  const [locale, setLocale] = useState<Locale>(getInitialLocale);

  useEffect(() => {
    syncDocumentLocale(locale);
  }, [locale]);

  useEffect(() => {
    const onLanguageChange = () => {
      if (hasManualRef.current || readStoredLocale() !== null) return;
      setLocale(detectBrowserLocale());
    };
    window.addEventListener("languagechange", onLanguageChange);
    return () => {
      window.removeEventListener("languagechange", onLanguageChange);
    };
  }, []);

  const selectLocale = useCallback((next: Locale) => {
    hasManualRef.current = true;
    setLocale(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  }, []);

  return (
    <LocaleContext.Provider value={{ locale, selectLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error("useLocale must be used inside LocaleProvider");
  }
  return ctx;
}
