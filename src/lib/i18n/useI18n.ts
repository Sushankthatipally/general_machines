"use client";

import { useMemo, useSyncExternalStore } from "react";
import * as f from "./format";
import { getAreaUnit, getLocale, subscribe } from "./locale";
import { translate, type T } from "./translate";
import type { Locale } from "./types";

export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, () => "en");
}

export function useAreaUnit(): f.AreaUnit {
  return useSyncExternalStore(subscribe, getAreaUnit, () => "sqm");
}

/** Messages and formatters for the current language. */
export function useI18n() {
  const locale = useLocale();
  const unit = useAreaUnit();
  return useMemo(() => {
    const t: T = (key, vars) => translate(locale, key, vars);
    return {
      locale,
      unit,
      t,
      thb: (n: number) => f.formatTHB(n, locale),
      perWah: (n: number) => f.formatPerWah(n, locale),
      sqm: (n: number) => f.formatSqm(n, locale),
      area: (sqm: number) => f.formatArea(sqm, locale, unit),
      raiNganWah: (sqm: number) => f.formatRaiNganWah(sqm, locale),
      date: (d: Date) => f.formatDate(d, locale),
      metres: (m: number, digits = 0) => f.formatMetres(m, locale, digits),
      distance: (m: number) => f.formatDistance(m, locale),
      minutes: (n: number) => f.formatMinutes(n, locale),
      num: f.formatNumber,
      pct: f.formatPct,
    };
  }, [locale, unit]);
}

export type I18n = ReturnType<typeof useI18n>;
