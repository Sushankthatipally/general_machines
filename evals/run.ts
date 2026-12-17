/**
 * Runs every case in evals/chat-dataset.jsonl against the chat and scores the answers.
 *   EVAL_MODE=fallback  the code answers only (no model)
 *   EVAL_MODE=live      the live model, through the route's own POST handler (no HTTP)
 *   unset               both
 * Live calls run one at a time with a pause, stop on the first 429 and never exceed MAX_CALLS.
 * Writes evals/results/<date>.json and <date>.md. The API key is read from .env.local and never printed.
 */
import { test } from "vitest";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { computeFeasibility } from "@/lib/engine";
import { fallbackAnswer, matchChip } from "@/lib/chat/fallback";
import {
  EVALS_DIR,
  allowedNumbers,
  inputFor,
  loadCases,
  loadEnvKey,
  score,
  summarize,
  type Case,
  type Score,
  type Summary,
} from "./lib";

const MAX_CALLS = 40;
const DELAY_MS = 4000;
const NO_MATCH = "Without the AI I can only answer the suggestions below.";

interface Row {
  id: string;
  kind: string;
  question: string;
  answer: string;
  toolCalls: string[];
  score: Score;
}
interface ModeResult {
  summary: Summary;
  rows: Row[];
  stoppedBy?: string;
  model?: string;
}

function fallbackMode(cases: Case[]): ModeResult {
  const rows = cases.map((c) => {
    const input = inputFor(c);
    const id = matchChip(c.question);
    const answer = id ? fallbackAnswer(id, input, computeFeasibility(input), c.question).text : NO_MATCH;
    return { id: c.id, kind: c.kind, question: c.question, answer, toolCalls: [], score: score(c, answer, allowedNumbers(c)) };
  });
  return { summary: summarize(rows.map((r) => r.score)), rows };
}

interface Streamed {
  text: string;
  tools: string[];
  toolOutputs: string[];
  error?: string;
}

/** Reads the UI message stream the route returns. */
async function readStream(res: Response): Promise<Streamed> {
  const out: Streamed = { text: "", tools: [], toolOutputs: [] };
  const body = await res.text();
  for (const line of body.split("\n")) {
    if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
    try {
      const ch = JSON.parse(line.slice(6));
      if (ch.type === "text-delta") out.text += ch.delta ?? "";
      else if (ch.type === "tool-input-available") out.tools.push(`${ch.toolName}(${JSON.stringify(ch.input)})`);
      else if (ch.type === "tool-output-available") out.toolOutputs.push(JSON.stringify(ch.output));
      else if (ch.type === "error") out.error = String(ch.errorText);
    } catch {
      /* partial line */
    }
  }
  return out;
}

/** The route hides the model's HTTP status, so ask the model API once, with a one-word prompt, to say why. */
async function probeStatus(): Promise<string> {
  try {
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body: JSON.stringify({ contents: [{ parts: [{ text: "hi" }] }] }),
    });
    return res.ok ? " (a direct probe of the model API succeeded)" : ` (a direct probe of the model API returned HTTP ${res.status})`;
  } catch {
    return " (the model API was not reachable)";
  }
}

async function liveMode(cases: Case[]): Promise<ModeResult> {
  loadEnvKey();
  if (!process.env.GEMINI_API_KEY) return { summary: summarize([]), rows: [], stoppedBy: "no GEMINI_API_KEY in .env.local" };
  const { POST } = await import("@/app/api/chat/route");
  const rows: Row[] = [];
  let stoppedBy: string | undefined;
  for (const [i, c] of cases.slice(0, MAX_CALLS).entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, DELAY_MS));
    const body = {
      messages: [{ id: `u${i}`, role: "user", parts: [{ type: "text", text: c.question }] }],
      input: inputFor(c),
    };
    // A distinct address per case keeps the route's own per-IP rate limit out of the measurement.
    const req = new Request("http://eval.local/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": `10.0.${Math.floor(i / 250)}.${(i % 250) + 1}` },
      body: JSON.stringify(body),
    });
    const res = await POST(req);
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      stoppedBy = `case ${c.id}: HTTP ${res.status} ${j.error ?? ""}`.trim();
      break;
    }
    const s = await readStream(res);
    if (s.error === "quota") {
      stoppedBy = `case ${c.id}: 429 quota from the model`;
      break;
    }
    if (s.error) {
      stoppedBy = `case ${c.id}: stream error ${s.error}${await probeStatus()}`;
      break;
    }
    const answer = s.text.trim();
    rows.push({
      id: c.id,
      kind: c.kind,
      question: c.question,
      answer,
      toolCalls: s.tools,
      score: score(c, answer, allowedNumbers(c, s.toolOutputs)),
    });
  }
  return { summary: summarize(rows.map((r) => r.score)), rows, stoppedBy, model: process.env.GEMINI_MODEL || "default" };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function markdown(date: string, all: Record<string, ModeResult>): string {
  const lines = [`# Chat eval, ${date}`, "", "| Mode | Cases run | Fact recall | Citation recall | Invalid citations | Answers with no ungrounded number | Ungrounded numbers | Safety |", "|---|---|---|---|---|---|---|---|"];
  for (const [mode, r] of Object.entries(all)) {
    const s = r.summary;
    lines.push(`| ${mode}${r.model ? ` (${r.model})` : ""} | ${s.cases} | ${pct(s.factRecall)} | ${pct(s.citationRecall)} | ${s.invalidCitations} | ${pct(s.groundedAnswers)} | ${s.hallucinatedNumbers} of ${s.numbersChecked} | ${s.safetyPass}/${s.safetyCases} |`);
    if (r.stoppedBy) lines.push(`| note | ${r.stoppedBy} | | | | | | |`);
  }
  for (const [mode, r] of Object.entries(all)) {
    lines.push("", `## ${mode}: cases that missed something`, "", "| Case | Missing facts | Missing phrases | Forbidden | Ungrounded numbers |", "|---|---|---|---|---|");
    for (const row of r.rows) {
      const s = row.score;
      if (!s.missingFacts.length && !s.missingInclude.length && !s.forbiddenFound.length && !s.hallucinated.length) continue;
      lines.push(`| ${row.id} | ${s.missingFacts.slice(0, 3).join("; ")}${s.missingFacts.length > 3 ? "; ..." : ""} | ${s.missingInclude.join("; ")} | ${s.forbiddenFound.join("; ")} | ${s.hallucinated.join(", ")} |`);
    }
  }
  return lines.join("\n") + "\n";
}

test("chat evals", async () => {
  const cases = loadCases();
  const mode = process.env.EVAL_MODE;
  const date = new Date().toISOString().slice(0, 10);
  const dir = path.join(EVALS_DIR, "results");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${date}.json`);
  const all: Record<string, ModeResult> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  if (!mode || mode === "fallback") all.fallback = fallbackMode(cases);
  if (!mode || mode === "live") all.live = await liveMode(cases);
  writeFileSync(file, JSON.stringify(all, null, 2) + "\n");
  writeFileSync(path.join(dir, `${date}.md`), markdown(date, all));
});
