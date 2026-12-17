/**
 * Fake engine output with the right shapes, for UI development only.
 * Numbers are not real. Uses the drawn ring as every slice and floor.
 */
import type { Design, EngineResult, Envelope, Floor, PlotInput, RuleRecord } from "../types";

const records: RuleRecord[] = [
  {
    id: "far",
    nameEn: "Floor area ratio",
    nameTh: "อัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดิน",
    valueText: "FAR 6 : 1",
    whatItDoes: "Caps total floor area at 6 times the plot area.",
    kind: "check",
    toggleable: false,
    appliesTo: ["condo", "office"],
    source: { document: "Bangkok City Plan 2556", clause: "clause 15 (1)" },
    confidence: "verified",
  },
  {
    id: "side-setback",
    nameEn: "Side and rear setback",
    nameTh: "ระยะห่างจากแนวเขตที่ดิน",
    valueText: "2 m up to 9 m, 3 m up to 23 m",
    whatItDoes: "Keeps walls with windows back from the neighbours.",
    kind: "envelope",
    toggleable: true,
    appliesTo: ["condo", "office"],
    source: { document: "Ministerial Regulation 55", clause: "clause 50" },
    confidence: "secondary",
  },
];

function ringArea(ring: [number, number][]): number {
  // rough planar area in sqm near Bangkok, for the stub only
  const k = 111_320;
  const cos = Math.cos((ring[0]?.[1] ?? 13.75) * Math.PI / 180);
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    a += x1 * k * cos * y2 * k - x2 * k * cos * y1 * k;
  }
  return Math.abs(a / 2);
}

export function stubResult(input: PlotInput): EngineResult {
  if (input.ring.length < 3) {
    return { ok: false, error: { code: "too-few-vertices", message: "A plot needs at least 3 corners." } };
  }
  const area = Math.round(ringArea(input.ring));
  const poly = [[...input.ring]];
  const env = (regime: "low-rise" | "high-rise", top: number): Envelope => ({
    regime,
    available: true,
    slices: Array.from({ length: top }, (_, h) => ({ heightM: h, polygons: [poly], areaSqm: area })),
    maxHeightM: top,
  });
  const floors = (n: number): Floor[] =>
    Array.from({ length: n }, (_, i) => ({ index: i, baseM: i * 3.2, topM: (i + 1) * 3.2, polygons: [poly], areaSqm: Math.round(area * 0.6) }));
  const design = (id: Design["id"], name: string, n: number, isReference = false): Design => {
    const fl = floors(n);
    const total = fl.reduce((s, f) => s + f.areaSqm, 0);
    return {
      id, name, regime: "high-rise", isReference, floors: fl, totalFloorAreaSqm: total, heightM: n * 3.2,
      footprintSqm: fl[0]?.areaSqm ?? 0, far: area ? total / area : 0, openSpaceSqm: area - (fl[0]?.areaSqm ?? 0),
      units: Math.floor((total * 0.75) / 35), parkingSpaces: 0,
      checks: [{ ruleId: "far", label: "Floor area ratio", status: "pass", actual: `${total} sqm`, limit: `max ${area * 6} sqm` }],
      passes: true,
    };
  };
  return {
    ok: true,
    metrics: {
      plotAreaSqm: area, maxFloorAreaSqm: area * 6, requiredOpenSpaceSqm: Math.round(area * 0.3),
      requiredPermeableSqm: Math.round(area * 0.15), maxHeightM: 60, regimeAvailable: { "low-rise": true, "high-rise": true },
    },
    ruleRecords: records,
    rules: [
      { ruleId: "far", status: "info", valueText: `max ${area * 6} sqm` },
      { ruleId: "side-setback", status: input.disabledRules.includes("side-setback") ? "ignored" : "info", valueText: "2 m / 3 m" },
    ],
    envelopes: { "low-rise": env("low-rise", 22), "high-rise": env("high-rise", 60) },
    designs: [design("tower-podium", "Tower with podium", 18), design("slab", "Slab", 12)],
    reference: design("envelope-reference", "Envelope reference (ignores floor area limits)", 20, true),
    warnings: ["Stub engine: numbers are placeholders."],
  };
}
