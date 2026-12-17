/**
 * Shapes an engine result into what the client report prints. Pure: no React, no browser.
 */
import { makeFrame } from "@/lib/geometry/frame";
import { RAI_SQM } from "@/lib/geometry/plotAt";
import { permitsFor, type PermitStep } from "@/lib/permits";
import { defaultAssumptions } from "@/lib/rules/evaluate";
import { USES, ruleById } from "@/lib/rules/y8";
import { defaultAssumptions as moneyDefaults, landValue, proForma, type LandValue, type ProForma, type ValueData, type ValueSource } from "@/lib/value";
import { nearbyRoads, type NamedLine } from "@/lib/value/nearby";
import type {
  Assumptions,
  BuildingTypeId,
  Check,
  Design,
  DesignId,
  EngineResult,
  Envelope,
  LngLat,
  MultiPolygon,
  PlotInput,
  RuleRecord,
  RuleSource,
} from "@/lib/types";

export type OkResult = Extract<EngineResult, { ok: true }>;

export const DISCLAIMER = "A first look, not legal advice.";
export const DISCLAIMER_TH = "ข้อมูลเบื้องต้น ไม่ใช่คำปรึกษาทางกฎหมาย";

const TYPE_TH: Record<BuildingTypeId, string> = {
  condo: "อาคารชุด",
  "serviced-apartment": "อาคารอยู่อาศัยรวม",
  "mixed-use": "ร้านค้าและอาคารชุด",
  hotel: "โรงแรม",
  office: "อาคารสำนักงาน",
};

export const fmt = (n: number, digits = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** "Bangkok City Plan 2556 (2013)" + "clause 15" -> "Bangkok City Plan 2556 (2013), clause 15". */
export function cite(source: RuleSource): string {
  return source.clause ? `${source.document}, ${source.clause}` : source.document;
}

/** Short citation for tables: "Bangkok City Plan 2556 (Royal Gazette ...)" -> "Bangkok City Plan 2556, clause 15". */
export function shortCite(source: RuleSource): string {
  const clause = source.clause.trim();
  // A clause that already names its documents ("MR55 clause 41; Bangkok clause 50") says it all.
  if (/\bMR\d+|\bBangkok clause/.test(clause)) return clause;
  const doc = source.document.replace(/\s*\([^)]*\)/g, "").split(/[;,]/)[0].trim();
  return clause ? `${doc}, ${clause}` : doc;
}

/** Thai land units: 1 rai = 4 ngan = 400 square wah = 1,600 sqm. */
export function raiNganWah(sqm: number): { rai: number; ngan: number; wah: number; text: string; textTh: string } {
  const totalWah = Math.round(sqm / 4);
  const rai = Math.floor(totalWah / 400);
  const ngan = Math.floor((totalWah - rai * 400) / 100);
  const wah = totalWah - rai * 400 - ngan * 100;
  return { rai, ngan, wah, text: `${rai}-${ngan}-${wah} rai`, textTh: `${rai} ไร่ ${ngan} งาน ${wah} ตารางวา` };
}

// ---------------------------------------------------------------------------------------------
// Site frame: u runs along the main road edge, v points from the road into the plot.

export interface Pt2 {
  u: number;
  v: number;
}

export interface SiteFrame {
  toSite(p: LngLat): Pt2;
  /** Angle of true north in the site drawing, in degrees clockwise from "up" (plot side away from the road). */
  northDeg: number;
  /** Edge the frame is built on (the main road edge, or the longest edge when there is no road). */
  edgeIndex: number;
}

/** The widest road edge, then the longest; the longest edge when there is no road. */
export function mainEdge(input: PlotInput): number {
  const frame = makeFrame(input.ring);
  const pts = input.ring.map((p) => frame.toLocal(p));
  const len = (i: number) => {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    return Math.hypot(b.x - a.x, b.y - a.y);
  };
  const roads = [...input.roads].sort((a, b) => b.widthM - a.widthM || len(b.edgeIndex) - len(a.edgeIndex));
  if (roads.length) return roads[0].edgeIndex;
  let best = 0;
  for (let i = 1; i < pts.length; i++) if (len(i) > len(best)) best = i;
  return best;
}

