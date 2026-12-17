import { APICallError } from "ai";
import { describe, expect, it } from "vitest";
import { CHAT_QUOTA, DAY_MS, RENDER_QUOTA, createQuota } from "@/lib/ai/quota";
import { renderErrorCode } from "@/lib/render/request";

describe("quota", () => {
  it("has the agreed chat and render caps", () => {
    expect(CHAT_QUOTA).toEqual({ perIp: [{ limit: 6, windowMs: 60_000 }, { limit: 5, windowMs: DAY_MS }], global: [{ limit: 25, windowMs: DAY_MS }] });
    expect(RENDER_QUOTA).toEqual({ perIp: [{ limit: 3, windowMs: 600_000 }, { limit: 5, windowMs: DAY_MS }], global: [{ limit: 50, windowMs: DAY_MS }] });
  });

  it("stops an address at its per-minute limit, then lets it go after a minute", () => {
    const q = createQuota({ ...CHAT_QUOTA, perIp: [CHAT_QUOTA.perIp[0]] });
    for (let i = 0; i < 6; i++) expect(q.check("a", i * 1000).ok).toBe(true);
    const r = q.check("a", 6000);
    expect(r).toMatchObject({ ok: false, daily: false });
    expect(r.ok ? 0 : r.retryAfterS).toBe(54);
    expect(q.check("b", 6000).ok).toBe(true);
    expect(q.check("a", 61_000).ok).toBe(true);
  });

  it("stops an address for the day after 5, and says it is the daily cap", () => {
    const q = createQuota(CHAT_QUOTA);
    for (let i = 0; i < 5; i++) expect(q.check("a", i * 61_000).ok).toBe(true);
    expect(q.check("a", 6 * 61_000)).toMatchObject({ ok: false, daily: true, scope: "ip" });
    expect(q.check("a", DAY_MS + 61_000).ok).toBe(true);
  });

  it("stops all chat once 25 answers are used in a day", () => {
    const q = createQuota(CHAT_QUOTA);
    for (let i = 0; i < 25; i++) expect(q.check(`ip${i}`, i).ok).toBe(true);
    expect(q.check("new", 100)).toMatchObject({ ok: false, daily: true, scope: "global" });
  });

  it("stops everyone once the global daily cap is used", () => {
    const q = createQuota(RENDER_QUOTA);
    for (let i = 0; i < 50; i++) expect(q.check(`ip${i}`, i).ok).toBe(true);
    expect(q.check("new", 100)).toMatchObject({ ok: false, daily: true, scope: "global" });
  });

  it("does not count a refused request", () => {
    const q = createQuota({ perIp: [{ limit: 1, windowMs: 1000 }], global: [{ limit: 2, windowMs: 1000 }] });
    expect(q.check("a", 0).ok).toBe(true);
    expect(q.check("a", 1).ok).toBe(false);
    expect(q.check("b", 2).ok).toBe(true);
  });
});

describe("render errors", () => {
  const err = (statusCode: number) =>
    new APICallError({ message: "x", url: "https://example.invalid", requestBodyValues: {}, statusCode });
  it("treats a 403 (image models need a paid billing account) as unavailable", () => {
    expect(renderErrorCode(err(403))).toBe("unavailable");
    expect(renderErrorCode(err(402))).toBe("unavailable");
    expect(renderErrorCode(err(500))).toBe("failed");
  });
});
