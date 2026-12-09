import apps from "@/data/apps.json";
import { describeGeminiError } from "./gemini";
import { runResearch, domainsFromBrief } from "./research";
import { runProbe, registrableDomain } from "./probe";
import { runStructure, StructureError } from "./structure";
import { verifyGuide } from "./verify";
import { lookupComposioToolkit } from "./composioLookup";
import { extractWebsite, slugify } from "./slug";
import type { AgentRunLogEntry, AppCatalogEntry, GuideSource, OAuthGuide, PipelineEvent, RunTrace } from "./types";

export type Emit = (e: PipelineEvent) => void;

const MAX_SOURCES = 12;
const catalog = apps as AppCatalogEntry[];

export function catalogEntry(slug: string): AppCatalogEntry | undefined {
  return catalog.find((a) => a.slug === slug);
}

/** Resolve the user's input into slug + display name + (optional) website. */
export function resolveQuery(query: string): { slug: string; name: string; website?: string } {
  const slug = slugify(query);
  const entry = catalogEntry(slug);
  return {
    slug,
    name: entry?.name ?? query.trim(),
    website: extractWebsite(query) ?? entry?.website,
  };
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** Label each resolved grounding source. Composio > official (same registrable domain or slug in host) > community. */
export interface PinnedSource {
  url: string;
  title: string;
  /** Pinned sources may state their type (a provider's discovery doc may live on a different domain). */
  type?: GuideSource["type"];
}

export function classifySources(
  raw: { url: string; title: string }[],
  slug: string,
  website?: string,
  pinned: PinnedSource[] = [],
): GuideSource[] {
  const norm = (u: string) => u.replace(/[#?].*$/, "").replace(/\/$/, "");
  const pinnedSet = new Set(pinned.map((p) => norm(p.url)));
  const all: PinnedSource[] = [...pinned, ...raw.filter((r) => !pinnedSet.has(norm(r.url)))];
  const appDomain = website ? registrableDomain(hostOf(website)) : "";
  const slugToken = slug.split("-")[0];
  const typed = all.map((r) => {
    const host = hostOf(r.url);
    const reg = registrableDomain(host);
    const type: GuideSource["type"] = r.type ?? (/(^|\.)composio\.dev$/.test(host)
      ? "composio"
      : (appDomain && reg === appDomain) || (slugToken.length > 2 && reg.split(".")[0] === slugToken)
        ? "official"
        : "community");
    return { url: r.url, title: r.title, type };
  });
  const rank = { official: 0, composio: 1, community: 2 } as const;
  return typed
    .map((r, i) => ({ ...r, pin: i < pinned.length }))
    .sort((a, b) => Number(b.pin) - Number(a.pin) || rank[a.type] - rank[b.type])
    .slice(0, MAX_SOURCES)
    .map((r, i) => ({
      id: `s${i + 1}`,
      label: r.title.slice(0, 120) || hostOf(r.url),
      url: r.url,
      type: r.type,
      status: "unchecked" as const,
    }));
}

export interface PipelineOptions {
  query: string;
  emit?: Emit;
  /** total budget; later stages shrink their timeouts to fit */
  budgetMs?: number;
  /** Called once with what each stage saw (used by the showcase). */
  onTrace?: (t: RunTrace) => void;
}

export class PipelineError extends Error {
  constructor(public stage: PipelineEvent["stage"], message: string) {
    super(message);
    this.name = "PipelineError";
  }
}

export async function runPipeline({ query, emit = () => {}, budgetMs = 55_000, onTrace }: PipelineOptions): Promise<OAuthGuide> {
  const started = Date.now();
  const left = () => budgetMs - (Date.now() - started);
  const log: AgentRunLogEntry[] = [];
  const { slug, name, website } = resolveQuery(query);

  // ---- Stage 1: research ----
  emit({ stage: "research", status: "start", message: `Searching official and Composio docs for ${name}…` });
  let research;
  try {
    research = await runResearch(name, website, Math.max(15_000, Math.min(budgetMs * 0.55, left() - 20_000)));
  } catch (e) {
    const msg = describeGeminiError(e);
    emit({ stage: "research", status: "error", message: msg });
    throw new PipelineError("research", msg);
  }
  log.push({
    stage: "research",
    action: `Grounded search with ${research.model} (${research.searchQueries.length} queries, ${research.attempts} attempt${research.attempts > 1 ? "s" : ""})`,
    result: research.groundedAttempt
      ? `${research.sources.length} sources resolved from ${research.rawChunkCount} grounding chunks${research.groundedAttempt > 1 ? ` (grounded on attempt ${research.groundedAttempt})` : ""}; ${research.droppedRedirects} unresolvable redirects dropped`
      : `No grounded sources after ${research.attempts} attempts (${research.diagnostics}); provider claims without a live check are marked unverified`,
    ms: research.ms,
  });
  emit({ stage: "research", status: "done", message: `${research.sources.length} sources found`, data: { queries: research.searchQueries } });

  // ---- Stage 2: probe ----
  emit({ stage: "probe", status: "start", message: "Probing .well-known discovery endpoints and Composio's toolkit page…" });
  const briefDomains = domainsFromBrief(research.brief);
  const [probe, composio] = await Promise.all([runProbe(website, briefDomains), lookupComposioToolkit(slug)]);
  log.push({
    stage: "probe",
    action: `GET /.well-known/{openid-configuration,oauth-authorization-server} on ${probe.data.domains_tried.length} domains`,
    result: probe.data.well_known_found ? `Found ${probe.data.discovery_url}` : "No discovery document (normal for many SaaS APIs)",
    ms: probe.ms,
  });
  log.push({
    stage: "probe",
    action: `GET docs.composio.dev/toolkits/{${composio.tried.join(",")}}.md`,
    result: composio.found
      ? `${composio.toolkit_slug}: managed OAuth ${composio.managed === "unknown" ? "not stated" : composio.managed ? "available" : "not available"}`
      : "No Composio toolkit page found",
    ms: composio.ms,
  });
  emit({
    stage: "probe",
    status: "done",
    message: probe.data.well_known_found ? `Discovery document found` : `No discovery document on ${probe.data.domains_tried.length} domains`,
    data: probe.data,
  });

  // ---- Stage 3: structure ----
  emit({ stage: "structure", status: "start", message: "Structuring the guide (JSON mode)…" });
  const pinned: PinnedSource[] = [];
  if (composio.found && composio.page_url) pinned.push({ url: composio.page_url, title: `Composio: ${name} toolkit`, type: "composio" });
  // The provider's own discovery document is first-party evidence for endpoints and PKCE, even when search fails.
  if (probe.data.well_known_found && probe.data.discovery_url)
    pinned.push({ url: probe.data.discovery_url, title: `${name} OAuth/OpenID discovery document (fetched live)`, type: "official" });
  const sources = classifySources(research.sources, slug, website, pinned);
  // Research marks citations as [rN] (Nth research source); rewrite them to final ids, drop any cut.
  const idByUrl = new Map(sources.map((s) => [s.url, s.id]));
  const brief = research.brief.replace(/ ?\[r(\d+)\]/g, (_, n) => {
    const id = idByUrl.get(research.sources[Number(n) - 1]?.url ?? "");
    return id ? ` [${id}]` : "";
  });
  let structured;
  try {
    const t = Math.max(8_000, left() - 6_000);
    structured = await runStructure(
      { slug, query: name, website, brief, sources, probe: probe.data, composio },
      { timeoutMs: Math.min(budgetMs > 60_000 ? 60_000 : 25_000, t), repairBudgetMs: Math.max(6_000, Math.min(15_000, left() - 15_000)) },
    );
  } catch (e) {
    const msg = e instanceof StructureError ? `${e.message}\n${e.details}` : describeGeminiError(e);
    emit({ stage: "structure", status: "error", message: msg });
    throw new PipelineError("structure", msg);
  }
  log.push({
    stage: "structure",
    action: `JSON-mode structuring with ${structured.guide.model}`,
    result: structured.repaired ? "Valid after 1 repair retry" : "Valid on first attempt",
    ms: structured.ms,
  });
  emit({ stage: "structure", status: "done", message: structured.repaired ? "Valid after one repair" : "Schema valid" });

  // ---- Stage 4: verify ----
  emit({ stage: "verify", status: "start", message: "Checking every source and portal URL…" });
  const pruned = pruneSources(structured.guide, pinned.map((p) => p.url));
  const verified = await verifyGuide(pruned);
  log.push({ stage: "verify", action: "HTTP reachability + soft-404 check", result: verified.summary, ms: verified.ms });
  emit({ stage: "verify", status: "done", message: verified.summary });

  const totalMs = Date.now() - started;
  log.push({ stage: "total", action: "End-to-end", result: `${slug}`, ms: totalMs });
  onTrace?.({
    query: name,
    slug,
    recorded_at: new Date().toISOString(),
    origin: "recorded",
    models: { research: research.model, structure: structured.guide.model ?? "unknown" },
    research: {
      ms: research.ms,
      attempts: research.attempts,
      queries: research.searchQueries,
      query_count: research.searchQueries.length,
      grounding_chunks: research.rawChunkCount,
      sources_found: research.sources.length,
      brief_excerpt: brief.slice(0, 1500),
    },
    probe: { ms: probe.ms, domains_tried: probe.data.domains_tried, discovery_url: probe.data.discovery_url, found: probe.data.well_known_found },
    composio: { ms: composio.ms, found: composio.found, toolkit_slug: composio.toolkit_slug, managed: composio.managed, page_url: composio.page_url },
    structure: { ms: structured.ms, repaired: structured.repaired, sources_offered: sources.length, sources_kept: pruned.sources.length },
    verify: {
      ms: verified.ms,
      summary: verified.summary,
      checks: [...verified.checks.values()].map((c) => ({ url: c.url, status: c.status, http_status: c.http_status, reason: c.reason })),
    },
    total_ms: totalMs,
  });
  return { ...verified.guide, agent_run_log: log };
}

/**
 * Keep only sources the guide actually cites (plus pinned ones), renumbered s1..sN.
 * Search returns plenty of tangential pages; listing them would overstate the evidence.
 */
export function pruneSources(g: OAuthGuide, keepUrls: string[] = []): OAuthGuide {
  const cited = new Set<string>();
  const add = (ids?: string[]) => ids?.forEach((i) => cited.add(i));
  add(g.summary_metrics.setup_effort.source_ids);
  add(g.summary_metrics.approval_wait.source_ids);
  add(g.summary_metrics.cost_or_tier_gate.source_ids);
  g.steps.forEach((s) => add(s.source_ids));
  for (const line of g.verification_log.sourced_from_docs) for (const m of line.matchAll(/\bs(\d+)\b/g)) cited.add(`s${m[1]}`);
  const keep = g.sources.filter((s) => cited.has(s.id) || keepUrls.includes(s.url));
  const map = new Map(keep.map((s, i) => [s.id, `s${i + 1}`]));
  const remap = (ids?: string[]) => {
    const out = (ids ?? []).map((i) => map.get(i)).filter((x): x is string => !!x);
    return out.length ? out : undefined;
  };
  const metric = <M extends { source_ids?: string[] }>(m: M): M => {
    const ids = remap(m.source_ids);
    const { source_ids: _drop, ...rest } = m;
    void _drop;
    return (ids ? { ...rest, source_ids: ids } : rest) as M;
  };
  const text = (s: string) => s.replace(/\bs(\d+)\b/g, (whole, n) => map.get(`s${n}`) ?? whole);
  return {
    ...g,
    summary_metrics: {
      ...g.summary_metrics,
      setup_effort: metric(g.summary_metrics.setup_effort),
      approval_wait: metric(g.summary_metrics.approval_wait),
      cost_or_tier_gate: metric(g.summary_metrics.cost_or_tier_gate),
    },
    steps: g.steps.map((s) => metric(s)),
    verification_log: { ...g.verification_log, sourced_from_docs: g.verification_log.sourced_from_docs.map(text) },
    sources: keep.map((s) => ({ ...s, id: map.get(s.id)! })),
  };
}
