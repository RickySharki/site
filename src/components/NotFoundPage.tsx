import { Link } from "@tanstack/react-router";
import { GlassButton, GlassCard, type GlassOptics } from "./liquid-glass";
import { LocaleToggle } from "./LocaleToggle";
import { SITE_COPY } from "../data/content";
import { useLocale } from "../state/locale";

const VICE_CARD_OPTICS: GlassOptics = {
  dark: {
    tintColor: "#1d1030",
    tint: 0.72,
    borderColor: "#ffa8c6",
    borderAlpha: 0.34,
    outlineColor: "#11091c",
    outlineAlpha: 0.28,
  },
};

export function NotFoundPage() {
  const { locale, selectLocale } = useLocale();
  const copy = SITE_COPY[locale];

  return (
    <main className="letter-shell" id="main-content">
      <header className="identity">
        <div className="name-block">
          <span className="name-wordmark">Ricky</span>
          <span className="name-sub">{copy.roleSubtitle}</span>
        </div>
        <LocaleToggle
          locale={locale}
          ariaLabel={copy.localeSwitcherLabel}
          onSelect={selectLocale}
        />
      </header>

      <GlassCard
        blur={6}
        tint={0.72}
        optics={VICE_CARD_OPTICS}
        className="rounded-[24px] p-7 sm:p-8"
      >
        <h1 className="deck-heading">{copy.notFound.heading}</h1>
        <p className="deck-summary">{copy.notFound.message}</p>
        <GlassButton asChild size="md" pull={false} tint={0.4}>
          <Link to="/">{copy.notFound.backHome}</Link>
        </GlassButton>
      </GlassCard>
    </main>
  );
}
