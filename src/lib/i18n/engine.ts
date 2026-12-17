/**
 * Thai for engine text: rule names from the rule records, building types, design names, and the
 * most visible "why this limit" sentences. The engine writes English; these read its output and
 * give the Thai version, falling back to the English text for anything they do not recognise.
 */
import type { Explanation } from "../explain";
import { RULES } from "../rules/y8";
import type { BuildingTypeId, RuleId } from "../types";
import type { MessageKey } from "./en";
import { translate, type Vars } from "./translate";
import type { Locale } from "./types";

const records = new Map(RULES.map((r) => [r.id, r]));

/** The rule's name in the language: the record's nameTh in Thai. */
export function ruleName(id: RuleId, locale: Locale): string {
  const r = records.get(id);
  if (!r) return id;
  return locale === "th" ? r.nameTh : r.nameEn;
}

export function typeName(id: BuildingTypeId, locale: Locale): string {
  return translate(locale, `type.${id}` as MessageKey);
}

const DESIGN_KEY: Record<string, MessageKey> = {
  Tower: "design.tower",
  "Tower with podium": "design.towerPodium",
  "Mid-rise slab": "design.slab",
  "Envelope reference (ignores floor area limits)": "design.reference",
};

/** A design's display name ("Tower with podium") in the language. Unknown names pass through. */
export function designName(name: string, locale: Locale): string {
  const key = DESIGN_KEY[name];
  return key ? translate(locale, key) : name;
}

/** Pulls numbers out of an English sentence with a pattern, then fills a message. */
type Pattern = { re: RegExp; key: MessageKey; vars: (m: RegExpMatchArray, e: Explanation, locale: Locale) => Vars };

const NUM = "([\\d,]+(?:\\.\\d+)?)";
const NAME = "(.+?)";

/** "edge 2" or "edges 1 and 3" in the language. */
function edges(text: string, locale: Locale): string {
  const list = text.replace(/^edges? /, "");
  return list.includes(" and ")
    ? translate(locale, "explain.edges", { list: locale === "th" ? list.replace(/ and /g, " และ ") : list })
    : translate(locale, "explain.edge", { n: list });
}

/** The frontage reason inside "No high-rise here: ...". */
function reason(text: string, locale: Locale): string | null {
  const r = text.trim();
  if (/^no road edge picked yet\.$/i.test(r)) return translate(locale, "explain.reason.noRoad");
  let m = r.match(new RegExp(`^the road is ${NUM} m wide`, "i"));
  if (m) return translate(locale, "explain.reason.narrowRoad", { width: m[1] });
  m = r.match(new RegExp(`^the frontage on a road of [\\d.]+ m or more is ${NUM} m long`, "i"));
  if (m) return translate(locale, "explain.reason.shortFrontage", { length: m[1] });
  return null;
}

const named = (m: RegExpMatchArray, locale: Locale) => designName(m[1], locale);

