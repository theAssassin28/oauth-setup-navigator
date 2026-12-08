import apps from "@/data/apps.json";
import { describeGeminiError } from "./gemini";
import { runResearch, domainsFromBrief } from "./research";
import { runProbe, registrableDomain } from "./probe";
import { runStructure, StructureError } from "./structure";
import { verifyGuide } from "./verify";
import { extractWebsite, slugify } from "./slug";
import type { AgentRunLogEntry, AppCatalogEntry, GuideSource, OAuthGuide, PipelineEvent } from "./types";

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
export function classifySources(raw: { url: string; title: string }[], slug: string, website?: string): GuideSource[] {
  const appDomain = website ? registrableDomain(hostOf(website)) : "";
  const slugToken = slug.split("-")[0];
  const typed = raw.map((r) => {
    const host = hostOf(r.url);
    const reg = registrableDomain(host);
    const type: GuideSource["type"] = /(^|\.)composio\.dev$/.test(host)
      ? "composio"
      : (appDomain && reg === appDomain) || (slugToken.length > 2 && reg.split(".")[0] === slugToken)
        ? "official"
        : "community";
    return { ...r, type };
  });
  const rank = { official: 0, composio: 1, community: 2 } as const;
  return typed
    .sort((a, b) => rank[a.type] - rank[b.type])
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
}

export class PipelineError extends Error {
  constructor(public stage: PipelineEvent["stage"], message: string) {
    super(message);
    this.name = "PipelineError";
  }
}

export async function runPipeline({ query, emit = () => {}, budgetMs = 55_000 }: PipelineOptions): Promise<OAuthGuide> {
  const started = Date.now();
  const left = () => budgetMs - (Date.now() - started);
  const log: AgentRunLogEntry[] = [];
  const { slug, name, website } = resolveQuery(query);

  // ---- Stage 1: research ----
  emit({ stage: "research", status: "start", message: `Searching official and Composio docs for ${name}…` });
  let research;
  try {
    research = await runResearch(name, website, Math.min(30_000, left() - 20_000));
  } catch (e) {
    const msg = describeGeminiError(e);
    emit({ stage: "research", status: "error", message: msg });
    throw new PipelineError("research", msg);
  }
  log.push({
    stage: "research",
    action: `Grounded search with ${research.model} (${research.searchQueries.length} queries)`,
    result: `${research.sources.length} sources resolved from ${research.rawChunkCount} grounding chunks; ${research.droppedRedirects} unresolvable redirects dropped`,
    ms: research.ms,
  });
  emit({ stage: "research", status: "done", message: `${research.sources.length} sources found`, data: { queries: research.searchQueries } });

  // ---- Stage 2: probe ----
  emit({ stage: "probe", status: "start", message: "Probing .well-known discovery endpoints…" });
  const briefDomains = domainsFromBrief(research.brief);
  const probe = await runProbe(website, briefDomains);
  log.push({
    stage: "probe",
    action: `GET /.well-known/{openid-configuration,oauth-authorization-server} on ${probe.data.domains_tried.length} domains`,
    result: probe.data.well_known_found ? `Found ${probe.data.discovery_url}` : "No discovery document (normal for many SaaS APIs)",
    ms: probe.ms,
  });
  emit({
    stage: "probe",
    status: "done",
    message: probe.data.well_known_found ? `Discovery document found` : `No discovery document on ${probe.data.domains_tried.length} domains`,
    data: probe.data,
  });

  // ---- Stage 3: structure ----
  emit({ stage: "structure", status: "start", message: "Structuring the guide (JSON mode)…" });
  const sources = classifySources(research.sources, slug, website);
  let structured;
  try {
    const t = Math.max(8_000, left() - 12_000);
    structured = await runStructure(
      { slug, query: name, website, brief: research.brief, sources, probe: probe.data },
      { timeoutMs: Math.min(25_000, t), repairBudgetMs: Math.min(15_000, Math.max(6_000, left() - 15_000)) },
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
  const verified = await verifyGuide(structured.guide);
  log.push({ stage: "verify", action: "HTTP reachability + soft-404 check", result: verified.summary, ms: verified.ms });
  emit({ stage: "verify", status: "done", message: verified.summary });

  log.push({ stage: "total", action: "End-to-end", result: `${slug}`, ms: Date.now() - started });
  return { ...verified.guide, agent_run_log: log };
}
