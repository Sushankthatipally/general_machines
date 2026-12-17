/**
 * Sellable area, unit count and unit mix for a residential design.
 * Parking per unit applies to units of 60 sqm or more, so the mix decides how many spaces that rule needs.
 */
import { Y8 } from "../rules/y8";
import type { UnitMixEntry } from "../types";

/** Default mix by unit count: an assumption the user can change. */
export const DEFAULT_UNIT_MIX: UnitMixEntry[] = [
  { type: "studio", sizeSqm: 28, share: 0.3 },
  { type: "1-bed", sizeSqm: 35, share: 0.5 },
  { type: "2-bed", sizeSqm: 60, share: 0.2 },
];

export interface UnitsResult {
  sellableSqm: number;
  units: number;
  /** With counts; absent when one average unit size is used instead of a mix. */
  mix?: (UnitMixEntry & { count: number })[];
  /** Units of 60 sqm or more (each needs a parking space). */
  parkingUnits: number;
}

/** Drops entries that cannot be used and scales shares to sum to 1. Null when nothing usable is left. */
export function cleanMix(mix: UnitMixEntry[]): UnitMixEntry[] | null {
  const ok = mix.filter((m) => Number.isFinite(m.sizeSqm) && m.sizeSqm > 0 && Number.isFinite(m.share) && m.share > 0);
  const total = ok.reduce((s, m) => s + m.share, 0);
  return ok.length && total > 0 ? ok.map((m) => ({ ...m, share: m.share / total })) : null;
}

export function unitsFor(gfaSqm: number, netToGross: number, avgUnitSqm: number, mix?: UnitMixEntry[]): UnitsResult {
  const sellableSqm = Math.round(gfaSqm * netToGross);
  const clean = mix ? cleanMix(mix) : null;
  if (!clean) {
    const units = avgUnitSqm > 0 ? Math.floor(sellableSqm / avgUnitSqm) : 0;
    return { sellableSqm, units, parkingUnits: avgUnitSqm >= Y8.parking.minUnitSqm ? units : 0 };
  }
  const avg = clean.reduce((s, m) => s + m.share * m.sizeSqm, 0);
  const total = Math.floor(sellableSqm / avg);
  // Largest remainder, so the counts add up to the total.
  const raw = clean.map((m) => total * m.share);
  const counts = raw.map(Math.floor);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem);
  const missing = total - counts.reduce((s, c) => s + c, 0);
  for (let k = 0; k < missing; k++) counts[order[k % order.length].i]++;
  // Rounding up can overshoot the sellable area; drop the largest units first until it fits.
  const area = () => counts.reduce((s, c, i) => s + c * clean[i].sizeSqm, 0);
  const bySize = clean.map((m, i) => i).sort((a, b) => clean[b].sizeSqm - clean[a].sizeSqm);
  while (area() > sellableSqm) {
    const i = bySize.find((j) => counts[j] > 0);
    if (i === undefined) break;
    counts[i]--;
  }
  const out = clean.map((m, i) => ({ ...m, count: counts[i] }));
  return {
    sellableSqm,
    units: counts.reduce((s, c) => s + c, 0),
    mix: out,
    parkingUnits: out.filter((m) => m.sizeSqm >= Y8.parking.minUnitSqm).reduce((s, m) => s + m.count, 0),
  };
}
