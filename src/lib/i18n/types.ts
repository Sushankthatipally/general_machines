export type Locale = "en" | "th";

export const LOCALES: readonly Locale[] = ["en", "th"];

/** A message: plain text, or plural forms picked by the count variable. Thai has one form, so Thai uses plain text. */
export type Msg = string | { one: string; other: string };
