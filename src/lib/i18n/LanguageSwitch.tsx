"use client";

import { setAreaUnit, setLocale } from "./locale";
import { useAreaUnit, useI18n, useLocale } from "./useI18n";
import type { Locale } from "./types";
import type { AreaUnit } from "./format";

const seg = (on: boolean) =>
  `h-7 rounded-full px-2.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none ${
    on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
  }`;

/** EN | ไทย. Sets the language for the whole site and remembers it. */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const locale = useLocale();
  const { t } = useI18n();
  const opts: { id: Locale; label: string; lang: string }[] = [
    { id: "en", label: "EN", lang: "en" },
    { id: "th", label: "ไทย", lang: "th" },
  ];
  return (
    <div role="group" aria-label={t("lang.label")} className={`inline-flex items-center gap-0.5 rounded-full border bg-card p-0.5 ${className}`}>
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          lang={o.lang}
          aria-pressed={locale === o.id}
          aria-label={t("lang.switchTo", { lang: o.id === "th" ? "ไทย" : "English" })}
          onClick={() => locale !== o.id && setLocale(o.id)}
          className={seg(locale === o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** ตร.ม. | ไร่-งาน-วา. Thai mode starts on rai-ngan-wah. */
export function AreaUnitSwitch({ className = "" }: { className?: string }) {
  const unit = useAreaUnit();
  const { t } = useI18n();
  const opts: AreaUnit[] = ["sqm", "thai"];
  return (
    <div role="group" aria-label={t("units.label")} className={`inline-flex items-center gap-0.5 rounded-full border bg-card p-0.5 ${className}`}>
      {opts.map((u) => (
        <button key={u} type="button" aria-pressed={unit === u} onClick={() => unit !== u && setAreaUnit(u)} className={seg(unit === u)}>
          {t(u === "sqm" ? "units.sqm" : "units.thai")}
        </button>
      ))}
    </div>
  );
}