export function siteFrame(input: PlotInput): SiteFrame {
  const frame = makeFrame(input.ring);
  const pts = input.ring.map((p) => frame.toLocal(p));
  const edgeIndex = mainEdge(input);
  const a = pts[edgeIndex];
  const b = pts[(edgeIndex + 1) % pts.length];
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / L;
  const uy = (b.y - a.y) / L;
  // Normal pointing into the plot: the side where the plot's centre lies.
  let nx = -uy;
  let ny = ux;
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  if ((cx - a.x) * nx + (cy - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  // Where north (0, 1) lands: u = uy, v = ny. Up in the drawing is +v.
  const northDeg = (Math.atan2(uy, ny) * 180) / Math.PI;
  return {
    edgeIndex,
    northDeg,
    toSite: (p) => {
      const q = frame.toLocal(p);
      const dx = q.x - a.x;
      const dy = q.y - a.y;
      return { u: dx * ux + dy * uy, v: dx * nx + dy * ny };
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Site plan

export interface PlanRoad {
  edgeIndex: number;
  /** Band outside the plot edge, as wide as the road. */
  band: Pt2[];
  /** Where the label sits and its angle in degrees, kept readable (never upside down). */
  label: { at: Pt2; angleDeg: number; text: string };
}

export interface SitePlan {
  plot: Pt2[];
  /** Buildable area at ground level after setbacks. */
  buildable: Pt2[][];
  /** The selected design's ground floor. */
  footprint: Pt2[][];
  roads: PlanRoad[];
  northDeg: number;
  bounds: { minU: number; maxU: number; minV: number; maxV: number };
}

function outerRings(m: MultiPolygon, f: SiteFrame): Pt2[][] {
  return m.map((poly) => poly[0].map((p) => f.toSite(p)));
}

export function sitePlan(input: PlotInput, result: OkResult, design: Design | undefined): SitePlan {
  const f = siteFrame(input);
  const plot = input.ring.map((p) => f.toSite(p));
  const env = design ? result.envelopes[design.regime] : groundEnvelope(result);
  const buildable = env?.slices[0] ? outerRings(env.slices[0].polygons, f) : [];
  const footprint = design?.floors[0] ? outerRings(design.floors[0].polygons, f) : [];
  const n = plot.length;
  // Centre of the plot, used to push road bands outward.
  const cu = plot.reduce((s, p) => s + p.u, 0) / n;
  const cv = plot.reduce((s, p) => s + p.v, 0) / n;
  const roads: PlanRoad[] = input.roads.map((r) => {
    const a = plot[r.edgeIndex];
    const b = plot[(r.edgeIndex + 1) % n];
    const L = Math.hypot(b.u - a.u, b.v - a.v) || 1;
    let nu = -(b.v - a.v) / L;
    let nv = (b.u - a.u) / L;
    if ((cu - a.u) * nu + (cv - a.v) * nv > 0) {
      nu = -nu;
      nv = -nv;
    }
    const w = r.widthM;
    // The band runs a little past the plot corners so it reads as a street.
    const tu = (b.u - a.u) / L;
    const tv = (b.v - a.v) / L;
    const ext = Math.min(8, L * 0.25);
    const a2 = { u: a.u - tu * ext, v: a.v - tv * ext };
    const b2 = { u: b.u + tu * ext, v: b.v + tv * ext };
    const band = [a2, b2, { u: b2.u + nu * w, v: b2.v + nv * w }, { u: a2.u + nu * w, v: a2.v + nv * w }];
    let angleDeg = (Math.atan2(-(b.v - a.v), b.u - a.u) * 180) / Math.PI;
    if (angleDeg > 90) angleDeg -= 180;
    if (angleDeg < -90) angleDeg += 180;
    const mid = { u: (a.u + b.u) / 2 + (nu * w) / 2, v: (a.v + b.v) / 2 + (nv * w) / 2 };
    return {
      edgeIndex: r.edgeIndex,
      band,
      label: { at: mid, angleDeg, text: `${r.roadName ?? "Road"} · ${fmt(r.widthM, r.widthM % 1 ? 1 : 0)} m` },
    };
  });
  const all = [...plot, ...roads.flatMap((r) => r.band)];
  return {
    plot,
    buildable,
    footprint,
    roads,
    northDeg: f.northDeg,
    bounds: {
      minU: Math.min(...all.map((p) => p.u)),
      maxU: Math.max(...all.map((p) => p.u)),
      minV: Math.min(...all.map((p) => p.v)),
      maxV: Math.max(...all.map((p) => p.v)),
    },
  };
}

function groundEnvelope(result: OkResult): Envelope | undefined {
  const { envelopes } = result;
  if (envelopes["high-rise"].available && envelopes["high-rise"].slices.length) return envelopes["high-rise"];
  if (envelopes["low-rise"].available && envelopes["low-rise"].slices.length) return envelopes["low-rise"];
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// Elevations: front (looking from the road, along u) and side (along v, the road on the left).

export interface Span {
  from: number;
  to: number;
}

export interface ElevationBlock extends Span {
  baseM: number;
  topM: number;
  retail: boolean;
}

export interface Elevation {
  blocks: ElevationBlock[];
  /** Closed outline of the legal envelope, as [horizontal, height] points. */
  envelope: [number, number][];
  /** Plot extent along this view. */
  plot: Span;
  heightM: number;
  envelopeTopM: number;
}

/** Union of overlapping spans, sorted. */
export function mergeSpans(spans: Span[]): Span[] {
  const s = [...spans].sort((a, b) => a.from - b.from);
  const out: Span[] = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && x.from <= last.to + 0.01) last.to = Math.max(last.to, x.to);
    else out.push({ ...x });
  }
  return out;
}

function spansOf(m: MultiPolygon, f: SiteFrame, axis: "u" | "v"): Span[] {
  return mergeSpans(
    m.map((poly) => {
      const xs = poly[0].map((p) => f.toSite(p)[axis]);
      return { from: Math.min(...xs), to: Math.max(...xs) };
    }),
  );
}

/** Stepped outline of the envelope: left edges going up, right edges coming down. */
export function envelopeOutline(env: Envelope, f: SiteFrame, axis: "u" | "v"): [number, number][] {
  const slices = env.slices.filter((s) => s.areaSqm > 0 && s.polygons.length);
  if (!slices.length) return [];
  const rows = slices.map((s, i) => {
    const xs = s.polygons.flatMap((poly) => poly[0].map((p) => f.toSite(p)[axis]));
    const top = i + 1 < slices.length ? slices[i + 1].heightM : env.maxHeightM;
    return { from: Math.min(...xs), to: Math.max(...xs), base: s.heightM, top };
  });
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (const r of rows) {
    left.push([r.from, r.base], [r.from, r.top]);
    right.unshift([r.to, r.top], [r.to, r.base]);
  }
  return simplifyOutline([...left, ...right]);
}

/**
 * Rounds to 10 cm (finer steps do not show at print scale), then drops repeated points and the
 * middle point of any three on one vertical or horizontal line.
 */
export function simplifyOutline(pts: [number, number][]): [number, number][] {
  const r = (x: number) => Math.round(x * 10) / 10;
  const out: [number, number][] = [];
  for (const [x, y] of pts) {
    const p: [number, number] = [r(x), r(y)];
    const last = out[out.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    const prev = out[out.length - 2];
    if (prev && last && ((prev[0] === last[0] && last[0] === p[0]) || (prev[1] === last[1] && last[1] === p[1]))) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}

export function elevation(input: PlotInput, result: OkResult, design: Design, axis: "u" | "v"): Elevation {
  const f = siteFrame(input);
  const blocks = design.floors.flatMap((fl) =>
    spansOf(fl.polygons, f, axis).map((s) => ({ ...s, baseM: fl.baseM, topM: fl.topM, retail: fl.use === "retail" })),
  );
  const env = result.envelopes[design.regime];
  const xs = input.ring.map((p) => f.toSite(p)[axis]);
  return {
    blocks,
    envelope: envelopeOutline(env, f, axis),
    plot: { from: Math.min(...xs), to: Math.max(...xs) },
    heightM: design.heightM,
    envelopeTopM: env.maxHeightM,
  };
}

// ---------------------------------------------------------------------------------------------
// The whole report

export interface Headline {
  label: string;
  labelTh: string;
  value: string;
  unit?: string;
  note?: string;
}

export interface ReportRule {
  id: string;
  nameEn: string;
  nameTh: string;
  value: string;
  status: string;
  citation: string;
  confidence: RuleRecord["confidence"];
}

export interface ReportDesign {
  id: DesignId;
  name: string;
  isReference: boolean;
  selected: boolean;
  passes: boolean;
  failReason?: string;
  stats: { label: string; labelTh: string; value: string }[];
  checks: (Check & { citation?: string })[];
  passCount: number;
  scoredCount: number;
}

export interface ReportSource {
  document: string;
  clauses: string[];
  url?: string;
}

export interface Report {
  title: string;
  titleTh: string;
  roads: { name: string; widthM: number }[];
  plotAreaSqm: number;
  rai: ReturnType<typeof raiNganWah>;
  raiDecimal: number;
  buildingType: string;
  buildingTypeTh: string;
  headlines: Headline[];
  binding: { reason: string; citation?: string; url?: string } | null;
  rules: ReportRule[];
  designs: ReportDesign[];
  selectedId: DesignId | undefined;
  permits: PermitStep[];
  assumptions: { label: string; value: string }[];
  ignoredRules: string[];
  warnings: string[];
  sources: ReportSource[];
}

const STATUS_WORD: Record<string, string> = {
  pass: "Pass",
  fail: "Fail",
  ignored: "Ignored",
  "needs-input": "Check",
  "not-checked": "Check",
  info: "Info",
};

export function statusWord(s: string): string {
  return STATUS_WORD[s] ?? s;
}

function designStats(d: Design, plotAreaSqm: number): ReportDesign["stats"] {
  const s: ReportDesign["stats"] = [
    { label: "Floors", labelTh: "จำนวนชั้น", value: String(d.floors.length) },
    { label: "Height", labelTh: "ความสูง", value: `${fmt(d.heightM, 1)} m` },
    { label: "Floor area", labelTh: "พื้นที่อาคารรวม", value: `${fmt(d.totalFloorAreaSqm)} sqm` },
    { label: "FAR", labelTh: "FAR", value: d.far.toFixed(2) },
    { label: "Footprint", labelTh: "พื้นที่ชั้นล่าง", value: `${fmt(d.footprintSqm)} sqm` },
    { label: "Open space", labelTh: "ที่ว่าง", value: `${fmt(d.openSpaceSqm)} sqm (${Math.round((d.openSpaceSqm / plotAreaSqm) * 100)}%)` },
  ];
  if (d.rooms !== undefined) s.push({ label: "Hotel rooms", labelTh: "ห้องพัก", value: fmt(d.rooms) });
  else if (d.units > 0) s.push({ label: "Units", labelTh: "จำนวนห้องชุด", value: fmt(d.units) });
  if (d.retailSqm) s.push({ label: "Retail", labelTh: "พื้นที่ร้านค้า", value: `${fmt(d.retailSqm)} sqm` });
  if (d.sellableSqm) s.push({ label: "Sellable", labelTh: "พื้นที่ขาย", value: `${fmt(d.sellableSqm)} sqm` });
  s.push({ label: "Parking", labelTh: "ที่จอดรถ", value: `${fmt(d.parkingSpaces)} spaces` });
  return s;
}

function reportDesign(d: Design, plotAreaSqm: number, selected: boolean): ReportDesign {
  const scored = d.checks.filter((c) => c.status === "pass" || c.status === "fail");
  return {
    id: d.id,
    name: d.name,
    isReference: d.isReference,
    selected,
    passes: d.passes,
    ...(d.failReason ? { failReason: d.failReason } : {}),
    stats: designStats(d, plotAreaSqm),
    checks: d.checks.map((c) => {
      const r = ruleById.get(c.ruleId);
      return r ? { ...c, citation: shortCite(r.source) } : c;
    }),
    passCount: scored.filter((c) => c.status === "pass").length,
    scoredCount: scored.length,
  };
}

/** Plot title from its road names: "Plot on Nakhon Chai Si Road". */
export function plotTitle(input: PlotInput): { en: string; th: string } {
  const names = [...new Set(input.roads.map((r) => r.roadName).filter((x): x is string => !!x))];
  if (!names.length) return { en: "Plot in Bangkok", th: "ที่ดินในกรุงเทพมหานคร" };
  const en = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return { en: `Plot on ${en}`, th: `ที่ดินติด ${names.join(" และ ")}` };
}

export function buildReport(input: PlotInput, result: OkResult, designId?: DesignId): Report {
  const m = result.metrics;
  const all = [...result.designs, result.reference];
  const selected = all.find((d) => d.id === designId) ?? result.designs[0];
  const title = plotTitle(input);

  const bindingRule = m.maxFloorAreaRuleId ? ruleById.get(m.maxFloorAreaRuleId) : undefined;
  const headlines: Headline[] = [
    {
      label: "Max floor area",
      labelTh: "พื้นที่อาคารรวมสูงสุด",
      value: fmt(m.maxFloorAreaSqm),
      unit: "sqm",
      ...(m.farCapSqm !== undefined && m.farCapSqm !== m.maxFloorAreaSqm ? { note: `FAR alone allows ${fmt(m.farCapSqm)} sqm` } : {}),
    },
    { label: "Floor area ratio", labelTh: "FAR", value: `${fmt(m.maxFloorAreaSqm / m.plotAreaSqm, 2)} : 1`, note: "Zone ย.8 allows 6 : 1" },
    {
      label: "Max height",
      labelTh: "ความสูงสูงสุด",
      value: fmt(m.maxHeightM, 1),
      unit: "m",
      note: m.regimeAvailable["high-rise"] ? "High-rise allowed" : "Low-rise only, under 23 m",
    },
    { label: "Open space needed", labelTh: "ที่ว่างอย่างน้อย", value: fmt(m.requiredOpenSpaceSqm), unit: "sqm" },
    { label: "Permeable area", labelTh: "พื้นที่น้ำซึมผ่านได้", value: fmt(m.requiredPermeableSqm), unit: "sqm" },
  ];

  const resById = new Map(result.rules.map((r) => [r.ruleId, r]));
  const disabled = new Set(input.disabledRules);
  const rules: ReportRule[] = result.ruleRecords.map((r) => {
    const res = resById.get(r.id);
    return {
      id: r.id,
      nameEn: r.nameEn,
      nameTh: r.nameTh,
      value: res?.valueText ?? r.valueText,
      status: disabled.has(r.id) ? "ignored" : (res?.status ?? "info"),
      citation: cite(r.source),
      confidence: r.confidence,
    };
  });

  const a: Assumptions = { ...defaultAssumptions(input.buildingType), ...input.assumptions };
  const use = USES[input.buildingType];
  const assumptions = [
    { label: "Floor to floor height", value: `${fmt(a.floorToFloorM, 1)} m` },
    { label: "Sellable share of floor area", value: `${Math.round(a.netToGross * 100)}%` },
    ...(use.counts === "units" ? [{ label: "Average unit size", value: `${fmt(a.avgUnitSqm)} sqm` }] : []),
    ...(use.counts === "rooms" ? [{ label: "Average room size", value: `${fmt(a.avgUnitSqm)} sqm` }] : []),
    ...input.roads.map((r) => ({
      label: `Road width, ${r.roadName ?? `edge ${r.edgeIndex + 1}`}`,
      value: `${fmt(r.widthM, r.widthM % 1 ? 1 : 0)} m (${WIDTH_SOURCE[r.widthSource]})`,
    })),
  ];

  // Sources: every document the rules cite, with the clauses used.
  const byDoc = new Map<string, ReportSource>();
  for (const r of result.ruleRecords) {
    const s = byDoc.get(r.source.document) ?? { document: r.source.document, clauses: [], ...(r.source.url ? { url: r.source.url } : {}) };
    if (r.source.clause && !s.clauses.includes(r.source.clause)) s.clauses.push(r.source.clause);
    if (!s.url && r.source.url) s.url = r.source.url;
    byDoc.set(r.source.document, s);
  }

  return {
    title: title.en,
    titleTh: title.th,
    roads: input.roads.map((r) => ({ name: r.roadName ?? `Road on edge ${r.edgeIndex + 1}`, widthM: r.widthM })),
    plotAreaSqm: m.plotAreaSqm,
    rai: raiNganWah(m.plotAreaSqm),
    raiDecimal: Math.round((m.plotAreaSqm / RAI_SQM) * 100) / 100,
    buildingType: use.label,
    buildingTypeTh: TYPE_TH[input.buildingType],
    headlines,
    binding: m.maxFloorAreaReason
      ? {
          reason: m.maxFloorAreaReason,
          ...(bindingRule ? { citation: cite(bindingRule.source) } : {}),
          ...(bindingRule?.source.url ? { url: bindingRule.source.url } : {}),
        }
      : null,
    rules,
    designs: all.map((d) => reportDesign(d, m.plotAreaSqm, d.id === selected?.id)),
    selectedId: selected?.id,
    permits: permitsFor(result, input, selected?.id),
    assumptions,
    ignoredRules: input.disabledRules.map((id) => ruleById.get(id)?.nameEn ?? id),
    warnings: result.warnings,
    sources: [...byDoc.values()],
  };
}

const WIDTH_SOURCE: Record<PlotInput["roads"][number]["widthSource"], string> = {
  "osm-width": "mapped width",
  "osm-lanes": "estimated from lanes",
  "road-class": "estimated from road class",
  manual: "entered by hand",
};

// ---------------------------------------------------------------------------------------------
// Land and money: the land value and a quick pro forma for the selected design, at default assumptions.

export interface MoneySummary {
  land: LandValue;
  proForma: ProForma;
  designName: string;
  /** The default assumptions behind the numbers, in words. */
  basis: { label: string; value: string }[];
  sources: ValueSource[];
}

export function moneySummary(input: PlotInput, result: OkResult, design: Design | undefined, data: ValueData, lines: NamedLine[]): MoneySummary | null {
  if (!design) return null;
  const land = landValue(
    {
      plotAreaSqm: result.metrics.plotAreaSqm,
      frontageRoads: input.roads.map((r) => r.roadName).filter((n): n is string => !!n),
      nearbyRoads: nearbyRoads(input.ring, lines),
    },
    data,
  );
  const a = moneyDefaults(input.buildingType, data);
  const pf = proForma(
    { totalFloorAreaSqm: design.totalFloorAreaSqm, ...(design.sellableSqm !== undefined ? { sellableSqm: design.sellableSqm } : {}) },
    input.buildingType,
    { plotAreaSqm: result.metrics.plotAreaSqm, appraisedValueTHB: land.appraisedValueTHB },
    a,
    data.fees.transferFeePct,
  );
  const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
  const basis = [
    { label: "Land price", value: `฿${fmt(a.marketPerSqWah)} / sq wah (market mid)` },
    { label: "Construction", value: `฿${fmt(a.constructionPerSqm)} / sqm` },
    { label: "Soft costs", value: `${pct(a.softCostPct)} of construction` },
    ...(pf.revenueTHB !== null
      ? [
          { label: "Selling price", value: `฿${fmt(a.pricePerSqm)} / sqm sellable` },
          { label: "Sales cost", value: `${pct(a.salesCostPct)} of sales` },
          { label: "Target margin", value: `${pct(a.targetMarginPct)} of sales` },
        ]
      : []),
  ];
  const ids = new Set([...land.sources.map((x) => x.id), ...data.construction[input.buildingType].sourceIds, ...(data.sellingPrice[input.buildingType]?.sourceIds ?? [])]);
  return { land, proForma: pf, designName: design.name, basis, sources: data.sources.filter((x) => ids.has(x.id)) };
}
