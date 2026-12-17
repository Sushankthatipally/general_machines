import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { explainLimits } from "@/lib/explain";
import type { PlotInput } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

function explain(inp: PlotInput) {
  return explainLimits(computeFeasibility(inp), inp);
}

const noDashes = (texts: string[]) => {
  for (const t of texts) expect(t).not.toMatch(/[\u2013\u2014]/);
};

describe("explainLimits", () => {
  it("1 rai on a 30 m road: height comes from the road rule, the tower from FAR", () => {
    const ex = explain(input(SQ40, [road(0, 30)]));
    const height = ex.find((e) => e.topic === "height")!;
    expect(height.ruleId).toBe("road-height");
    expect(height.source).toMatch(/MR55 clause 44/);
    expect(height.text).toMatch(/30\.0 m road/);
    expect(height.text).toMatch(/edge 1/);
    const area = ex.find((e) => e.topic === "floor-area" && e.designId === "tower-podium")!;
    expect(area.ruleId).toBe("far");
    expect(area.text).toMatch(/9,600 sqm/);
    expect(area.source).toMatch(/clause 15/);
    noDashes(ex.map((e) => e.text));
  });

  it("8 m road: explains why there is no high-rise and that height stays under 23 m", () => {
    const ex = explain(input(SQ40, [road(0, 8)]));
    const regime = ex.find((e) => e.topic === "regime")!;
    expect(regime.ruleId).toBe("high-rise-frontage");
    expect(regime.source).toMatch(/MR33 clause 2/);
    expect(regime.text).toMatch(/8\.0 m/);
    const height = ex.find((e) => e.topic === "height")!;
    expect(height.text).toMatch(/under 23 m/);
    const slab = ex.find((e) => e.topic === "floor-area" && e.designId === "slab")!;
    expect(slab.text).toMatch(/23 m/);
  });

  it("names the open-space rule that holds the footprint down", () => {
    const ex = explain(input(SQ40, [road(0, 8)]));
    const fp = ex.find((e) => e.topic === "footprint" && e.designId === "tower-podium")!;
    expect(fp.ruleId).toBe("open-space-land");
    expect(fp.text).toMatch(/480 sqm/);
  });

  it("office on a 12 m road: floor area is capped by the road tier", () => {
    const ex = explain(input(SQ40, [road(0, 12)], { buildingType: "office" }));
    const area = ex.find((e) => e.topic === "floor-area" && e.designId === "tower-podium")!;
    expect(area.ruleId).toBe("office-floor-area");
    expect(area.text).toMatch(/2,000 sqm/);
    expect(area.source).toMatch(/15 \(12\)/);
  });

  it("explains every failing check, with its rule and source", () => {
    const inp = input(SQ40, [road(0, 30)]);
    const result = computeFeasibility(inp);
    if (!result.ok) throw new Error("engine failed");
    const failing = [...result.designs, result.reference].flatMap((d) =>
      d.checks.filter((c) => c.status === "fail").map((c) => `${d.id}:${c.ruleId}`),
    );
    expect(failing.length).toBeGreaterThan(0);
    const ex = explainLimits(result, inp).filter((e) => e.topic === "failing-check");
    expect(ex.map((e) => `${e.designId}:${e.ruleId}`).sort()).toEqual(failing.sort());
    for (const e of ex) expect(e.source.length).toBeGreaterThan(0);
  });

  it("with no road, says height is only held by the 23 m low-rise limit", () => {
    const ex = explain(input(SQ40, []));
    expect(ex.find((e) => e.topic === "regime")!.text).toMatch(/road/i);
  });

  it("an invalid plot gives one plain explanation of the error", () => {
    const inp = input(
      [
        [0, 0],
        [10, 10],
        [10, 0],
        [0, 10],
      ],
      [],
    );
    const ex = explain(inp);
    expect(ex).toHaveLength(1);
    expect(ex[0].topic).toBe("error");
    expect(ex[0].text).toMatch(/crosses itself/);
  });
});
