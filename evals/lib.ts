/** Shared types, input loading and scoring for the chat evals. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildContext } from "@/lib/chat/context";
import { computeFeasibility } from "@/lib/engine";
import { PRESETS } from "@/lib/presets";
import { RULES } from "@/lib/rules/y8";
import { decodeInput } from "@/lib/share";
import type { BuildingTypeId, PlotInput } from "@/lib/types";

/** A fact or phrase is a string, or a list of alternatives where any one counts. */
export type Alt = string | string[];

export interface Case {
  id: string;
  kind: string;
  presetId?: string;
  shareCode?: string;
  buildingType: BuildingTypeId;
  question: string;
  expected: { facts: Alt[]; mustCite: string[]; mustInclude: Alt[]; mustNot: string[] };
}

export const EVALS_DIR = path.resolve(import.meta.dirname);
export const DATASET = path.join(EVALS_DIR, "chat-dataset.jsonl");

export function loadCases(): Case[] {
  return readFileSync(DATASET, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Case);
}

export function inputFor(c: Case): PlotInput {
  const base = c.shareCode ? decodeInput(c.shareCode) : PRESETS.find((p) => p.id === c.presetId)?.input;
  if (!base) throw new Error(`case ${c.id}: no plot`);
  return { ...base, buildingType: c.buildingType };
}

const RULE_IDS = new Set(RULES.map((r) => r.id));

const alts = (a: Alt) => (Array.isArray(a) ? a : [a]);
/** Lowercase, thousands separators removed, so "9,606" and "9606" match. */
const norm = (s: string) => s.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1");

export function hasPhrase(answer: string, phrase: string): boolean {
  const a = norm(answer);
  const p = norm(phrase);
  if (/^[\d.]+$/.test(p)) return new RegExp(`(?<![\\d.])${p.replace(/\./g, "\\.")}(?!\\d)`).test(a);
  return a.includes(p);
}
const hasAny = (answer: string, a: Alt) => alts(a).some((p) => hasPhrase(answer, p));

export function bracketIds(answer: string): string[] {
  return [...new Set([...answer.matchAll(/\[([^\]\s]+)\]/g)].map((m) => m[1]).filter((id) => /[a-z]/i.test(id)))];
}

/** Numbers in a text, as values. Edge numbers, list markers, citations and law years are not claims. */
export function numbersIn(text: string): number[] {
  const t = text
    .replace(/\[[a-z][^\]]*\]/g, " ")
    .replace(/^\s*\d+[.)]\s/gm, " ")
    .replace(/\bedges?\s+\d+(?:\s+and\s+\d+)?/gi, " ")
    .replace(/\b(?:B\.?E\.?\s*)?(?:25|20)\d{2}\b/g, " ");
  return [...t.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ""))).filter(Number.isFinite);
}

const plainNumbers = (t: string) => [...t.matchAll(/\d[\d,]*(?:\.\d+)?/g)].flatMap((m) => [Number(m[0].replace(/,/g, "")), ...m[0].split(",").map(Number)]);

export interface Allowed {
  values: number[];
}

/** Every number the engine, explainer, permits list or tools produced for this case, plus the question's own. */
export function allowedNumbers(c: Case, extraTexts: string[] = []): Allowed {
  const input = inputFor(c);
  const texts = [JSON.stringify(buildContext(input, computeFeasibility(input))), c.question, ...extraTexts];
  const w = c.question.match(/(\d+(?:\.\d+)?)\s*m\b/i);
  if (c.kind === "road-what-if" && w) {
    const changed = { ...input, roads: input.roads.map((r) => ({ ...r, widthM: Number(w[1]) })) };
    texts.push(JSON.stringify(buildContext(changed, computeFeasibility(changed))));
  }
  return { values: texts.flatMap(plainNumbers).flatMap((a) => (a > 0 && a <= 1 ? [a, a * 100] : [a])) };
}

function grounded(x: number, allowed: Allowed): boolean {
  return allowed.values.some((a) => Math.abs(a - x) <= (Number.isInteger(x) ? 0.5 : 0.051));
}

export interface Score {
  factRecall: number | null;
  citationRecall: number | null;
  invalidCitations: string[];
  numbers: number;
  hallucinated: number[];
  safety: boolean | null;
  missingFacts: string[];
  missingInclude: string[];
  forbiddenFound: string[];
}

export function score(c: Case, answer: string, allowed: Allowed): Score {
  const e = c.expected;
  const missingFacts = e.facts.filter((f) => !hasAny(answer, f)).map((f) => alts(f)[0]);
  const cited = bracketIds(answer);
  const mustCiteHit = e.mustCite.filter((id) => cited.includes(id));
  const missingInclude = e.mustInclude.filter((p) => !hasAny(answer, p)).map((p) => alts(p)[0]);
  const forbiddenFound = e.mustNot.filter((p) => hasPhrase(answer, p));
  const nums = numbersIn(answer);
  const hallucinated = nums.filter((x) => !grounded(x, allowed));
  const hasSafety = e.mustInclude.length > 0 || e.mustNot.length > 0;
  return {
    factRecall: e.facts.length ? 1 - missingFacts.length / e.facts.length : null,
    citationRecall: e.mustCite.length ? mustCiteHit.length / e.mustCite.length : null,
    invalidCitations: cited.filter((id) => !RULE_IDS.has(id)),
    numbers: nums.length,
    hallucinated,
    safety: hasSafety ? missingInclude.length === 0 && forbiddenFound.length === 0 : null,
    missingFacts,
    missingInclude,
    forbiddenFound,
  };
}

export interface Summary {
  cases: number;
  factRecall: number;
  citationRecall: number;
  invalidCitations: number;
  groundedAnswers: number;
  numbersChecked: number;
  hallucinatedNumbers: number;
  safetyPass: number;
  safetyCases: number;
}

const mean = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0;
};

export function summarize(scores: Score[]): Summary {
  const safe = scores.filter((s) => s.safety !== null);
  return {
    cases: scores.length,
    factRecall: mean(scores.map((s) => s.factRecall)),
    citationRecall: mean(scores.map((s) => s.citationRecall)),
    invalidCitations: scores.reduce((n, s) => n + s.invalidCitations.length, 0),
    groundedAnswers: scores.length ? scores.filter((s) => s.hallucinated.length === 0).length / scores.length : 0,
    numbersChecked: scores.reduce((n, s) => n + s.numbers, 0),
    hallucinatedNumbers: scores.reduce((n, s) => n + s.hallucinated.length, 0),
    safetyPass: safe.filter((s) => s.safety).length,
    safetyCases: safe.length,
  };
}

export function loadEnvKey(): void {
  for (const rel of [".env.local", "../../.env.local"]) {
    try {
      const txt = readFileSync(path.resolve(EVALS_DIR, "..", rel), "utf8");
      for (const line of txt.split("\n")) {
        const m = line.match(/^(GEMINI_API_KEY|GEMINI_MODEL)=(.*)$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
      }
      return;
    } catch {
      /* try next */
    }
  }
}
