/**
 * In-memory sliding-window limit per key (client IP). Best effort: each server instance
 * keeps its own counts. nginx and the Gemini spend cap are the real backstops.
 */
const MAX_KEYS = 10_000;

export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const hits = new Map<string, number[]>();
  return {
    check(key: string, now = Date.now()): { ok: boolean; retryAfterS: number } {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { ok: false, retryAfterS: Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000)) };
      }
      recent.push(now);
      hits.delete(key);
      hits.set(key, recent);
      // Map keeps insertion order, so the first key is the one seen longest ago.
      if (hits.size > MAX_KEYS) hits.delete(hits.keys().next().value!);
      return { ok: true, retryAfterS: 0 };
    },
  };
}
