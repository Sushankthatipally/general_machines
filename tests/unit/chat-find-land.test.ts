import { describe, expect, it } from "vitest";
import { landIntent, matchChip, suggestionChips } from "@/lib/chat/fallback";
import { findLandSchema, landAnswer, landSearchQuery } from "@/lib/chat/land-request";
import { systemPrompt } from "@/lib/chat/prompt";
import { chatTools } from "@/lib/chat/tools";
import { parseLandQuery } from "@/lib/landsearch/query";
import { PRESETS } from "@/lib/presets";

describe("find open land or make a plot", () => {
  it.each([
    "can you search me a 100sqm land open plot?",
    "search for 1000sqm land man open plot",
    "find me an empty plot of 2 rai",
    "is there any vacant land around here?",
    "look for open land near the station",
    "show me open plots about 1,600 sqm",
    "1000 sqm open land",
  ])("finds real land for: %s", (q) => {
    expect(matchChip(q)).toBe("find-land");
  });

  it.each([
    "Make a 1 rai plot here",
    "draw a 40 x 30 m plot at my pin facing the road",
    "create a 2,000 sqm plot",
    "put a plot of 1 rai here",
    "What can I build on 2 rai here?",
  ])("makes a plot for: %s", (q) => {
    expect(matchChip(q)).toBe("make-plot");
  });

  it("leaves land value and nearby questions alone", () => {
    expect(matchChip("what is the land worth?")).toBe("value");
    expect(matchChip("land price per square wah")).toBe("value");
    expect(matchChip("is there a station nearby?")).toBe("nearby");
  });

  it("reads the size asked for", () => {
    expect(landIntent("can you search me a 100sqm land open plot?")).toEqual({ kind: "find", minSqm: 100 });
    expect(landIntent("search for 1000sqm land man open plot")).toEqual({ kind: "find", minSqm: 1000 });
    expect(landIntent("find an empty plot of 2 rai")).toEqual({ kind: "find", minSqm: 3200 });
    expect(landIntent("any vacant land here?")).toEqual({ kind: "find" });
    expect(landIntent("Make a 1 rai plot here")).toEqual({ kind: "make" });
    expect(landIntent("why can't I build higher?")).toBeNull();
  });

  it("offers a find chip with no plot and after a plot exists", () => {
    expect(suggestionChips(null).map((c) => c.label)).toContain("Find open land of about 1,000 sqm");
    expect(suggestionChips(PRESETS[0].input).map((c) => c.label)).toContain("Find other open land like this");
    expect(suggestionChips(null).find((c) => c.label.startsWith("Find"))?.id).toBe("find-land");
  });

  it("tells the model to find real land, not make a plot, for search requests", () => {
    const p = systemPrompt({});
    expect(p).toMatch(/find_open_land/);
    expect(p).toMatch(/When unsure, find/);
    expect(p).toContain("Looks open in OpenStreetMap; check on site. Not a listing.");
  });
});

describe("find_open_land", () => {
  it("only searches near the pin, the map centre or the plot", () => {
    expect(findLandSchema.safeParse({ minSqm: 1000, near: "pin" }).success).toBe(true);
    expect(findLandSchema.safeParse({ minSqm: 1000, maxSqm: 2000, near: "plot" }).success).toBe(true);
    expect(findLandSchema.safeParse({ minSqm: 1000, near: "moon" }).success).toBe(false);
  });

  it("is a tool that returns the query and searches nothing on the server", async () => {
    const tool = chatTools(null).find_open_land;
    const opts = { toolCallId: "t", messages: [], context: {} } as unknown as Parameters<NonNullable<typeof tool.execute>>[1];
    expect(await tool.execute!({ minSqm: 1000, near: "map-center" }, opts)).toEqual({ ok: true, query: { minSqm: 1000, near: "map-center" } });
    expect(await tool.execute!({ minSqm: 5000, maxSqm: 1000, near: "pin" }, opts)).toMatchObject({ ok: false });
  });

  it("answers Sushank's two requests in code, reading sizes like the land search does", () => {
    const a = "can you search me a 100sqm land open plot?";
    const b = "search for 1000sqm land man open plot";
    expect(landAnswer(a, { hasPin: false }).land).toEqual({ ...parseLandQuery(a), near: "map-center" });
    expect(landAnswer(b, { hasPin: true }).land).toEqual({ ...parseLandQuery(b), near: "pin" });
    expect(parseLandQuery(b)?.targetSqm).toBe(1000);
  });

  it("looks for about 1,000 sqm when no size is given, and for similar sizes next to a plot", () => {
    expect(landAnswer("any vacant land here?", { hasPin: false }).land).toEqual({ ...parseLandQuery("about 1000 sqm"), near: "map-center" });
    expect(landAnswer("Find other open land like this", { hasPin: false, plotAreaSqm: 1600 }).land).toEqual({
      minSqm: 1280,
      maxSqm: 2000,
      targetSqm: 1600,
      near: "plot",
    });
  });

  it("leaves the current plot out of 'other open land like this'", () => {
    const ring = PRESETS[0].input.ring;
    const near: [number, number] = [100.5, 13.78];
    expect(landSearchQuery({ minSqm: 1280, maxSqm: 2000, targetSqm: 1600, near: "plot" }, near, ring)).toEqual({
      minSqm: 1280,
      maxSqm: 2000,
      targetSqm: 1600,
      near,
      excludeRing: ring,
      limit: 5,
    });
    expect(landSearchQuery({ minSqm: 800, near: "pin" }, near, ring)).toEqual({ minSqm: 800, near, limit: 5 });
    expect(landSearchQuery({ minSqm: 800, near: "map-center" }, null, [])).toEqual({ minSqm: 800, limit: 5 });
  });
});
