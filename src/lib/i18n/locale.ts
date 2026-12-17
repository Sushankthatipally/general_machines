/**
 * The site language and area unit, shared by every component without a provider.
 * Order on first load: ?lang=th|en in the URL, then the saved choice, then the browser's languages.
 * Server render is always English; the client switches right after hydration.
 */
import type { AreaUnit } from "./format";
import { LOCALES, type Locale } from "./types";

const LOCALE_KEY = "plotline.lang";
const UNIT_KEY = "plotline.areaUnit";

const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

/** Pick the starting language from the URL query, the saved value and the browser's languages. */
export function detectLocale(search: string, saved: string | null, languages: readonly string[]): Locale {
  const q = new URLSearchParams(search).get("lang");
  if (isLocale(q)) return q;
  if (isLocale(saved)) return saved;
  for (const l of languages) {
    const base = l.toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return "en";
}

let locale: Locale | null = null;
let unit: AreaUnit | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function applyLang(l: Locale) {
  if (typeof document !== "undefined") document.documentElement.lang = l;
}

export function getLocale(): Locale {
  if (locale) return locale;
  if (typeof window === "undefined") return "en";
  locale = detectLocale(window.location.search, storage()?.getItem(LOCALE_KEY) ?? null, navigator.languages ?? [navigator.language]);
  applyLang(locale);
  return locale;
}

export function setLocale(next: Locale) {
  locale = next;
  storage()?.setItem(LOCALE_KEY, next);
  applyLang(next);
  // A ?lang in the address would win on reload, so keep it in step.
  const url = new URL(window.location.href);
  if (url.searchParams.has("lang")) {
    url.searchParams.set("lang", next);
    window.history.replaceState(window.history.state, "", url);
  }
  emit();
}

/** Rai-ngan-wah by default in Thai, square metres in English, until the user picks one. */
export function getAreaUnit(): AreaUnit {
  if (typeof window === "undefined") return "sqm";
  if (!unit) {
    const saved = storage()?.getItem(UNIT_KEY);
    if (saved === "thai" || saved === "sqm") unit = saved;
  }
  return unit ?? (getLocale() === "th" ? "thai" : "sqm");
}

export function setAreaUnit(next: AreaUnit) {
  unit = next;
  storage()?.setItem(UNIT_KEY, next);
  emit();
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
