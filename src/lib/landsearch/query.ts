/**
 * Reads a land size out of a request like "search for 1000 sqm open land" or "between 1 and 2 rai".
 * A plain size means "about": 0.8 to 1.4 times it. "Exactly" keeps it within 5%. "At least" leaves
 * the top open; "up to" or "under" leaves the bottom open. Thai units: 1 rai = 4 ngan = 400 sq wah = 1,600 sqm.
 */

export interface LandQuery {
  minSqm: number;
  /** Absent when the user said "at least". */
  maxSqm?: number;
  /** The size asked for; results closest to it rank first. */
  targetSqm: number;
}

const ABOUT_LOW = 0.8;
const ABOUT_HIGH = 1.4;
const EXACT = 0.05;

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const UNIT = String.raw`(sq\.?\s*wah|square\s+wah|ตารางวา|ตร\.?\s*ว\.?|wah|sqm|sq\.?\s*m(?:et(?:er|re)s?)?(?![a-z])|square\s+met(?:er|re)s?|m2|m²|ตารางเมตร|ตร\.?\s*ม\.?|rai|ไร่|ngan|งาน)`;
const RANGE = new RegExp(String.raw`(?:between\s+|from\s+)?${NUM}\s*${UNIT}?\s*(?:and|to|-|\u2013|ถึง)\s*${NUM}\s*${UNIT}`, "u");
const QUANTITY = new RegExp(String.raw`${NUM}\s*${UNIT}`, "gu");

const AT_LEAST = /\b(?:at least|minimum|more than|bigger than|larger than|over|or more|or bigger|or larger)\b|ขึ้นไป|อย่างน้อย/u;
const AT_MOST = /\b(?:at most|up to|under|less than|below|maximum|smaller than|or less|or smaller)\b|ไม่เกิน/u;
const EXACTLY = /\b(?:exact|exactly|precisely)\b|พอดี/u;

function sqmPer(unit: string): number {
  const u = unit.replace(/\s+/g, " ");
  if (/wah|ตารางวา|ตร\.? ?ว/.test(u)) return 4;
  if (/rai|ไร่/.test(u)) return 1600;
  if (/ngan|งาน/.test(u)) return 400;
  return 1;
}

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50))
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
}

/** Sizes in the text, with "1 rai 2 ngan 50 sq wah" added up into one. */
function sizes(text: string): number[] {
  const out: { sqm: number; end: number; land: boolean }[] = [];
  for (const m of text.matchAll(QUANTITY)) {
    const per = sqmPer(m[2]);
    const sqm = parseFloat(m[1]) * per;
    const land = per !== 1;
    const prev = out[out.length - 1];
    const between = prev ? text.slice(prev.end, m.index) : "";
    if (prev && prev.land && land && /^[\s,]*(?:and\s*)?$/.test(between)) {
      prev.sqm += sqm;
      prev.end = m.index + m[0].length;
    } else {
      out.push({ sqm, end: m.index + m[0].length, land });
    }
  }
  return out.map((s) => s.sqm);
}

export function parseLandQuery(input: string): LandQuery | null {
  const text = normalise(input);

  const range = RANGE.exec(text);
  if (range && (!range[2] || sqmPer(range[2]) === sqmPer(range[4]))) {
    const per = sqmPer(range[4]);
    const a = parseFloat(range[1]) * per;
    const b = parseFloat(range[3]) * per;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    if (hi > 0) return { minSqm: Math.round(lo), maxSqm: Math.round(hi), targetSqm: Math.round((lo + hi) / 2) };
  }

  const size = sizes(text)[0];
  if (!size || !(size > 0)) return null;
  const t = Math.round(size);
  if (AT_LEAST.test(text)) return { minSqm: t, targetSqm: t };
  if (AT_MOST.test(text)) return { minSqm: 0, maxSqm: t, targetSqm: t };
  const [lo, hi] = EXACTLY.test(text) ? [1 - EXACT, 1 + EXACT] : [ABOUT_LOW, ABOUT_HIGH];
  return { minSqm: Math.round(t * lo), maxSqm: Math.round(t * hi), targetSqm: t };
}
