import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nearbyAnswer, valueAnswer, valueFacts } from "@/lib/chat/extras";
import { fallbackAnswer, matchChip, suggestionChips } from "@/lib/chat/fallback";
import { systemPrompt } from "@/lib/chat/prompt";
import { chatRequestSchema } from "@/lib/chat/request";
import { computeContext, contextFacts, parseBakedPoi, parseFlood, parseStations } from "@/lib/context";
import { computeFeasibility } from "@/lib/engine";
import { PRESETS } from "@/lib/presets";
import { DISCLAIMER, landValue } from "@/lib/value";
import { formatTHB } from "@/lib/value/format";
import type { ValueData } from "@/lib/value/types";
import type { LngLat } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, "utf8"));
const valueData = read("land-value.json") as ValueData;
const sample = PRESETS[0].input;
const centre: LngLat = [
  sample.ring.reduce((s, p) => s + p[0], 0) / sample.ring.length,
  sample.ring.reduce((s, p) => s + p[1], 0) / sample.ring.length,
];
const site = contextFacts(
  computeContext({
    origin: centre,
    pois: parseBakedPoi(read("context-poi.json")).pois,
    stations: parseStations(read("stations.geojson")),
    flood: parseFlood(read("context-flood.json")),
    poiSource: "baked",
  }),
);

describe("what's nearby", () => {
  it("lists the nearest places with walk minutes and names the sources", () => {
    const a = nearbyAnswer(site);
    const station = site.nearby.find((c) => c.category === "Rail stations")!.nearest[0];
    expect(a).toContain(station.name);
    expect(a).toContain(`${station.walkMin} min`);
    expect(a).toMatch(/^Sources: OpenStreetMap contributors/m);
  });

  it("says when amenities could not be loaded", () => {
    expect(nearbyAnswer({ ...site, amenitiesFailed: true })).toMatch(/could not load schools/i);
  });

  it("gives the flood note with its caveat and source", () => {
    const a = nearbyAnswer(site);
    expect(site.flood).not.toBeNull();
    expect(a).toContain(site.flood!.caveat);
    expect(a).toContain(site.flood!.source);
  });
});

describe("what is this plot worth", () => {
  it("gives the appraised value as a secondary source, the market range and the disclaimer", () => {
    const lv = landValue({ plotAreaSqm: 1600, frontageRoads: ["Samsen Road"] }, valueData);
    const a = valueAnswer(valueFacts(lv, valueData));
    expect(a).toContain(formatTHB(lv.appraisedValueTHB!));
    expect(a).toMatch(/secondary source/i);
    expect(a).toContain(formatTHB(lv.marketValueTHB.low));
    expect(a).toContain(formatTHB(lv.marketValueTHB.high));
    expect(a).toContain(DISCLAIMER);
    expect(a).toMatch(/^Sources: .*The Nation \(2026-12-05\)/m);
    expect(a).not.toMatch(/delays new land appraisals/);
  });

  it("says so when no appraisal rate is found, and still gives the market range", () => {
    const lv = landValue({ plotAreaSqm: 1600, frontageRoads: ["Nowhere Lane"] }, valueData);
    const a = valueAnswer(valueFacts(lv, valueData));
    expect(a).toMatch(/no appraisal rate/i);
    expect(a).toContain(formatTHB(lv.marketValueTHB.mid));
    expect(a).toContain(DISCLAIMER);
  });
});

describe("chips and plumbing", () => {
  it("offers the two chips once there is a plot", () => {
    const labels = suggestionChips(sample).map((c) => c.label);
    expect(labels).toContain("What's nearby?");
    expect(labels).toContain("What is this plot worth?");
    expect(suggestionChips(null).map((c) => c.label)).not.toContain("What's nearby?");
  });

  it("matches nearby and value questions", () => {
    expect(matchChip("is there a BTS station near the plot?")).toBe("nearby");
    expect(matchChip("does it flood here?")).toBe("nearby");
    expect(matchChip("what is the land worth?")).toBe("value");
    expect(matchChip("land price per square wah")).toBe("value");
  });

  it("says the facts are still loading when the code answer has none yet", () => {
    const r = computeFeasibility(sample);
    expect(fallbackAnswer("nearby", sample, r).text).toMatch(/still loading/i);
    expect(fallbackAnswer("value", sample, r).text).toMatch(/still loading/i);
    expect(fallbackAnswer("nearby", sample, r, undefined, undefined, { site }).text).toContain(site.flood!.caveat);
  });

  it("carries the facts in the request and tells the model how to use them", () => {
    const msg = { id: "u", role: "user", parts: [{ type: "text", text: "what's nearby?" }] };
    const lv = valueFacts(landValue({ plotAreaSqm: 1600, frontageRoads: ["Samsen Road"] }, valueData), valueData);
    const parsed = chatRequestSchema.parse({ messages: [msg], input: sample, site, value: lv });
    expect(parsed.site).toEqual(site);
    expect(parsed.value).toEqual(lv);
    const p = systemPrompt({});
    expect(p).toMatch(/landValue\.disclaimer/);
    expect(p).toMatch(/flood caveat/i);
  });
});