const PATTERNS: Pattern[] = [
  { re: /^A high-rise is allowed: /, key: "explain.regime.allowed", vars: () => ({}) },
  { re: /^The tallest building is just under 23 m/, key: "explain.height.lowRise", vars: () => ({}) },
  {
    re: new RegExp(`^Height is limited by the ${NUM} m road on (edges? [\\d and]+?): .* The back of the plot is ${NUM} m from the road, .* = ${NUM} m at most\\. The plate drops below 50 sqm at about ${NUM} m\\.`),
    key: "explain.height.road",
    vars: (m, _e, l) => ({ width: m[1], edges: edges(m[2], l), depth: m[3], top: m[4], height: m[5] }),
  },
  { re: new RegExp(`^No road rule limits height here because you switched it off\\. The envelope is drawn up to ${NUM} m`), key: "explain.height.off", vars: (m) => ({ height: m[1] }) },
  { re: new RegExp(`^No road rule limits height here\\. The envelope is drawn up to ${NUM} m`), key: "explain.height.none", vars: (m) => ({ height: m[1] }) },
  {
    re: new RegExp(`^${NAME} stops at ${NUM} sqm because FAR 6 caps floor area at ${NUM} sqm on this ${NUM} sqm plot\\.$`),
    key: "explain.floor.far",
    vars: (m, _e, l) => ({ name: named(m, l), gfa: m[2], cap: m[3], plot: m[4] }),
  },
  { re: new RegExp(`^${NAME} stays under 10,000 sqm\\.`), key: "explain.floor.veryLarge", vars: (m, _e, l) => ({ name: named(m, l) }) },
  {
    re: new RegExp(`^${NAME} stops at ${NUM} m \\((\\d+) floors, ${NUM} sqm\\)\\. Another floor would reach 23 m`),
    key: "explain.floor.lowRise",
    vars: (m, _e, l) => ({ name: named(m, l), height: m[2], floors: m[3], gfa: m[4] }),
  },
  {
    re: new RegExp(`^${NAME} stops at ${NUM} m \\(${NUM} sqm\\): above that`),
    key: "explain.floor.road",
    vars: (m, _e, l) => ({ name: named(m, l), height: m[2], gfa: m[3] }),
  },
  {
    re: new RegExp(`^${NAME} stops at ${NUM} sqm\\. An office in ย\\.8 may have at most ${NUM} sqm, even `),
    key: "explain.floor.officeStation",
    vars: (m, _e, l) => ({ name: named(m, l), gfa: m[2], cap: m[3] }),
  },
  {
    re: new RegExp(`^${NAME} stops at ${NUM} sqm\\. An office on a ${NUM} m road may have at most ${NUM} sqm in ย\\.8`),
    key: "explain.floor.office",
    vars: (m, _e, l) => ({ name: named(m, l), gfa: m[2], width: m[3], cap: m[4] }),
  },
  {
    re: new RegExp(`^The footprint is held to ${NUM} sqm so that at least ${NUM} sqm stays open`),
    key: "explain.footprint.atCap",
    vars: (m, e, l) => ({ footprint: m[1], need: m[2], rule: ruleName(e.ruleId, l) }),
  },
  {
    re: new RegExp(`^The footprint of ${NUM} sqm is set by the setbacks\\. It leaves ${NUM} sqm open, more than the ${NUM} sqm`),
    key: "explain.footprint.setbacks",
    vars: (m, e, l) => ({ footprint: m[1], open: m[2], need: m[3], rule: ruleName(e.ruleId, l) }),
  },
];

/** The explanation's sentence in the language. English text is returned as is. */
export function explanationText(e: Explanation, locale: Locale): string {
  if (locale === "en") return e.text;
  const blocked = e.text.match(/^No high-rise here: (.+?) So buildings stay under 23 m/);
  if (blocked) {
    const r = reason(blocked[1], locale);
    return r ? translate(locale, "explain.regime.blocked", { reason: r }) : e.text;
  }
  for (const p of PATTERNS) {
    const m = e.text.match(p.re);
    if (!m) continue;
    let out = translate(locale, p.key, p.vars(m, e, locale));
    if (p.key === "explain.height.road" && e.text.includes("On this corner plot")) out += ` ${translate(locale, "explain.height.corner")}`;
    return out;
  }
  return e.text;
}

/**
 * The reason only, for a card that already shows the number:
 * "Tower stops at 9,600 sqm because FAR 6 caps..." becomes "FAR 6 caps...", and the same for the Thai sentence.
 * `name` is the design's English name as the engine wrote it.
 */
export function reasonText(e: Explanation, name: string, locale: Locale): string {
  const text = explanationText(e, locale);
  if (locale === "th" && text !== e.text) {
    const lead = designName(name, locale);
    if (!text.startsWith(`${lead} `)) return text;
    const m = text.slice(lead.length + 1).match(/^(?:มีพื้นที่(?:อาคารรวม)? [\d,.]+ ตร\.ม\.|สูง [\d,.]+ เมตร(?: \([^)]*\))?) (?:เพราะ )?(.+)$/);
    return m ? m[1] : text;
  }
  const lead = `${name} stops at `;
  if (!e.text.startsWith(lead)) return e.text;
  let rest = e.text.slice(lead.length).replace(/^[\d,.]+ (sqm|m)( \([^)]*\))?/, "").trim();
  if (rest.startsWith("because ")) rest = rest.slice("because ".length);
  rest = rest.replace(/^[.:,;]\s*/, "");
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : e.text;
}
