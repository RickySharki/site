import { GlassTabs, type GlassTabOption } from "./liquid-glass";
import type { Locale } from "../state/locale";

export interface LocaleToggleProps {
  readonly locale: Locale;
  readonly ariaLabel: string;
  readonly onSelect: (next: Locale) => void;
}

const LOCALE_OPTIONS: readonly GlassTabOption<Locale>[] = [
  { value: "en", label: "EN", "aria-label": "English" },
  { value: "zh", label: "中文", "aria-label": "简体中文" },
];

export function LocaleToggle({ locale, ariaLabel, onSelect }: LocaleToggleProps) {
  return (
    <GlassTabs<Locale>
      aria-label={ariaLabel}
      value={locale}
      onValueChange={onSelect}
      options={LOCALE_OPTIONS}
      size="sm"
      className="border border-pink-200/20 bg-[#1b102d]/70"
      highlightClassName="bg-[#ff5b95]/30 dark:bg-[#ff5b95]/35"
    />
  );
}
