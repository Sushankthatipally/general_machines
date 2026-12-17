import { describe, expect, it } from "vitest";
import {
  clipToCircle,
  contextLabels,
  tagLabels,
  declutter,
  designTag,
  headingDeg,
  keyStep,
  labelScale,
  plotTagAnchor,
  roadLabels,
  rotatedBounds,
  stationLabels,
  uprightAngle,
  type ScreenBox,
} from "@/lib/earth/labels";

describe("clipToCircle", () => {
  it("keeps a line that is fully inside", () => {
    const runs = clipToCircle(
      [
        { x: -10, y: 0 },
        { x: 10, y: 0 },
      ],
      100,
    );
    expect(runs).toHaveLength(1);
    expect(runs[0]).toEqual([
      { x: -10, y: 0 },
      { x: 10, y: 0 },
    ]);
  });

  it("cuts a line crossing the circle at the edge", () => {
    const [run] = clipToCircle(
      [
        { x: -500, y: 0 },
        { x: 500, y: 0 },
      ],
      400,
    );
    expect(run[0].x).toBeCloseTo(-400, 6);
    expect(run[run.length - 1].x).toBeCloseTo(400, 6);
  });

  it("drops a line that never enters and splits one that leaves and comes back", () => {
    expect(
      clipToCircle(
        [
          { x: -500, y: 450 },
          { x: 500, y: 450 },
        ],
        400,
      ),
    ).toEqual([]);
    // A U shape: in, out across the top, back in.
    const runs = clipToCircle(
      [
        { x: -100, y: 0 },
        { x: -100, y: 600 },
        { x: 100, y: 600 },
        { x: 100, y: 0 },
      ],
      400,
    );
    expect(runs).toHaveLength(2);
  });
});

describe("roadLabels", () => {
  it("puts one label per road name at the middle of its longest part inside the radius", () => {
    const labels = roadLabels(
      [
        {
          name: "Main Road",
          points: [
            { x: -1000, y: 50 },
            { x: 1000, y: 50 },
          ],
        },
        // The other carriageway of the same road: same name, so no second label.
        {
          name: "Main Road",
          points: [
            { x: -1000, y: 70 },
            { x: 1000, y: 70 },
          ],
        },
        {
          name: "Soi 1",
          points: [
            { x: 0, y: 0 },
            { x: 0, y: -200 },
          ],
        },
      ],
      400,
    );
    expect(labels.map((l) => l.name)).toEqual(["Main Road", "Soi 1"]);
    const main = labels[0];
    expect(main.at.x).toBeCloseTo(0, 6);
    expect(main.lengthM).toBeGreaterThan(700);
    expect(Math.abs(main.dir.x)).toBeCloseTo(1, 6);
    const soi = labels[1];
    expect(soi.at.y).toBeCloseTo(-100, 6);
  });

  it("skips unnamed roads and stubs too short to carry a name", () => {
    const labels = roadLabels(
      [
        {
          name: "",
          points: [
            { x: 0, y: 0 },
            { x: 300, y: 0 },
          ],
        },
        {
          name: "Tiny",
          points: [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
          ],
        },
      ],
      400,
    );
    expect(labels).toEqual([]);
  });
});

describe("stationLabels", () => {
  it("keeps stations inside the radius, nearest first, merging lines that share a name", () => {
    const out = stationLabels(
      [
        { name: "Far", colour: "#111111", at: { x: 2000, y: 0 } },
        { name: "Siam", colour: "#65B724", at: { x: 300, y: 400 } },
        { name: "Siam", colour: "#02817D", at: { x: 310, y: 400 } },
        { name: "Near", colour: "#1E398D", at: { x: 0, y: 200 } },
      ],
      1000,
    );
    expect(out.map((s) => s.name)).toEqual(["Near", "Siam"]);
    expect(out[1].colours).toEqual(["#65B724", "#02817D"]);
    expect(out[1].distanceM).toBeCloseTo(500, 0);
  });
});

describe("tags", () => {
  it("names the design with floors and height", () => {
    expect(designTag({ name: "Slab", floors: [{}, {}, {}], heightM: 9.6 })).toBe("Slab, 3 floors, 9.6 m");
    expect(designTag({ name: "Tower", floors: [{}], heightM: 12 })).toBe("Tower, 1 floor, 12 m");
    expect(designTag({ name: "Block", floors: [{}, {}], heightM: 7.249 })).toBe("Block, 2 floors, 7.2 m");
  });

  it("anchors the plot tag at the middle of the road edge, or edge 0 without one", () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 40 },
      { x: 0, y: 40 },
    ];
    expect(plotTagAnchor(sq, 1)).toEqual({ x: 40, y: 20 });
    expect(plotTagAnchor(sq)).toEqual({ x: 20, y: 0 });
    expect(plotTagAnchor(sq, 9)).toEqual({ x: 20, y: 0 });
  });
});

