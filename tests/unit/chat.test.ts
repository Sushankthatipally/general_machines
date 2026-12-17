import { APICallError, streamText, toUIMessageStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { buildContext } from "@/lib/chat/context";
import { citedRuleIds, fallbackAnswer, matchChip, suggestionChips } from "@/lib/chat/fallback";
import { createRateLimiter } from "@/lib/chat/rate-limit";
import { DEFAULT_CHAT_MODEL as DEFAULT_MODEL } from "@/lib/ai/model";
import { MAX_OUTPUT_TOKENS, REASONING, abortAsError, chatRequestSchema, streamErrorCode } from "@/lib/chat/request";
import { changeToPartial, whatIf } from "@/lib/chat/what-if";
import { computeFeasibility } from "@/lib/engine";
import { systemPrompt } from "@/lib/chat/prompt";
import { explainLimits } from "@/lib/explain";
import { PERMITS_NOTE, permitsFor } from "@/lib/permits";
import type { EngineResult, PlotInput } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

type Ok = Extract<EngineResult, { ok: true }>;

function run(i: PlotInput): Ok {
  const r = computeFeasibility(i);
  if (!r.ok) throw new Error(r.error.message);
  return r;
}

const narrow = input(SQ40, [road(0, 8)]);
const wide = input(SQ40, [road(0, 12)]);

describe("what_if", () => {
  it("reports the changes when the road widens from 8 m to 12 m", () => {
    const w = whatIf(narrow, { roadWidthM: 12 });
    expect(w.ok).toBe(true);
    if (!w.ok) return;
    expect(w.changes).toEqual(["Road width: 8 m to 12 m"]);
    const height = w.rows.find((r) => r.label === "Max height");
    expect(height).toEqual({ label: "Max height", before: "23.0 m", after: "88.0 m" });
    expect(w.rows.find((r) => r.label === "High-rise allowed")).toEqual({ label: "High-rise allowed", before: "no", after: "yes" });
    // The tower's name depends on whether it needs a podium, so match either.
    const tower = w.rows.find((r) => /^Tower( with podium)?: units$/.test(r.label));
    expect(tower).toBeDefined();
    expect(Number(tower!.after)).toBeGreaterThan(Number(tower!.before));
    // Unchanged values are left out to keep the diff small.
    expect(w.rows.find((r) => r.label === "Max floor area")).toBeUndefined();
  });

  it("does not change the input it was given", () => {
    const copy = structuredClone(narrow);
    whatIf(narrow, { roadWidthM: 12 });
    expect(narrow).toEqual(copy);
  });

  it("clamps road width and ignores unknown or fixed rules", () => {
    const w = whatIf(narrow, { roadWidthM: 500, disabledRules: ["far", "nope", "road-height"] });
    expect(w.ok).toBe(true);
    if (!w.ok) return;
    expect(w.changes).toContain("Road width: 8 m to 60 m");
    expect(w.changes).toContain("Rules switched off: Height limit from road width");
    expect(w.notes.join(" ")).toMatch(/far|nope/);
  });

  it("says so when there is no road to widen", () => {
    const w = whatIf(input(SQ40, []), { roadWidthM: 12 });
    expect(w.ok).toBe(false);
    if (w.ok) return;
    expect(w.message).toMatch(/road/i);
  });

  it("turns a change into store inputs", () => {
    expect(changeToPartial(narrow, { roadWidthM: 12 })).toEqual({
      roads: [{ edgeIndex: 0, widthM: 12, widthSource: "manual" }],
    });
    expect(changeToPartial(narrow, { buildingType: "office", disabledRules: ["road-height", "far"] })).toEqual({
      buildingType: "office",
      disabledRules: ["road-height"],
    });
  });
});

describe("fallback answers", () => {
  it("explains a height cap from a narrow road with the clause behind it", () => {
    const a = fallbackAnswer("why-height", narrow, run(narrow));
    expect(a.text).toMatch(/23 m/);
    expect(a.text).toMatch(/8(\.0)? m/);
    expect(citedRuleIds(a.text)).toEqual(expect.arrayContaining(["high-rise-definition", "high-rise-frontage"]));
  });

  it("explains height on a wide road through the road slope, from the explainer", () => {
    const r = run(wide);
    const a = fallbackAnswer("why-height", wide, r);
    const height = explainLimits(r, wide).find((e) => e.topic === "height");
    expect(a.text).toContain(height!.text);
    expect(citedRuleIds(a.text)).toEqual(expect.arrayContaining(["high-rise-frontage", "road-height"]));
    expect(a.proposal).toBeUndefined();
  });

  it("asks for a road when none is picked", () => {
    const i = input(SQ40, []);
    const a = fallbackAnswer("why-height", i, run(i));
    expect(a.text).toMatch(/pick the road/i);
  });

  it("explains the floor area limit with FAR and plot area", () => {
    const r = run(wide);
    const a = fallbackAnswer("floor-area", wide, r);
    expect(a.text).toMatch(/9,600 sqm/);
    for (const e of explainLimits(r, wide).filter((x) => x.topic === "floor-area" && !x.designId?.startsWith("envelope"))) {
      expect(a.text).toContain(e.text);
    }
    expect(a.text).toMatch(/1,600 sqm/);
    expect(citedRuleIds(a.text)).toContain("far");
  });

  it("answers the road what-if from a rerun of the engine", () => {
    const chips = suggestionChips(narrow);
    const chip = chips.find((c) => c.id === "road-what-if");
    expect(chip?.label).toBe("What if the road were 12 m?");
    const a = fallbackAnswer("road-what-if", narrow, run(narrow));
    expect(a.text).toMatch(/88/);
    expect(a.proposal).toEqual({ roadWidthM: 12 });
  });

  it("picks a wider road for the what-if when the road is already 12 m", () => {
    expect(suggestionChips(wide).find((c) => c.id === "road-what-if")?.label).toBe("What if the road were 18 m?");
  });

  it("compares designs by units", () => {
    const a = fallbackAnswer("more-units", wide, run(wide));
    expect(a.text).toMatch(/Tower( with podium)?: 189 units/);
    expect(a.text).toMatch(/87 units/);
  });

  it("matches free text to a chip", () => {
    expect(matchChip("Why can't I build higher?")).toBe("why-height");
    expect(matchChip("what limits the floor area")).toBe("floor-area");
    expect(matchChip("which design has more units")).toBe("more-units");
    expect(matchChip("what if the road were wider")).toBe("road-what-if");
    expect(matchChip("tell me a joke")).toBeNull();
  });

  it("lists the permits for the plot from the permits engine, with the note", () => {
    const r = run(wide);
    expect(suggestionChips(wide).find((c) => c.id === "permits")?.label).toBe("What permits do I need?");
    const a = fallbackAnswer("permits", wide, r);
    const steps = permitsFor(r, wide);
    for (const s of steps.filter((x) => x.applies !== "no")) expect(a.text).toContain(s.title);
    for (const s of steps.filter((x) => x.applies === "no")) expect(a.text).toContain(s.title);
    const eia = steps.find((s) => s.id === "eia")!;
    expect(eia.applies).toBe("yes");
    expect(a.text).toContain(eia.reason);
    expect(a.text).toContain(PERMITS_NOTE);
    expect(a.text).toContain(r.designs[0].name);
    const numbers = [...a.text.matchAll(/^(\d+)\. /gm)].map((x) => Number(x[1]));
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
  });

  it("matches permit questions to the permits chip", () => {
    expect(matchChip("What permits do I need?")).toBe("permits");
    expect(matchChip("do I need an EIA for this?")).toBe("permits");
    expect(matchChip("which approvals does a taller building need")).toBe("permits");
  });

  it("only cites rule ids that exist", () => {
    expect(citedRuleIds("See [far] and [made-up] and [road-height].")).toEqual(["far", "road-height"]);
  });
});

describe("context for the model", () => {
  it("carries numbers and rule sources but no polygons", () => {
    const c = buildContext(wide, run(wide));
    const json = JSON.stringify(c);
    expect(json).not.toMatch(/polygons|slices|"ring"/);
    expect(json).toMatch(/clause/);
    expect(json).toMatch(/whyThisLimit/);
    expect(json.length).toBeLessThan(25_000);
  });

  it("carries a compact permits list and the note", () => {
    const r = run(wide);
    const c = buildContext(wide, r);
    if (!("permits" in c) || !c.permits) throw new Error("no permits in context");
    expect(c.permits.note).toBe(PERMITS_NOTE);
    expect(c.permits.design).toBe(r.designs[0].name);
    expect(c.permits.steps).toEqual(
      permitsFor(r, wide).map((s) => ({ title: s.title, applies: s.applies, reason: s.reason, agency: s.agency })),
    );
  });

  it("uses the design the user has selected for permits", () => {
    const r = run(wide);
    const other = r.designs[1];
    const c = buildContext(wide, r, other.id);
    if (!("permits" in c) || !c.permits) throw new Error("no permits in context");
    expect(c.selectedDesign).toBe(other.name);
    expect(c.permits.design).toBe(other.name);
    expect(c.permits.steps.map((s) => s.reason)).toEqual(permitsFor(r, wide, other.id).map((s) => s.reason));
    expect(fallbackAnswer("permits", wide, r, undefined, other.id).text).toContain(other.name);
  });

  it("accepts the selected design id in a chat request", () => {
    const body = { messages: [{ id: "u", role: "user", parts: [{ type: "text", text: "hi" }] }], input: wide, designId: "slab" };
    expect(chatRequestSchema.parse(body).designId).toBe("slab");
  });

  it("tells the model to answer permit questions from the list and include the note", () => {
    const p = systemPrompt(buildContext(wide, run(wide)));
    expect(p).toMatch(/permit questions/i);
    expect(p).toMatch(/permits\.note/);
    // Live answers listed a step whose applies was "no" as needed.
    expect(p).toMatch(/applies is "no"/);
    // Live answers dropped half the steps to stay under the length limit.
    expect(p).toMatch(/list every one/);
  });

  it("tells the model to cite the ruleId of a whyThisLimit entry, not the entry", () => {
    // Live answers cited [whyThisLimit], which is not a rule.
    expect(systemPrompt({})).toMatch(/cite its ruleId/);
  });
});

describe("model settings", () => {
  // Gemini counts thinking inside the output budget: at "low" and 500 tokens a two-part
  // question spent 481 tokens thinking and the answer stopped mid-sentence.
  it("leaves room for the answer after thinking", () => {
    expect(REASONING).toBe("minimal");
    expect(MAX_OUTPUT_TOKENS).toBeGreaterThanOrEqual(1000);
    expect(DEFAULT_MODEL).toBe("gemini-3.5-flash-lite");
  });
});

describe("model failures", () => {
  it("maps a provider 429 to quota and anything else to ai-unavailable", () => {
    const err = (statusCode: number) =>
      new APICallError({ message: "x", url: "https://example.invalid", requestBodyValues: {}, statusCode });
    expect(streamErrorCode(err(429))).toBe("quota");
    expect(streamErrorCode(err(500))).toBe("ai-unavailable");
    expect(streamErrorCode(new Error("boom"))).toBe("ai-unavailable");
  });

  it("ends a stalled answer at the timeout with an error the client falls back on", async () => {
    const stalled = new MockLanguageModelV4({
      doStream: async ({ abortSignal }) => ({
        stream: new ReadableStream({
          start(c) {
            c.enqueue({ type: "text-start", id: "t" });
            c.enqueue({ type: "text-delta", id: "t", delta: "Height is limited by " });
            abortSignal?.addEventListener("abort", () => c.error(abortSignal.reason));
          },
        }),
      }),
    });
    const result = streamText({ model: stalled, prompt: "q", timeout: { totalMs: 50 } });
    const chunks: { type: string; errorText?: string }[] = [];
    // The SDK ends a timed-out stream with an "abort" chunk, which the client does not treat as an error.
    const reader = abortAsError(toUIMessageStream({ stream: result.stream, onError: streamErrorCode })).getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) chunks.push(r.value);
    expect(chunks.at(-1)).toEqual({ type: "error", errorText: "ai-unavailable" });
  });
});

describe("rate limit", () => {
  it("allows the limit then refuses until the window passes", () => {
    const rl = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(rl.check("a", 0).ok).toBe(true);
    expect(rl.check("a", 10).ok).toBe(true);
    const third = rl.check("a", 20);
    expect(third.ok).toBe(false);
    expect(third.retryAfterS).toBe(1);
    expect(rl.check("b", 20).ok).toBe(true);
    expect(rl.check("a", 1001).ok).toBe(true);
  });
});
