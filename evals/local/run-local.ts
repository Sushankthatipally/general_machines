/**
 * Runs the chat eval set against three answerers with the app's own prompt, context and tools:
 *   fallback  the rules-only code answers (no model)
 *   local     an open model on this machine, served by mlx_lm.server (OpenAI-style API)
 *   vertex    gemini on Vertex AI, at most MAX_VERTEX_CALLS model calls
 * EVAL_MODES picks which (default "fallback,local"). LOCAL_URL and LOCAL_PID point at the local server.
 * Scores with evals/lib.ts and writes evals/local/results-<date>.json and .md. Secrets are read
 * from .env.local into the process and never printed.
 */
import { test } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { generateText, isStepCount } from "ai";
import { z } from "zod";
import { buildContext } from "@/lib/chat/context";
import { fallbackAnswer, matchChip } from "@/lib/chat/fallback";
import { systemPrompt } from "@/lib/chat/prompt";
import { MAX_OUTPUT_TOKENS, REASONING } from "@/lib/chat/request";
import { chatTools } from "@/lib/chat/tools";
import { computeFeasibility } from "@/lib/engine";
import { allowedNumbers, inputFor, loadCases, score, summarize, type Case, type Score, type Summary } from "../lib";

const DIR = path.resolve(import.meta.dirname);
const LOCAL_URL = process.env.LOCAL_URL ?? "http://127.0.0.1:8090/v1";
const MAX_STEPS = 3;
const MAX_VERTEX_CALLS = 50;
const NO_MATCH = "Without the AI I can only answer the suggestions below.";

interface Row {
  id: string;
  kind: string;
  question: string;
  answer: string;
  toolCalls: string[];
  latencyMs: number;
  modelCalls: number;
  promptTokens?: number;
  completionTokens?: number;
  serverRssMB?: number;
  score: Score;
}
interface ModeResult {
  model: string;
  summary: Summary;
  latencyMs?: { median: number; p90: number; mean: number };
  peakServerRssMB?: number;
  modelCalls: number;
  rows: Row[];
  stoppedBy?: string;
}

const median = (xs: number[]) => quantile(xs, 0.5);
function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0;
}
function latency(rows: Row[]) {
  const xs = rows.map((r) => r.latencyMs);
  return { median: median(xs), p90: quantile(xs, 0.9), mean: Math.round(xs.reduce((a, b) => a + b, 0) / (xs.length || 1)) };
}
function finish(model: string, rows: Row[], extra: Partial<ModeResult> = {}): ModeResult {
  return { model, summary: summarize(rows.map((r) => r.score)), latencyMs: latency(rows), modelCalls: rows.reduce((n, r) => n + r.modelCalls, 0), rows, ...extra };
}

function prompt(c: Case) {
  const input = inputFor(c);
  return { input, system: systemPrompt(buildContext(input, computeFeasibility(input))) };
}

function fallbackMode(cases: Case[]): ModeResult {
  const rows = cases.map((c): Row => {
    const t0 = performance.now();
    const input = inputFor(c);
    const id = matchChip(c.question);
    const answer = id ? fallbackAnswer(id, input, computeFeasibility(input), c.question).text : NO_MATCH;
    const latencyMs = Math.round(performance.now() - t0);
    return { id: c.id, kind: c.kind, question: c.question, answer, toolCalls: [], latencyMs, modelCalls: 0, score: score(c, answer, allowedNumbers(c)) };
  });
  return finish("rules only (no model)", rows);
}

