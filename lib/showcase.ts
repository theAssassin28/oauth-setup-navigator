import recorded from "@/data/showcase/gmail.json";
import { OAuthGuideSchema } from "./schema";
import { getRedis } from "./guideStore";
import type { OAuthGuide, RunTrace, ShowcaseRun } from "./types";

/**
 * The showcase: exactly one curated app is also shown as a live agent run, with every stage's
 * inputs and outputs. The other curated guides use fixed, hand-verified data and make no AI calls.
 */
export const SHOWCASE_SLUG = "gmail";
export const SHOWCASE_QUERY = "Gmail";

const KEY = `showcase:${SHOWCASE_SLUG}`;
const TTL_SECONDS = 30 * 24 * 60 * 60;
const mem = globalThis as unknown as { __showcase?: ShowcaseRun };

function parse(raw: unknown): ShowcaseRun | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { guide?: unknown; trace?: RunTrace };
  const g = OAuthGuideSchema.safeParse(r.guide);
  return g.success && r.trace ? { guide: g.data, trace: r.trace } : null;
}

/** The committed recording: always available, costs no quota. */
export function getRecordedRun(): ShowcaseRun {
  const run = parse(recorded);
  if (!run) throw new Error("data/showcase/gmail.json is invalid");
  return run;
}

/** The most recent "Re-run live" result, if any (Upstash or in-memory). */
export async function getLatestRun(): Promise<ShowcaseRun | null> {
  try {
    const redis = getRedis();
    return parse(redis ? await redis.get(KEY) : mem.__showcase);
  } catch (e) {
    console.error("[showcase] read failed", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function saveLatestRun(run: ShowcaseRun): Promise<void> {
  const parsed = { guide: OAuthGuideSchema.parse(run.guide), trace: run.trace };
  const redis = getRedis();
  if (redis) await redis.set(KEY, parsed, { ex: TTL_SECONDS });
  else mem.__showcase = parsed;
}

/** How well a run is sourced: steps backed by official docs, then official sources kept. */
export function evidenceScore(g: OAuthGuide): [number, number] {
  const steps = g.steps.filter((s) => (s.confidence === "official_docs" || s.confidence === "tested_live") && s.source_ids?.length).length;
  return [steps, g.sources.filter((s) => s.type === "official").length];
}

/**
 * Save a "Re-run live" result as the shared showcase only if it is at least as well sourced as
 * what visitors see now (the last saved run, else the recording). Search results vary run to run,
 * and one weak run shouldn't replace a good recording for everyone. Returns whether it was saved.
 */
export async function saveLatestRunIfNotWorse(run: ShowcaseRun): Promise<boolean> {
  const [a1, a2] = evidenceScore(run.guide);
  const [b1, b2] = evidenceScore(((await getLatestRun()) ?? getRecordedRun()).guide);
  if (a1 < b1 || (a1 === b1 && a2 < b2)) return false;
  await saveLatestRun(run);
  return true;
}

/** Rebuild a trace from a guide's agent_run_log, for live guides saved before traces existed. */
export function traceFromGuide(g: OAuthGuide): RunTrace {
  const entry = (stage: string, i = 0) => g.agent_run_log.filter((l) => l.stage === stage)[i];
  const num = (s: string | undefined, re: RegExp) => Number(s?.match(re)?.[1] ?? 0);
  const research = entry("research");
  const probe = entry("probe", 0);
  const comp = entry("probe", 1);
  const structure = entry("structure");
  const verify = entry("verify");
  return {
    query: g.app_name,
    slug: g.slug,
    recorded_at: g.generated_at,
    origin: "reconstructed",
    models: { research: research?.action.match(/with (\S+)/)?.[1] ?? "unknown", structure: g.model ?? "unknown" },
    research: {
      ms: research?.ms ?? 0,
      queries: [],
      query_count: num(research?.action, /\((\d+) quer/),
      grounding_chunks: num(research?.result, /from (\d+) grounding/),
      sources_found: num(research?.result, /^(\d+) sources/),
    },
    probe: {
      ms: probe?.ms ?? 0,
      domains_tried: g.live_probe_data?.domains_tried ?? [],
      discovery_url: g.live_probe_data?.discovery_url,
      found: g.live_probe_data?.well_known_found ?? false,
    },
    composio: {
      ms: comp?.ms ?? 0,
      found: !!comp && !/No Composio/.test(comp.result),
      toolkit_slug: comp?.result.split(":")[0],
      managed: g.composio_context.managed_auth_available,
      page_url: g.sources.find((s) => s.type === "composio")?.url,
    },
    structure: { ms: structure?.ms ?? 0, repaired: /repair/.test(structure?.result ?? ""), sources_offered: 0, sources_kept: g.sources.length },
    verify: {
      ms: verify?.ms ?? 0,
      summary: verify?.result ?? "",
      checks: [
        ...g.sources.map((s) => ({ url: s.url, status: s.status, http_status: s.http_status })),
        // Portal links are checked too; their status isn't stored on the guide, so they show as unchecked here.
        ...[...new Set(g.steps.flatMap((s) => (s.portal_url ? [s.portal_url] : [])))]
          .filter((u) => !g.sources.some((s) => s.url === u))
          .map((url) => ({ url, status: "unchecked" as const })),
      ],
    },
    total_ms: entry("total")?.ms ?? 0,
  };
}
