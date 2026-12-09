import { Redis } from "@upstash/redis";
import { OAuthGuideSchema } from "./schema";
import type { OAuthGuide } from "./types";
import { curatedGuidesRaw } from "@/data/guides";
import featuredNotion from "@/data/featured/notion.json";

/**
 * Guide persistence.
 * - Curated guides ship as JSON in /data/guides and are validated at load time. They always win
 *   over a live guide with the same slug, so a forced audit run can never overwrite ground truth.
 * - Live guides go to Upstash Redis (shared across serverless instances) or, when the Upstash env
 *   vars are missing, to an in-memory Map (local dev only; lost on restart).
 */

const GUIDE_KEY = (slug: string) => `guide:${slug}`;
const RECENT_KEY = "guides:recent";
const LIVE_TTL_SECONDS = 60 * 60 * 24 * 30; // keep share links alive 30 days
export const CACHE_FRESH_MS = 7 * 24 * 60 * 60 * 1000; // pipeline re-uses a guide < 7 days old

// ---------- curated ----------

const curated: Map<string, OAuthGuide> = (() => {
  const m = new Map<string, OAuthGuide>();
  for (const raw of curatedGuidesRaw) {
    const parsed = OAuthGuideSchema.safeParse(raw);
    if (!parsed.success) {
      // Fail loudly: curated data is the product's ground truth.
      throw new Error(`Invalid curated guide: ${JSON.stringify((raw as { slug?: string }).slug)}\n${parsed.error.message}`);
    }
    m.set(parsed.data.slug, parsed.data);
  }
  return m;
})();

export function getCuratedGuides(): OAuthGuide[] {
  return [...curated.values()];
}

export function isCurated(slug: string): boolean {
  return curated.has(slug);
}

// ---------- featured live guide ----------

/**
 * The home page's featured agent-built guide: a production run from 2026-12-09, after the search
 * fix (16 sources found, 6 of 6 steps cited). Pinned in the repo so the card still works after the
 * live cache expires; a newer live guide for the same slug is shown when one exists.
 */
export const FEATURED_SLUG = "notion";
const featured: OAuthGuide = OAuthGuideSchema.parse(featuredNotion);

// ---------- live backend ----------

interface Backend {
  get(slug: string): Promise<OAuthGuide | null>;
  set(guide: OAuthGuide): Promise<void>;
  recent(limit: number): Promise<string[]>;
  kind: "upstash" | "memory";
}

let redisClient: Redis | null | undefined;
export function getRedis(): Redis | null {
  if (redisClient !== undefined) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  redisClient = url && token ? new Redis({ url, token }) : null;
  return redisClient;
}

function upstashBackend(redis: Redis): Backend {
  return {
    kind: "upstash",
    async get(slug) {
      const v = await redis.get<OAuthGuide>(GUIDE_KEY(slug));
      return v ?? null;
    },
    async set(guide) {
      await redis.set(GUIDE_KEY(guide.slug), guide, { ex: LIVE_TTL_SECONDS });
      await redis.zadd(RECENT_KEY, { score: Date.now(), member: guide.slug });
      await redis.zremrangebyrank(RECENT_KEY, 0, -51); // keep newest 50
    },
    async recent(limit) {
      return (await redis.zrange<string[]>(RECENT_KEY, 0, limit - 1, { rev: true })) ?? [];
    },
  };
}

// Survive Next.js dev hot reloads.
const g = globalThis as unknown as { __guideMem?: Map<string, OAuthGuide>; __guideMemWarned?: boolean };
function memoryBackend(): Backend {
  g.__guideMem ??= new Map();
  if (!g.__guideMemWarned) {
    console.warn("[guideStore] UPSTASH_REDIS_REST_URL/TOKEN not set; using in-memory store (not shared across instances).");
    g.__guideMemWarned = true;
  }
  const mem = g.__guideMem;
  return {
    kind: "memory",
    async get(slug) {
      return mem.get(slug) ?? null;
    },
    async set(guide) {
      mem.delete(guide.slug);
      mem.set(guide.slug, guide);
    },
    async recent(limit) {
      return [...mem.keys()].reverse().slice(0, limit);
    },
  };
}

function backend(): Backend {
  const redis = getRedis();
  return redis ? upstashBackend(redis) : memoryBackend();
}

export function storeKind(): "upstash" | "memory" {
  return getRedis() ? "upstash" : "memory";
}

// ---------- public API ----------

/** Curated first, then live. Live guides are re-validated on read (defends against stale shapes). */
export async function getGuide(slug: string): Promise<OAuthGuide | null> {
  const c = curated.get(slug);
  if (c) return c;
  const live = await getLiveGuide(slug);
  return live ?? (slug === FEATURED_SLUG ? featured : null);
}

export async function getLiveGuide(slug: string): Promise<OAuthGuide | null> {
  try {
    const raw = await backend().get(slug);
    if (!raw) return null;
    const parsed = OAuthGuideSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch (e) {
    console.error("[guideStore] get failed", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function saveGuide(guide: OAuthGuide): Promise<void> {
  const parsed = OAuthGuideSchema.parse(guide); // never persist an invalid guide
  if (parsed.generated_by === "curated") throw new Error("Curated guides are read-only (edit /data/guides).");
  await backend().set(parsed);
}

export async function getRecentLiveGuides(limit = 12): Promise<OAuthGuide[]> {
  try {
    const slugs = await backend().recent(limit);
    const guides = await Promise.all(slugs.filter((s) => !curated.has(s)).map((s) => getLiveGuide(s)));
    return guides.filter((x): x is OAuthGuide => x !== null);
  } catch (e) {
    console.error("[guideStore] recent failed", e instanceof Error ? e.message : e);
    return [];
  }
}

export function isFresh(guide: OAuthGuide, now = Date.now()): boolean {
  const t = Date.parse(guide.generated_at);
  return Number.isFinite(t) && now - t < CACHE_FRESH_MS;
}
