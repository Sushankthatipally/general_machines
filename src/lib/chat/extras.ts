/**
 * Facts about the plot beyond the zoning rules: what is nearby (OpenStreetMap, the flood map) and
 * what the land is worth (appraisal rates and a market range). The browser loads them, the model
 * gets them as context, and the code answers below use the same facts without the model.
 */
import type { ContextFacts } from "../context";
import { DISCLAIMER } from "../value";
import { formatPerWah, formatTHB } from "../value/format";
import type { LandValue, ValueConfidence, ValueData } from "../value/types";
import { n0 } from "./format";

const CONFIDENCE: Record<ValueConfidence, string> = {
  official: "official source",
  secondary: "secondary source",
  listing: "sale listings",
  assumption: "assumption",
};

/** Land value as plain facts for the model and the code answer. */
export function valueFacts(lv: LandValue, data: ValueData) {
  const r = lv.roadUsed;
  return {
    plotAreaSqWah: Math.round(lv.plotAreaSqWah),
    appraisal:
      r && lv.appraisalPerSqWah !== null && lv.appraisedValueTHB !== null
        ? {
            road: r.nameEn,
            match: lv.match,
            perSqWah: lv.appraisalPerSqWah,
            valueTHB: Math.round(lv.appraisedValueTHB),
            basis: r.basis,
            round: data.round,
            confidence: CONFIDENCE[r.confidence],
          }
        : null,
    market: {
      area: lv.marketRange.area,
      perSqWah: { low: lv.marketRange.low, mid: lv.marketRange.mid, high: lv.marketRange.high },
      valueTHB: {
        low: Math.round(lv.marketValueTHB.low),
        mid: Math.round(lv.marketValueTHB.mid),
        high: Math.round(lv.marketValueTHB.high),
      },
      asOf: lv.marketRange.asOf,
      confidence: CONFIDENCE[lv.marketRange.confidence],
    },
    notes: lv.notes,
    disclaimer: DISCLAIMER,
    sources: lv.sources.map((s) => ({ title: s.title, publisher: s.publisher, date: s.date, url: s.url })),
  };
}

export type ValueFacts = ReturnType<typeof valueFacts>;

export function valueAnswer(v: ValueFacts): string {
  const lines: string[] = [];
  const a = v.appraisal;
  if (a) {
    lines.push(
      `Appraised land value: ${formatTHB(a.valueTHB)} for ${n0(v.plotAreaSqWah)} sq wah at ${formatPerWah(a.perSqWah)}, the rate for ${a.road} (${a.confidence}).`,
    );
  }
  const m = v.market;
  lines.push(
    `Market range: ${formatTHB(m.valueTHB.low)} to ${formatTHB(m.valueTHB.high)}, mid ${formatTHB(m.valueTHB.mid)} (${formatPerWah(m.perSqWah.low)} to ${formatPerWah(m.perSqWah.high)}, from ${m.confidence} for ${m.area}, ${m.asOf}).`,
  );
  lines.push(...v.notes);
  const cited = [...new Set(v.sources.map((s) => `${s.publisher} (${s.date})`))];
  if (cited.length) lines.push(`Sources: ${cited.join("; ")}.`);
  lines.push(v.disclaimer);
  return lines.join("\n");
}

/** Site facts as sent to the chat: amenitiesFailed means only stations and flood are real. */
export type SiteFacts = ContextFacts & { amenitiesFailed?: boolean };

export function nearbyAnswer(f: SiteFacts): string {
  const lines: string[] = [f.walking];
  if (f.amenitiesFailed) {
    lines.push("Could not load schools, hospitals, malls and parks for this spot right now, so only stations and flood below are real.");
  }
  for (const c of f.nearby) {
    if (!c.nearest.length) {
      lines.push(`- ${c.category}: none within ${n0(c.withinM)} m.`);
      continue;
    }
    const near = c.nearest
      .slice(0, 2)
      .map((p) => `${p.name}${p.detail ? ` (${p.detail})` : ""}, ${p.walkMin} min walk (${n0(p.walkM)} m)`)
      .join("; ");
    lines.push(`- ${c.category}: ${c.count} within ${n0(c.withinM)} m. Nearest: ${near}.`);
  }
  const fl = f.flood;
  if (!fl || !fl.coveredByMap) {
    lines.push("Flood: the flood map does not cover this plot.");
  } else {
    lines.push(
      fl.nearestFlaggedCellM === null
        ? `Flood: no flagged cells within ${n0(fl.searchedUpToM)} m in the map of ${fl.observed}.`
        : `Flood: the nearest flagged cell is ${n0(fl.nearestFlaggedCellM)} m away, with ${fl.flaggedCellsWithinM.cells} flagged within ${n0(fl.flaggedCellsWithinM.m)} m (map of ${fl.observed}).`,
    );
    lines.push(`${fl.meaning} ${fl.caveat}`);
  }
  const flood = fl ? `; ${fl.source} (${fl.licence}) for the flood map` : "";
  lines.push(`Sources: OpenStreetMap contributors (ODbL) for places, stations and walks${flood}.`);
  return lines.join("\n");
}
