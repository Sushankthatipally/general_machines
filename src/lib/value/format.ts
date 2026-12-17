/** Baht for a panel: full below a million, then ฿412.5M (ล้าน) and ฿1.2B (พันล้าน). */
export function formatTHB(n: number): string {
  const sign = n < 0 ? "-" : "";
  const v = Math.abs(n);
  const short = (x: number, unit: string) => `${sign}฿${(Math.round(x * 10) / 10).toString()}${unit}`;
  if (v >= 1e9) return short(v / 1e9, "B");
  if (v >= 1e6) return short(v / 1e6, "M");
  return `${sign}฿${Math.round(v).toLocaleString("en-US")}`;
}

/** A rate per square wah, e.g. ฿260,000 / sq wah. */
export function formatPerWah(n: number): string {
  return `${formatTHB(n)} / sq wah`;
}
