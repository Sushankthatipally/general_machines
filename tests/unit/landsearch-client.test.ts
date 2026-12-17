import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const baked = readFileSync(path.resolve(import.meta.dirname, "../../public/data/open-land.json"), "utf8");

describe("loadOpenLand", () => {
  it("fetches the baked file once and reuses it", async () => {
    vi.resetModules();
    const { loadOpenLand } = await import("@/lib/landsearch/client");
    const fetchFn = vi.fn(async () => new Response(baked));
    const a = await loadOpenLand(fetchFn as unknown as typeof fetch);
    const b = await loadOpenLand(fetchFn as unknown as typeof fetch);
    expect(a).toBe(b);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith("/data/open-land.json");
  });

  it("tries again after a failed load", async () => {
    vi.resetModules();
    const { loadOpenLand } = await import("@/lib/landsearch/client");
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response("nope", { status: 503 }))
      .mockResolvedValueOnce(new Response(baked));
    await expect(loadOpenLand(fetchFn)).rejects.toThrow(/503/);
    await expect(loadOpenLand(fetchFn)).resolves.toHaveProperty("results");
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
