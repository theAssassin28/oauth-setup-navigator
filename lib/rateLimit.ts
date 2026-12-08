import { Ratelimit } from "@upstash/ratelimit";
import { getRedis } from "./guideStore";

export const LIVE_LIMIT = 15;
const WINDOW_MS = 60 * 60 * 1000;

let limiter: Ratelimit | null | undefined;
function upstashLimiter(): Ratelimit | null {
  if (limiter !== undefined) return limiter;
  const redis = getRedis();
  limiter = redis
    ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(LIVE_LIMIT, "1 h"), prefix: "ratelimit:generate", analytics: false })
    : null;
  return limiter;
}

// In-memory fallback for local dev (per process).
const g = globalThis as unknown as { __rl?: Map<string, number[]> };

export interface LimitResult {
  success: boolean;
  remaining: number;
  reset: number; // epoch ms
}

export async function checkRateLimit(ip: string): Promise<LimitResult> {
  const rl = upstashLimiter();
  if (rl) {
    const r = await rl.limit(ip);
    return { success: r.success, remaining: r.remaining, reset: r.reset };
  }
  g.__rl ??= new Map();
  const now = Date.now();
  const hits = (g.__rl.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= LIVE_LIMIT) {
    return { success: false, remaining: 0, reset: hits[0] + WINDOW_MS };
  }
  hits.push(now);
  g.__rl.set(ip, hits);
  return { success: true, remaining: LIVE_LIMIT - hits.length, reset: now + WINDOW_MS };
}

export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "local";
}