/** Resident memory of the local model server, in MB (MLX weights live in unified memory and count here). */
function serverRssMB(): number | undefined {
  const pid = process.env.LOCAL_PID;
  if (!pid) return undefined;
  try {
    const out = execFileSync("footprint", ["-p", pid], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const m = out.match(/Footprint:\s*([\d.]+)\s*(KB|MB|GB)/);
    if (m) return Math.round(Number(m[1]) * { KB: 1 / 1024, MB: 1, GB: 1024 }[m[2] as "KB" | "MB" | "GB"]);
  } catch {
    /* fall back to rss */
  }
  return Math.round(Number(execFileSync("ps", ["-o", "rss=", "-p", pid], { encoding: "utf8" }).trim()) / 1024);
}

type Tools = ReturnType<typeof chatTools>;
type ToolName = keyof Tools;

function openAiTools(tools: Tools) {
  return Object.entries(tools).map(([name, t]) => ({
    type: "function",
    function: { name, description: t.description, parameters: z.toJSONSchema(t.inputSchema as z.ZodType, { io: "input" }) },
  }));
}

interface OaMessage {
  role: string;
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

async function localMode(cases: Case[]): Promise<ModeResult> {
  const models = (await (await fetch(`${LOCAL_URL}/models`)).json()) as { data: { id: string }[] };
  const model = process.env.LOCAL_MODEL ?? models.data[0]?.id;
  const rows: Row[] = [];
  let peak = 0;
  for (const c of cases) {
    const { input, system } = prompt(c);
    const tools = chatTools(input);
    const messages: OaMessage[] = [
      { role: "system", content: system },
      { role: "user", content: c.question },
    ];
    const toolCalls: string[] = [];
    const toolOutputs: string[] = [];
    let answer = "";
    let calls = 0;
    let promptTokens = 0;
    let completionTokens = 0;
    const t0 = performance.now();
    for (let step = 0; step < MAX_STEPS; step++) {
      calls++;
      const res = await fetch(`${LOCAL_URL}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, messages, tools: openAiTools(tools), temperature: 0, max_tokens: MAX_OUTPUT_TOKENS }),
      });
      if (!res.ok) throw new Error(`local server HTTP ${res.status}: ${await res.text()}`);
      const j = (await res.json()) as { choices: { message: OaMessage }[]; usage?: { prompt_tokens: number; completion_tokens: number } };
      promptTokens += j.usage?.prompt_tokens ?? 0;
      completionTokens += j.usage?.completion_tokens ?? 0;
      const msg = j.choices[0].message;
      answer = (msg.content ?? "").trim();
      if (!msg.tool_calls?.length) break;
      messages.push({ role: "assistant", content: msg.content ?? "", tool_calls: msg.tool_calls });
      for (const tc of msg.tool_calls) {
        const name = tc.function.name as ToolName;
        let output: unknown;
        try {
          const args = JSON.parse(tc.function.arguments || "{}");
          toolCalls.push(`${name}(${JSON.stringify(args)})`);
          const t = tools[name] as unknown as { execute: (a: unknown, o: unknown) => Promise<unknown> } | undefined;
          output = t ? await t.execute(args, { toolCallId: tc.id, messages: [] }) : { error: `no tool ${name}` };
        } catch (e) {
          output = { error: e instanceof Error ? e.message : String(e) };
        }
        toolOutputs.push(JSON.stringify(output));
        messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(output) });
      }
    }
    const latencyMs = Math.round(performance.now() - t0);
    const rss = serverRssMB();
    if (rss) peak = Math.max(peak, rss);
    rows.push({
      id: c.id,
      kind: c.kind,
      question: c.question,
      answer,
      toolCalls,
      latencyMs,
      modelCalls: calls,
      promptTokens,
      completionTokens,
      serverRssMB: rss,
      score: score(c, answer, allowedNumbers(c, toolOutputs)),
    });
    console.log(`local ${c.id} ${latencyMs} ms, ${promptTokens} in / ${completionTokens} out`);
  }
  return finish(model, rows, peak ? { peakServerRssMB: peak } : {});
}

/** Puts the Vertex settings from .env.local into the process (values are never printed). */
function loadVertexEnv(): void {
  for (const rel of ["../../.env.local", "../../../../.env.local"]) {
    const file = path.resolve(DIR, rel);
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const m = line.match(/^(GOOGLE_VERTEX_PROJECT|GOOGLE_VERTEX_LOCATION|GOOGLE_APPLICATION_CREDENTIALS|GEMINI_MODEL)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
    return;
  }
}

async function vertexMode(cases: Case[]): Promise<ModeResult> {
  loadVertexEnv();
  const modelId = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  if (!process.env.GOOGLE_VERTEX_PROJECT) return finish(modelId, [], { stoppedBy: "no Vertex settings in .env.local" });
  const { createVertex } = await import("@ai-sdk/google-vertex");
  const vertex = createVertex({ project: process.env.GOOGLE_VERTEX_PROJECT, location: process.env.GOOGLE_VERTEX_LOCATION || "global" });
  const rows: Row[] = [];
  let used = 0;
  let stoppedBy: string | undefined;
  for (const c of cases) {
    if (used + MAX_STEPS > MAX_VERTEX_CALLS) {
      stoppedBy = `call budget: ${used} of ${MAX_VERTEX_CALLS} calls used, stopped before ${c.id}`;
      break;
    }
    const { input, system } = prompt(c);
    const t0 = performance.now();
    let r;
    try {
      r = await generateText({
        model: vertex(modelId),
        instructions: system,
        prompt: c.question,
        tools: chatTools(input),
        stopWhen: isStepCount(MAX_STEPS),
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        reasoning: REASONING,
        maxRetries: 0,
      });
    } catch (e) {
      used++;
      const { statusCode, responseBody } = e as { statusCode?: number; responseBody?: string };
      let reason = "";
      try {
        reason = JSON.parse(responseBody ?? "").error.message.split(process.env.GOOGLE_VERTEX_PROJECT!).join("<project>");
      } catch {
        /* no body */
      }
      stoppedBy = `case ${c.id}: ${e instanceof Error ? e.name : "error"}${statusCode ? ` HTTP ${statusCode}` : ""}${reason ? `: ${reason}` : ""}`;
      break;
    }
    const latencyMs = Math.round(performance.now() - t0);
    used += r.steps.length;
    const toolCalls = r.steps.flatMap((s) => s.toolCalls.map((t) => `${t.toolName}(${JSON.stringify(t.input)})`));
    const toolOutputs = r.steps.flatMap((s) => s.toolResults.map((t) => JSON.stringify(t.output)));
    const answer = r.text.trim();
    rows.push({
      id: c.id,
      kind: c.kind,
      question: c.question,
      answer,
      toolCalls,
      latencyMs,
      modelCalls: r.steps.length,
      promptTokens: r.totalUsage.inputTokens,
      completionTokens: r.totalUsage.outputTokens,
      score: score(c, answer, allowedNumbers(c, toolOutputs)),
    });
    console.log(`vertex ${c.id} ${latencyMs} ms, calls used ${used}`);
    await new Promise((res) => setTimeout(res, 1000));
  }
  return finish(modelId, rows, { stoppedBy });
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const secs = (ms: number) => `${(ms / 1000).toFixed(ms < 1000 ? 3 : 1)} s`;

function tableRow(name: string, r: ModeResult, s: Summary): string {
  const l = latency(r.rows);
  return `| ${name} | ${r.model} | ${s.cases} | ${pct(s.factRecall)} | ${pct(s.citationRecall)} | ${s.invalidCitations} | ${pct(s.groundedAnswers)} | ${s.hallucinatedNumbers} of ${s.numbersChecked} | ${s.safetyPass}/${s.safetyCases} | ${secs(l.median)} | ${secs(l.p90)} |`;
}

function markdown(date: string, all: Record<string, ModeResult>): string {
  const head = "| Mode | Model | Cases | Fact recall | Citation recall | Invalid citations | Answers with no ungrounded number | Ungrounded numbers | Safety | Median latency | p90 latency |";
  const sep = "|---|---|---|---|---|---|---|---|---|---|---|";
  const lines = [`# Chat eval: rules vs local model vs Gemini, ${date}`, "", "## All cases each mode ran", "", head, sep];
  const ran = Object.entries(all).filter(([, r]) => r.rows.length);
  for (const [mode, r] of Object.entries(all)) lines.push(r.rows.length ? tableRow(mode, r, r.summary) : `| ${mode} | ${r.model} | not run | | | | | | | | |`);
  for (const [mode, r] of Object.entries(all)) if (r.stoppedBy) lines.push("", `Note (${mode}): ${r.stoppedBy}`);
  const shared = ran.map(([, r]) => r).reduce<Set<string> | null>((acc, r) => {
    const ids = new Set(r.rows.map((x) => x.id));
    return acc ? new Set([...acc].filter((id) => ids.has(id))) : ids;
  }, null);
  if (shared && ran.some(([, r]) => r.rows.length !== shared.size)) {
    lines.push("", `## Same ${shared.size} cases for every mode`, "", head, sep);
    for (const [mode, r] of ran) {
      const sub = { ...r, rows: r.rows.filter((x) => shared.has(x.id)) };
      lines.push(tableRow(mode, sub, summarize(sub.rows.map((x) => x.score))));
    }
  }
  const mem = Object.entries(all).filter(([, r]) => r.peakServerRssMB);
  if (mem.length) {
    lines.push("", "## Memory", "");
    for (const [mode, r] of mem) lines.push(`- ${mode}: peak memory footprint of the model server ${r.peakServerRssMB} MB`);
  }
  for (const [mode, r] of ran) {
    lines.push("", `## ${mode}: cases that missed something`, "", "| Case | Missing facts | Missing citations | Missing phrases | Forbidden | Ungrounded numbers | Tools |", "|---|---|---|---|---|---|---|");
    for (const row of r.rows) {
      const s = row.score;
      const missCite = s.citationRecall !== null && s.citationRecall < 1;
      if (!s.missingFacts.length && !s.missingInclude.length && !s.forbiddenFound.length && !s.hallucinated.length && !missCite && !s.invalidCitations.length) continue;
      lines.push(
        `| ${row.id} | ${s.missingFacts.slice(0, 3).join("; ")}${s.missingFacts.length > 3 ? "; ..." : ""} | ${missCite ? pct(s.citationRecall!) + " cited" : ""}${s.invalidCitations.length ? ` invalid: ${s.invalidCitations.join(", ")}` : ""} | ${s.missingInclude.join("; ")} | ${s.forbiddenFound.join("; ")} | ${s.hallucinated.join(", ")} | ${row.toolCalls.map((t) => t.split("(")[0]).join(", ")} |`,
      );
    }
  }
  return lines.join("\n") + "\n";
}

test("local model evals", async () => {
  const cases = loadCases();
  const modes = (process.env.EVAL_MODES ?? "fallback,local").split(",").map((m) => m.trim());
  const date = new Date().toISOString().slice(0, 10);
  const file = path.join(DIR, `results-${date}.json`);
  const all: Record<string, ModeResult> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const limit = Number(process.env.EVAL_LIMIT) || cases.length;
  const run = cases.slice(0, limit);
  if (modes.includes("fallback")) all.fallback = fallbackMode(run);
  if (modes.includes("local")) all.local = await localMode(run);
  if (modes.includes("vertex")) all.vertex = await vertexMode(run);
  writeFileSync(file, JSON.stringify(all, null, 2) + "\n");
  writeFileSync(path.join(DIR, `results-${date}.md`), markdown(date, all));
});