describe("screen maths", () => {
  it("keeps road text upright", () => {
    expect(uprightAngle(1, 0)).toBeCloseTo(0, 6);
    expect(uprightAngle(-1, 0)).toBeCloseTo(0, 6);
    expect(uprightAngle(0, 1)).toBeCloseTo(90, 6);
    expect(uprightAngle(0, -1)).toBeCloseTo(90, 6);
    expect(uprightAngle(1, 1)).toBeCloseTo(45, 6);
    expect(uprightAngle(-1, -1)).toBeCloseTo(45, 6);
    expect(uprightAngle(-1, 1)).toBeCloseTo(-45, 6);
  });

  it("grows the box of rotated text", () => {
    const flat = rotatedBounds(100, 20, 0);
    expect(flat.w).toBeCloseTo(100, 6);
    expect(flat.h).toBeCloseTo(20, 6);
    const up = rotatedBounds(100, 20, 90);
    expect(up.w).toBeCloseTo(20, 6);
    expect(up.h).toBeCloseTo(100, 6);
  });

  it("shrinks far labels and caps near ones", () => {
    expect(labelScale(50)).toBe(1.1);
    expect(labelScale(100000)).toBe(0.7);
    const mid = labelScale(500);
    expect(mid).toBeGreaterThan(0.7);
    expect(mid).toBeLessThan(1.1);
    expect(labelScale(400)).toBeGreaterThan(labelScale(600));
  });

  it("reads the compass heading from the camera's forward direction", () => {
    // Scene frame: +Z north, -X east.
    expect(headingDeg(0, 1)).toBeCloseTo(0, 6);
    expect(headingDeg(-1, 0)).toBeCloseTo(90, 6);
    expect(headingDeg(0, -1)).toBeCloseTo(180, 6);
    expect(headingDeg(1, 0)).toBeCloseTo(270, 6);
  });
});

describe("declutter", () => {
  const box = (id: string, x: number, y: number, priority: number, pinned = false): ScreenBox => ({
    id,
    x,
    y,
    w: 80,
    h: 20,
    priority,
    pinned,
  });

  it("keeps the higher priority label when two overlap", () => {
    const shown = declutter([box("low", 100, 100, 1), box("high", 110, 105, 5)], 800, 600);
    expect([...shown]).toEqual(["high"]);
  });

  it("keeps labels that do not touch", () => {
    const shown = declutter([box("a", 100, 100, 1), box("b", 300, 100, 1)], 800, 600);
    expect(shown.size).toBe(2);
  });

  it("always keeps pinned tags and hides what they cover", () => {
    const shown = declutter([box("road", 100, 100, 100), box("design", 100, 100, 0, true)], 800, 600);
    expect([...shown]).toEqual(["design"]);
  });

  it("hides labels whose anchor is off screen", () => {
    const shown = declutter([box("off", -50, 100, 1), box("below", 100, 700, 1), box("on", 400, 300, 1)], 800, 600);
    expect([...shown]).toEqual(["on"]);
  });
});

describe("scene labels", () => {
  it("ranks stations above roads and nearer stations higher", () => {
    const labels = contextLabels(
      [
        {
          name: "Main Road",
          points: [
            { x: -500, y: 0 },
            { x: 500, y: 0 },
          ],
        },
      ],
      [
        { name: "Far", colour: "#111", at: { x: 900, y: 0 } },
        { name: "Near", colour: "#222", at: { x: 200, y: 0 } },
      ],
    );
    const byId = Object.fromEntries(labels.map((l) => [l.id, l]));
    expect(byId["station:Near"].priority).toBeGreaterThan(byId["station:Far"].priority);
    expect(byId["station:Far"].priority).toBeGreaterThan(byId["road:Main Road"].priority);
    expect(byId["station:Near"].sub).toBe("200 m");
    expect(byId["road:Main Road"].dir).toBeDefined();
  });

  it("pins the plot tag, and the design tag above the roof", () => {
    const sq = [
      { x: -20, y: -20 },
      { x: 20, y: -20 },
      { x: 20, y: 20 },
      { x: -20, y: 20 },
    ];
    expect(tagLabels(sq, null).map((l) => l.id)).toEqual(["plot"]);
    const [plot, design] = tagLabels(sq, { name: "Slab", floors: [{}, {}], heightM: 6.4 }, 0);
    expect(plot.pinned && design.pinned).toBe(true);
    expect(design.text).toBe("Slab, 2 floors, 6.4 m");
    expect(design.heightM).toBeGreaterThan(6.4);
    expect(design.at.x).toBeCloseTo(0, 6);
    expect(design.at.y).toBeCloseTo(0, 6);
  });
});

describe("keyStep", () => {
  it("moves a corner away from, toward and across the viewer, in scene axes (-X east, +Z north)", () => {
    // Looking north.
    expect(keyStep("ArrowUp", 0, false)!.z).toBeCloseTo(0.5, 6);
    expect(keyStep("ArrowRight", 0, false)!.x).toBeCloseTo(-0.5, 6);
    expect(keyStep("ArrowDown", 0, true)!.z).toBeCloseTo(-2, 6);
    // Looking east: up is east, right is south.
    const up = keyStep("ArrowUp", 90, false)!;
    expect(up.x).toBeCloseTo(-0.5, 6);
    expect(up.z).toBeCloseTo(0, 6);
    expect(keyStep("ArrowRight", 90, false)!.z).toBeCloseTo(-0.5, 6);
    expect(keyStep("Enter", 0, false)).toBeNull();
  });
});
