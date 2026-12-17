/** Number formats shared by the chat answers, matching the panels. */
export const n0 = (x: number) => Math.round(x).toLocaleString("en-US");
export const n1 = (x: number) =>
  (Math.round(x * 10) / 10).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Road widths read best without a trailing ".0". */
export const m = (x: number) => `${Number.isInteger(x) ? x : n1(x)} m`;
