import { describe, expect, it } from "vitest";
import { FLOOR_M, TILE, TILE_BAY, facadeAtlas, hashId, neighbourLook } from "@/lib/facade/neighbours";

const ids = Array.from({ length: 400 }, (_, i) => `way/${1000 + i * 7919}`);

describe("neighbour facades", () => {
  it("gives the same building the same look every time", () => {
    expect(neighbourLook("way/157116643", 14)).toEqual(neighbourLook("way/157116643", 14));
    expect(hashId("a")).not.toBe(hashId("b"));
    for (const id of ids) {
      const h = hashId(id);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
  });

  it("counts floors from the height so windows keep real size", () => {
    expect(neighbourLook("x", 3).floors).toBe(1);
    expect(neighbourLook("x", 9.6).floors).toBe(3);
    expect(neighbourLook("x", 40).floors).toBe(Math.round(40 / FLOOR_M));
  });

  it("keeps shophouses and shop strips to low-rise, and glass to towers over 60 m", () => {
    const low = ids.map((id) => neighbourLook(id, 9));
    const mid = ids.map((id) => neighbourLook(id, 30));
    const tall = ids.map((id) => neighbourLook(id, 75));
    expect(low.some((l) => l.upper === TILE.shophouse)).toBe(true);
    expect(low.some((l) => l.upper === TILE.residential)).toBe(true);
    expect(low.every((l) => l.ground === TILE.shopfront)).toBe(true);
    expect(neighbourLook("x", 3).ground).toBeNull(); // one storey: no room for a strip above it
    expect(mid.every((l) => l.upper !== TILE.shophouse && l.ground === null)).toBe(true);
    expect(mid.some((l) => l.upper === TILE.office)).toBe(true);
    expect(tall.every((l) => l.upper === TILE.glass)).toBe(true);
  });

  it("varies colour between buildings", () => {
    const walls = new Set(ids.map((id) => neighbourLook(id, 9).wall));
    const roofs = new Set(ids.map((id) => neighbourLook(id, 9).roof));
    expect(walls.size).toBeGreaterThanOrEqual(4);
    expect(roofs.size).toBeGreaterThanOrEqual(3);
  });

  it("paints one tile per facade kind in a cached texture array", () => {
    const tex = facadeAtlas();
    expect(tex.image.depth).toBe(Object.keys(TILE_BAY).length);
    expect(facadeAtlas()).toBe(tex);
    // Window glass is marked in alpha (it can glow at night); plain wall is not.
    const at = (layer: number, x: number, y: number) => tex.image.data![((layer * 64 + y) * 64 + x) * 4 + 3];
    expect(at(TILE.residential, 30, 30)).toBe(255);
    expect(at(TILE.residential, 5, 30)).toBe(0);
  });
});
