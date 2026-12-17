import { en, type MessageKey } from "./en";
import { th } from "./th";
import type { Locale, Msg } from "./types";

const DICTS: Record<Locale, Record<MessageKey, Msg>> = { en, th };

export type Vars = Record<string, string | number>;

const plural: Record<Locale, Intl.PluralRules> = { en: new Intl.PluralRules("en"), th: new Intl.PluralRules("th") };

/** The message for a key in a locale, with {var} filled in. A one/other message picks by vars.count. */
export function translate(locale: Locale, key: MessageKey, vars?: Vars): string {
  const msg = DICTS[locale][key] ?? en[key];
  const text = typeof msg === "string" ? msg : plural[locale].select(Number(vars?.count ?? 0)) === "one" ? msg.one : msg.other;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

export type T = (key: MessageKey, vars?: Vars) => string;
