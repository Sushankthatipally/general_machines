/**
 * Usage caps for the paid AI calls: several windows per address plus a global budget. Kept in
 * memory, so they are per server instance and start again after every deploy or restart.
 */
export const DAY_MS = 24 * 3600_000;

export interface Window {
  limit: number;
  windowMs: number;
}

export interface QuotaConfig {
  perIp: Window[];
  global: Window[];
}

/** Chat: 6 a minute and 5 a day per address, 25 a day in all, far inside Google's free tier. */
export const CHAT_QUOTA: QuotaConfig = {
  perIp: [
    { limit: 6, windowMs: 60_000 },
    { limit: 5, windowMs: DAY_MS },
  ],
  global: [{ limit: 25, windowMs: DAY_MS }],
};

/** Concept renders: 3 per 10 minutes and 5 a day per address, 50 a day in all. */
export const RENDER_QUOTA: QuotaConfig = {
  perIp: [
    { limit: 3, windowMs: 600_000 },
    { limit: 5, windowMs: DAY_MS },
  ],
  global: [{ limit: 50, windowMs: DAY_MS }],
};

export type QuotaResult =
  | { ok: true }
  | { ok: false; scope: "ip" | "global"; daily: boolean; retryAfterS: number };

/** At most this many addresses are remembered; the oldest is forgotten first. */
const MAX_IPS = 10_000;

export function createQuota(cfg: QuotaConfig) {
  const longest = Math.max(...cfg.perIp.map((w) => w.windowMs), 0);
  const byIp = new Map<string, number[]>();
  let all: number[] = [];

  /** The first window that is full, if any. */
  function full(times: number[], windows: Window[], now: number) {
    for (const w of windows) {
      const inWindow = times.filter((t) => t > now - w.windowMs);
      if (inWindow.length >= w.limit) return { w, oldest: inWindow[0] };
    }
    return null;
  }

  function check(ip: string, now = Date.now()): QuotaResult {
    const mine = (byIp.get(ip) ?? []).filter((t) => t > now - longest);
    all = all.filter((t) => t > now - Math.max(...cfg.global.map((w) => w.windowMs)));
    const hit = full(mine, cfg.perIp, now);
    const globalHit = hit ? null : full(all, cfg.global, now);
    const blocked = hit ?? globalHit;
    if (blocked) {
      byIp.set(ip, mine);
      return {
        ok: false,
        scope: hit ? "ip" : "global",
        daily: blocked.w.windowMs >= DAY_MS,
        retryAfterS: Math.max(1, Math.ceil((blocked.oldest + blocked.w.windowMs - now) / 1000)),
      };
    }
    mine.push(now);
    all.push(now);
    byIp.delete(ip);
    byIp.set(ip, mine);
    if (byIp.size > MAX_IPS) byIp.delete(byIp.keys().next().value!);
    return { ok: true };
  }

  return { check };
}
