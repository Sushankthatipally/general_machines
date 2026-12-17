import { describe, expect, it } from "vitest";
import { dataUrlBytes, MAX_JPEG_BYTES, SNAPSHOT_MAX_PX, snapshotSize } from "@/lib/render/capture";
import { coverage, maskFromRgba, outlineBand } from "@/lib/render/mask";

/** A w x h mask with a filled rectangle from (x0, y0) to (x1, y1), inclusive. */
function rect(w: number, h: number, x0: number, y0: number, x1: number, y1: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y * w + x] = 1;
  return m;
}

const at = (m: Uint8Array, w: number, x: number, y: number) => m[y * w + x];

describe("street mask", () => {
  it("reads bright pixels as the building", () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 200, 200, 200, 255, 100, 100, 100, 255]);
    expect([...maskFromRgba(rgba, 2, 2)]).toEqual([1, 0, 1, 0]);
  });

  it("measures how much of the frame the building fills", () => {
    expect(coverage(rect(10, 10, 0, 0, 4, 9))).toBe(0.5);
    expect(coverage(new Uint8Array(100))).toBe(0);
  });

  it("draws the outline as a band just outside the building, never on it", () => {
    const w = 20;
    const h = 20;
    const inside = rect(w, h, 5, 5, 14, 14);
    const band = outlineBand(inside, w, h, 2);
    for (let i = 0; i < w * h; i++) expect(band[i] && inside[i]).toBeFalsy();
    // Two pixels out on every side, corners included, and no further.
    expect(at(band, w, 4, 10)).toBe(1);
    expect(at(band, w, 3, 10)).toBe(1);
    expect(at(band, w, 2, 10)).toBe(0);
    expect(at(band, w, 16, 16)).toBe(1);
    expect(at(band, w, 17, 17)).toBe(0);
    expect(at(band, w, 10, 3)).toBe(1);
    expect(at(band, w, 10, 2)).toBe(0);
  });

  it("clips the band at the frame edge", () => {
    const band = outlineBand(rect(10, 10, 0, 0, 9, 4), 10, 10, 3);
    expect(at(band, 10, 0, 5)).toBe(1);
    expect(at(band, 10, 9, 7)).toBe(1);
    expect(at(band, 10, 9, 8)).toBe(0);
  });
});

describe("snapshot size", () => {
  it("scales the longest side down to 1024 px and never up", () => {
    expect(snapshotSize(2048, 1152)).toEqual({ w: SNAPSHOT_MAX_PX, h: 576 });
    expect(snapshotSize(1200, 2400)).toEqual({ w: 512, h: SNAPSHOT_MAX_PX });
    expect(snapshotSize(800, 600)).toEqual({ w: 800, h: 600 });
  });

  it("measures a data URL's bytes, so the JPEG can be kept under 900 KB", () => {
    expect(dataUrlBytes(`data:image/jpeg;base64,${Buffer.alloc(3000).toString("base64")}`)).toBe(3000);
    expect(MAX_JPEG_BYTES).toBe(900_000);
  });
});
