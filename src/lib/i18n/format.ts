/**
 * Number, money, area, date and distance formatting for English and Thai. Pure, no React.
 * Thai mode uses Thai unit words (ตร.ม., ไร่ งาน ตร.ว., ล้าน, นาที) and Buddhist-era years.
 */
import type { Locale } from "./types";

const grouped = (n: number, digits: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 12,345 or 12,345.6 with fixed decimals. Thai uses the same Arabic digits and grouping. */
export function formatNumber(n: number, digits = 0): string {
  return grouped(digits ? n : Math.round(n), digits);
}

/** At most one decimal, dropped when whole: 412.5, 3. */
const oneDp = (x: number) => (Math.round(x * 10) / 10).toString();

/**
 * Baht: full below a million, then millions and billions.
 * en: ฿950,000, ฿412.5M, ฿1.2B. th: ฿950,000, ฿412.5 ล้าน, ฿1,200 ล้าน (Thai counts large sums in ล้าน).
 */
export function formatTHB(n: number, locale: Locale): string {
  const sign = n < 0 ? "-" : "";
  const v = Math.abs(n);
  if (v < 1e6) return `${sign}฿${grouped(Math.round(v), 0)}`;
  if (locale === "th") {
    const m = v / 1e6;
    return `${sign}฿${m >= 1000 ? grouped(Math.round(m), 0) : oneDp(m)} ล้าน`;
  }
  return v >= 1e9 ? `${sign}฿${oneDp(v / 1e9)}B` : `${sign}฿${oneDp(v / 1e6)}M`;
}

/** A rate per square wah: ฿260,000 / sq wah, ฿260,000 / ตร.ว. */
export function formatPerWah(n: number, locale: Locale): string {
  return `${formatTHB(n, locale)} / ${locale === "th" ? "ตร.ว." : "sq wah"}`;
}

/** Square metres: 1,234 sqm, 1,234 ตร.ม. */
export function formatSqm(sqm: number, locale: Locale): string {
  return `${formatNumber(sqm)} ${locale === "th" ? "ตร.ม." : "sqm"}`;
}

/** Thai land units: 1 rai = 4 ngan = 400 square wah = 1,600 sqm. Square wah rounded to whole. */
export function raiNganWah(sqm: number): { rai: number; ngan: number; wah: number } {
  const total = Math.max(0, Math.round(sqm / 4));
  const rai = Math.floor(total / 400);
  const ngan = Math.floor((total - rai * 400) / 100);
  return { rai, ngan, wah: total - rai * 400 - ngan * 100 };
}

/** 1 ไร่ 2 งาน 47 ตร.ว. or 1 rai 2 ngan 47 sq wah. Zero parts are left out; zero land is 0 sq wah. */
export function formatRaiNganWah(sqm: number, locale: Locale): string {
  const { rai, ngan, wah } = raiNganWah(sqm);
  const words = locale === "th" ? ["ไร่", "งาน", "ตร.ว."] : ["rai", "ngan", "sq wah"];
  const parts = [rai, ngan, wah].map((v, i) => (v ? `${v} ${words[i]}` : "")).filter(Boolean);
  return parts.length ? parts.join(" ") : `0 ${words[2]}`;
}

export type AreaUnit = "sqm" | "thai";

/** An area in the chosen unit: square metres or rai-ngan-wah. */
export function formatArea(sqm: number, locale: Locale, unit: AreaUnit): string {
  return unit === "thai" ? formatRaiNganWah(sqm, locale) : formatSqm(sqm, locale);
}

const MONTHS_TH = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The calendar day in Bangkok, whatever the machine's time zone. */
function bangkokDay(d: Date): { day: number; month: number; year: number } {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", day: "numeric", month: "numeric", year: "numeric" }).formatToParts(d);
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { day: get("day"), month: get("month"), year: get("year") };
}

/** 17 December 2026, or 17 ธันวาคม 2569 (Buddhist era, year + 543) in Thai. */
export function formatDate(d: Date, locale: Locale): string {
  const { day, month, year } = bangkokDay(d);
  return locale === "th" ? `${day} ${MONTHS_TH[month - 1]} ${year + 543}` : `${day} ${MONTHS_EN[month - 1]} ${year}`;
}

/** Metres with an optional decimal: 12.5 m, 12.5 ม. */
export function formatMetres(m: number, locale: Locale, digits = 0): string {
  return `${formatNumber(m, digits)} ${locale === "th" ? "ม." : "m"}`;
}

/** A walking or straight-line distance: 350 m (to the nearest 10) under a kilometre, then 1.2 km / 1.2 กม. */
export function formatDistance(m: number, locale: Locale): string {
  if (m < 1000) return `${formatNumber(Math.round(m / 10) * 10)} ${locale === "th" ? "ม." : "m"}`;
  return `${(Math.round(m / 100) / 10).toFixed(1)} ${locale === "th" ? "กม." : "km"}`;
}

/** Minutes: 5 min, 5 นาที. */
export function formatMinutes(min: number, locale: Locale): string {
  return `${formatNumber(min)} ${locale === "th" ? "นาที" : "min"}`;
}

/** 12.5% with at most one decimal. */
export function formatPct(share: number): string {
  return `${oneDp(share * 100)}%`;
}
