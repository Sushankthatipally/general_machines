import { describe, expect, it } from "vitest";
import { matchChip, suggestionChips } from "@/lib/chat/fallback";
import { createPlotSchema, parsePlotSize, plotAnswer, toPlotProposal } from "@/lib/chat/plot-request";
import { chatRequestSchema } from "@/lib/chat/request";
import { chatTools } from "@/lib/chat/tools";

describe("plot size parser", () => {
  it.each([
    ["Make a 1 rai plot here", { rai: 1 }],
    ["what can I build on 2.5 rai?", { rai: 2.5 }],
    ["ขอที่ดิน 1 ไร่", { rai: 1 }],
    ["draw a 40 x 30 m plot at my pin facing the road", { widthM: 40, depthM: 30 }],
    ["40x30", { widthM: 40, depthM: 30 }],
    ["a plot 25 m by 60 m", { widthM: 25, depthM: 60 }],
    ["a 1,600 sqm plot", { areaSqm: 1600 }],
    ["2500 m2 please", { areaSqm: 2500 }],
    ["3,000 square metres", { areaSqm: 3000 }],
  ])("reads %s", (text, want) => {
    expect(parsePlotSize(text)).toEqual(want);
  });

  it("finds no size in a question without one", () => {
    expect(parsePlotSize("make a plot here")).toBeNull();
    expect(parsePlotSize("why can't I build higher?")).toBeNull();
  });
});

describe("create_plot", () => {
  it("only places a plot at the pin or the map centre", () => {
    expect(createPlotSchema.safeParse({ at: "pin", rai: 1 }).success).toBe(true);
    expect(createPlotSchema.safeParse({ at: "map-center", widthM: 40, depthM: 30, buildingType: "hotel" }).success).toBe(true);
    expect(createPlotSchema.safeParse({ at: "moon" }).success).toBe(false);
  });

  it("turns sizes into a proposal with the area in sqm", () => {
    expect(toPlotProposal({ at: "pin", rai: 1 })).toEqual({
      ok: true,
      proposal: { at: "pin", areaSqm: 1600, size: "1 rai (1,600 sqm)" },
    });
    expect(toPlotProposal({ at: "map-center", widthM: 40, depthM: 30 })).toEqual({
      ok: true,
      proposal: { at: "map-center", widthM: 40, depthM: 30, areaSqm: 1200, size: "40 x 30 m" },
    });
    expect(toPlotProposal({ at: "pin", areaSqm: 2000, buildingType: "office" })).toEqual({
      ok: true,
      proposal: { at: "pin", areaSqm: 2000, size: "2,000 sqm", buildingType: "office" },
    });
  });

  it("makes 1 rai when no size is given", () => {
    const p = toPlotProposal({ at: "map-center" });
    expect(p.ok && p.proposal.areaSqm).toBe(1600);
  });

  it("refuses plots under 100 sqm or over 100,000 sqm", () => {
    expect(toPlotProposal({ at: "pin", areaSqm: 50 }).ok).toBe(false);
    expect(toPlotProposal({ at: "pin", rai: 70 }).ok).toBe(false);
    expect(toPlotProposal({ at: "pin", widthM: 5, depthM: 5 }).ok).toBe(false);
  });

  it("is a chat tool that returns the proposal and changes nothing", async () => {
    const tool = chatTools(null).create_plot;
    const opts = { toolCallId: "t", messages: [], context: {} } as unknown as Parameters<NonNullable<typeof tool.execute>>[1];
    const out = await tool.execute!({ at: "pin", rai: 2 }, opts);
    expect(out).toEqual({ ok: true, proposal: { at: "pin", areaSqm: 3200, size: "2 rai (3,200 sqm)" } });
  });
});

describe("making a plot from the chat without the AI", () => {
  it("offers plot chips when there is no plot, here or at the pin", () => {
    expect(suggestionChips(null).map((c) => c.label)).toEqual([
      "Make a 1 rai plot here",
      "Make a 40 x 30 m plot here",
      "What can I build on 2 rai here?",
      "Find open land of about 1,000 sqm",
    ]);
    expect(suggestionChips(null, { hasPin: true }).map((c) => c.label)).toEqual([
      "Make a 1 rai plot at your pin",
      "Make a 40 x 30 m plot at your pin",
      "What can I build on 2 rai at your pin?",
      "Find open land of about 1,000 sqm",
    ]);
    expect(suggestionChips(null).slice(0, 3).every((c) => c.id === "make-plot")).toBe(true);
  });

  it("matches typed plot requests", () => {
    expect(matchChip("make a 1 rai plot here")).toBe("make-plot");
    expect(matchChip("draw a 40 x 30 m plot at my pin facing the road")).toBe("make-plot");
    expect(matchChip("What can I build on 2 rai here?")).toBe("make-plot");
  });

  it("answers with a proposal at the pin when there is one", () => {
    const a = plotAnswer("Make a 1 rai plot at your pin", true);
    expect(a.plot).toEqual({ at: "pin", areaSqm: 1600, size: "1 rai (1,600 sqm)" });
    expect(a.text).toMatch(/1 rai/);
    expect(plotAnswer("Make a 40 x 30 m plot here", false).plot?.at).toBe("map-center");
  });

  it("explains the limits instead of proposing a plot that is too big", () => {
    const a = plotAnswer("make a 100 rai plot", false);
    expect(a.plot).toBeUndefined();
    expect(a.text).toMatch(/100,000 sqm/);
  });

  it("accepts a chat request with no plot yet", () => {
    const msg = { id: "u", role: "user", parts: [{ type: "text", text: "make a 1 rai plot" }] };
    const parsed = chatRequestSchema.parse({ messages: [msg], input: null, hasPin: true });
    expect(parsed.input).toBeNull();
    expect(parsed.hasPin).toBe(true);
  });
});
