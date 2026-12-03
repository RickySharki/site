import { createEffect, createSignal, onSettled } from "solid-js";

export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "ricky-theme";
const THEME_COLORS: Record<ThemeMode, string> = {
  light: "#fafaf8",
  dark: "#0c0c0b",
};

function readStoredTheme(): ThemeMode | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "dark" || saved === "light" ? saved : null;
  } catch {
    return null;
  }
}

function getInitialTheme(): ThemeMode {
  const stored = readStoredTheme();
  if (stored) return stored;
  if (document.documentElement.dataset.theme === "dark") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function syncDocumentTheme(mode: ThemeMode): void {
  document.documentElement.dataset.theme = mode === "dark" ? "dark" : "";
  const meta = document.getElementById("themeColorMeta");
  if (meta) {
    meta.setAttribute("content", THEME_COLORS[mode]);
  }
}

export function createThemeState() {
  const [theme, setThemeSignal] = createSignal<ThemeMode>(getInitialTheme());

  createEffect(
    () => theme(),
    (mode) => {
      syncDocumentTheme(mode);
    },
  );

  onSettled(() => {
    const systemDarkQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = (event: MediaQueryListEvent) => {
      if (readStoredTheme() !== null) return;
      setThemeSignal(event.matches ? "dark" : "light");
    };
    systemDarkQuery.addEventListener("change", onSystemChange);
    return () => {
      systemDarkQuery.removeEventListener("change", onSystemChange);
    };
  });

  const selectTheme = (mode: ThemeMode) => {
    setThemeSignal(mode);
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  };

  return { theme, selectTheme };
}
