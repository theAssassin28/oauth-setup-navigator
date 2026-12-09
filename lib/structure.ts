import { gemini, structureModel, withRetry } from "./gemini";
import { OAuthGuideSchema, formatZodError } from "./schema";
import { COMPOSIO_MIGRATION_WARNING, COMPOSIO_REDIRECT_URI_NOTE } from "./composio";
import { probeToPrompt } from "./probe";
import { composioToPrompt, type ComposioLookup } from "./composioLookup";
import type { GuideSource, LiveProbeData, OAuthGuide } from "./types";

/**
 * Stage 3: structuring. JSON mode ON, tools OFF.
 * The model fills a *draft* (content only). Deterministic code fills identity, provenance,
 * sources (URLs only ever come from resolved grounding metadata, never from the model),
 * probe data, and the Composio constants. The assembled guide must pass zod; one repair retry.
 */

const CONF = { type: "string", enum: ["official_docs", "community", "unverified"] };
const IDS = { type: "array", items: { type: "string" }, description: "Source ids like s1, s2 from the provided SOURCES list only." };
const METRIC = {
  type: "object",
  properties: { value: { type: "string" }, confidence: CONF, source_ids: IDS },
  required: ["value", "confidence", "source_ids"],
};

export const DRAFT_JSON_SCHEMA = {
  type: "object",
  properties: {
    app_name: { type: "string" },
    website: { type: "string", description: "Official homepage, https URL." },
    next_action: { type: "string", description: "The single first thing the developer should do now. One or two sentences." },
    managed_auth_available: { type: "string", enum: ["yes", "no", "unknown"] },
    triage_recommendation: { type: "string" },
    difficulty: { type: "string", enum: ["Easy", "Medium", "Hard", "Gated"] },
    difficulty_reason: { type: "string" },
    setup_effort: METRIC,
    approval_wait: METRIC,
    cost_or_tier_gate: METRIC,
    agent_can_prepare: { type: "array", items: { type: "string" } },
    human_required: { type: "array", items: { type: "string" } },
    steps: {
      type: "array",
      minItems: 3,
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          actor: { type: "string", enum: ["human", "agent_assisted"] },
          instructions: { type: "string" },
          portal_url: { type: "string", description: "Only a URL that appears in the research brief or sources. Empty string if none." },
          gotcha: { type: "string", description: "Empty string if none." },
          confidence: CONF,
          source_ids: IDS,
        },
        required: ["title", "actor", "instructions", "portal_url", "gotcha", "confidence", "source_ids"],
      },
    },
    copyable_artifact: {
      type: "object",
      description: "Only if the provider supports an app manifest OR an exact scope list was found. Otherwise set include=false.",
      properties: {
        include: { type: "boolean" },
        title: { type: "string" },
        language: { type: "string", enum: ["yaml", "json", "text"] },
        content: { type: "string" },
        confidence: CONF,
      },
      required: ["include", "title", "language", "content", "confidence"],
    },
    blockers_and_workarounds: {
      type: "array",
      items: {
        type: "object",
        properties: {
          blocker: { type: "string" },
          severity: { type: "string", enum: ["high", "medium", "low"] },
          workaround: { type: "string" },
          confidence: CONF,
        },
        required: ["blocker", "severity", "workaround", "confidence"],
      },
    },
    sourced_from_docs: { type: "array", items: { type: "string" }, description: "Short claims taken from official/Composio docs, each ending with its source id in parentheses." },
    could_not_verify: { type: "array", items: { type: "string" }, description: "Every NOT FOUND / UNVERIFIED item from the brief that matters to the developer." },
  },
  required: [
    "app_name", "website", "next_action", "managed_auth_available", "triage_recommendation", "difficulty", "difficulty_reason",
    "setup_effort", "approval_wait", "cost_or_tier_gate", "agent_can_prepare", "human_required", "steps",
    "copyable_artifact", "blockers_and_workarounds", "sourced_from_docs", "could_not_verify",
  ],
} as const;

interface Draft {
  app_name: string;
  website: string;
  next_action: string;
  managed_auth_available: "yes" | "no" | "unknown";
  triage_recommendation: string;
  difficulty: OAuthGuide["summary_metrics"]["difficulty"];
  difficulty_reason: string;
  setup_effort: { value: string; confidence: string; source_ids?: string[] };
  approval_wait: { value: string; confidence: string; source_ids?: string[] };
  cost_or_tier_gate: { value: string; confidence: string; source_ids?: string[] };
  agent_can_prepare: string[];
  human_required: string[];
  steps: Array<{ title: string; actor: string; instructions: string; portal_url?: string; gotcha?: string; confidence: string; source_ids?: string[] }>;
  copyable_artifact?: { include: boolean; title: string; language: string; content: string; confidence: string };
  blockers_and_workarounds: Array<{ blocker: string; severity: string; workaround: string; confidence: string }>;
  sourced_from_docs: string[];
  could_not_verify: string[];
}

const SYSTEM = `You convert a research brief into a developer guide for registering a provider OAuth app for use with Composio.

Rules:
- Use ONLY facts in the RESEARCH BRIEF, SOURCES, and PROBE blocks. Never invent URLs, wait times, caps, prices, or scope names.
- PROBE and COMPOSIO TOOLKIT blocks marked "VERIFIED LIVE" are ground truth and override the brief.
- confidence follows the type of the SOURCES you cite: "official_docs" for official or composio sources, "community" for community sources, "unverified" for anything uncertain or uncited.
- The brief marks which source backs a sentence with ids like [s3] right after it. Cite those ids for facts taken from that sentence; a fact with no marker has no source.
- source_ids must be ids from SOURCES (e.g. "s1"). Use [] if no source supports the claim, and then confidence must be "unverified".
- A Composio source only supports claims about Composio. Don't cite it for the provider's portal, review times, prices or caps.
- Anything taken from an "UNGROUNDED NOTES" section of the brief is "unverified" with [] source_ids.
- If a metric is NOT FOUND, say so plainly in its value (e.g. "Not documented") with confidence "unverified".
- Put every NOT FOUND / UNVERIFIED item that matters into could_not_verify.
- managed_auth_available: follow the COMPOSIO TOOLKIT block if it states Yes/No; otherwise "yes"/"no" only if Composio docs in the brief state it, else "unknown". The triage_recommendation must agree with it.
- difficulty: Easy = self-serve, no review. Medium = self-serve but caps/distribution/review for scale. Hard = mandatory security/verification review for common scopes. Gated = paywall or approval required before any use.
- portal_url: set it only on the step where the developer first opens that page; leave it empty on later steps on the same page.
- Steps: 4-8 concrete steps, in order. Include a step to copy the Redirect URI from the Composio Auth Config form into the provider app. actor "human" for logins, forms, approvals, payments; "agent_assisted" for things an agent can draft or look up.
- agent_can_prepare / human_required: 3-5 items each, specific to this provider.
- Plain, direct language. No marketing words.`;

export function buildStructurePrompt(args: { query: string; brief: string; sources: GuideSource[]; probe: LiveProbeData; composio?: ComposioLookup }): string {
  const src = args.sources.length
    ? args.sources.map((s) => `${s.id} | ${s.type} | ${s.label} | ${s.url}`).join("\n")
    : "(no sources were returned by search)";
  return `APP: ${args.query}

SOURCES (id | type | title | url):
${src}

PROBE:
${probeToPrompt(args.probe)}
${args.composio ? `\n${composioToPrompt(args.composio)}\n` : ""}
RESEARCH BRIEF:
${args.brief}`;
}

type Conf = OAuthGuide["steps"][number]["confidence"];
function asConfidence(v: string): Conf {
  return v === "official_docs" || v === "community" ? v : "unverified";
}

const mentionsComposio = (text: string) => /composio/i.test(text);

/**
 * Evidence rule: a claim's label must be backed by the sources it cites.
 * - Composio's toolkit page only supports claims about Composio. Citing it for a provider fact
 *   (portal steps, wait times, prices) doesn't count.
 * - "official_docs" needs at least one official (or relevant Composio) source; community-only
 *   support caps it at "community".
 * - No usable source means "unverified" with no ids.
 */
export function evidenceFor(claimed: string, ids: string[], text: string, sources: GuideSource[]): { confidence: Conf; source_ids?: string[] } {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const usable = ids.filter((id) => {
    const src = byId.get(id);
    return !!src && (src.type !== "composio" || mentionsComposio(text));
  });
  if (!usable.length) return { confidence: "unverified" };
  let confidence = asConfidence(claimed);
  if (confidence === "official_docs" && !usable.some((id) => byId.get(id)!.type !== "community")) confidence = "community";
  return { confidence, source_ids: usable };
}

/** Labels for claims that carry no source ids (blockers, artifact): official_docs needs provider sources to exist at all. */
export function uncitedConfidence(claimed: string, text: string, sources: GuideSource[]): Conf {
  const c = asConfidence(claimed);
  if (c !== "official_docs") return c;
  // The pinned discovery document proves endpoints, not review processes or prices.
  const official = sources.some((s) => s.type === "official" && !s.url.includes("/.well-known/"));
  const composio = sources.some((s) => s.type === "composio");
  return official || (composio && mentionsComposio(text)) ? c : "unverified";
}

/** Deterministic repairs that don't need a model: unknown ids, numbering, empty optionals. */
export function assembleGuide(
  draft: Draft,
  ctx: { slug: string; query: string; sources: GuideSource[]; probe: LiveProbeData; model: string; website?: string; composio?: ComposioLookup },
): OAuthGuide {
  const ids = new Set(ctx.sources.map((s) => s.id));
  const keep = (x?: string[]) => (x ?? []).filter((id) => ids.has(id));
  const metric = (m: Draft["setup_effort"]) => {
    const value = m.value?.trim() || "Not documented";
    // "Not documented" is an absence of evidence: never label it as sourced.
    const ev = /^not (documented|found)/i.test(value) ? { confidence: "unverified" as Conf } : evidenceFor(m.confidence, keep(m.source_ids), value, ctx.sources);
    return { value, ...ev };
  };
  const safeUrl = (u?: string) => {
    if (!u) return undefined;
    try {
      const url = new URL(u.trim());
      return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
    } catch {
      return undefined;
    }
  };

  const now = new Date();
  const art = draft.copyable_artifact;
  const tested_live: string[] = [];
  if (ctx.probe.well_known_found) {
    tested_live.push(
      `Discovery document fetched live at ${ctx.probe.discovery_url}: authorization_endpoint ${ctx.probe.authorization_endpoint ?? "n/a"}` +
        (ctx.probe.code_challenge_methods_supported ? `; PKCE methods ${ctx.probe.code_challenge_methods_supported.join(", ")}` : ""),
    );
  } else {
    tested_live.push(`No .well-known OAuth/OpenID discovery document on ${ctx.probe.domains_tried.length} probed domain(s)`);
  }

  if (ctx.composio?.found) {
    const m = ctx.composio.managed;
    tested_live.push(
      `Composio toolkit page ${ctx.composio.page_url} fetched live: managed OAuth ${m === "unknown" ? "not stated" : m ? "available" : "not available (bring your own)"}`,
    );
  } else if (ctx.composio) {
    tested_live.push(`No Composio toolkit page found (tried ${ctx.composio.tried.join(", ")})`);
  }

  const seenPortals = new Set<string>();
  return {
    slug: ctx.slug,
    app_name: draft.app_name?.trim() || ctx.query,
    website: safeUrl(draft.website) ?? ctx.website ?? `https://${ctx.slug}.com`,
    generated_by: "live_agent",
    generated_at: now.toISOString(),
    last_verified_at: now.toISOString().slice(0, 10),
    model: ctx.model,
    next_action: draft.next_action,
    composio_context: {
      managed_auth_available:
        ctx.composio?.found && ctx.composio.managed !== "unknown"
          ? ctx.composio.managed
          : draft.managed_auth_available === "yes" ? true : draft.managed_auth_available === "no" ? false : "unknown",
      triage_recommendation: draft.triage_recommendation,
      migration_warning: COMPOSIO_MIGRATION_WARNING,
      redirect_uri_note: COMPOSIO_REDIRECT_URI_NOTE,
    },
    summary_metrics: {
      difficulty: draft.difficulty,
      difficulty_reason: draft.difficulty_reason,
      setup_effort: metric(draft.setup_effort),
      approval_wait: metric(draft.approval_wait),
      cost_or_tier_gate: metric(draft.cost_or_tier_gate),
    },
    agent_vs_human: {
      agent_can_prepare: (draft.agent_can_prepare ?? []).filter((s) => s?.trim()),
      human_required: (draft.human_required ?? []).filter((s) => s?.trim()),
    },
    steps: (draft.steps ?? []).map((s, i) => {
      const ev = evidenceFor(s.confidence, keep(s.source_ids), `${s.title} ${s.instructions}`, ctx.sources);
      let portal = safeUrl(s.portal_url);
      if (portal && seenPortals.has(portal)) portal = undefined; // only on the first step that opens it
      if (portal) seenPortals.add(portal);
      return {
        step_number: i + 1,
        title: s.title,
        actor: s.actor === "agent_assisted" ? "agent_assisted" : "human",
        instructions: s.instructions,
        ...(portal ? { portal_url: portal } : {}),
        ...(s.gotcha?.trim() ? { gotcha: s.gotcha.trim() } : {}),
        ...ev,
      };
    }),
    ...(art?.include && art.content?.trim()
      ? {
          copyable_artifact: {
            title: art.title,
            language: (["yaml", "json", "text"].includes(art.language) ? art.language : "text") as "yaml" | "json" | "text",
            content: art.content,
            confidence: uncitedConfidence(art.confidence, `${art.title} ${art.content}`, ctx.sources),
          },
        }
      : {}),
    blockers_and_workarounds: (draft.blockers_and_workarounds ?? []).map((b) => ({
      blocker: b.blocker,
      severity: (["high", "medium", "low"].includes(b.severity) ? b.severity : "medium") as "high" | "medium" | "low",
      workaround: b.workaround,
      confidence: uncitedConfidence(b.confidence, `${b.blocker} ${b.workaround}`, ctx.sources),
    })),
    verification_log: {
      tested_live,
      sourced_from_docs: draft.sourced_from_docs ?? [],
      could_not_verify: draft.could_not_verify ?? [],
    },
    sources: ctx.sources,
    live_probe_data: ctx.probe,
    agent_run_log: [],
  };
}

export interface StructureResult {
  guide: OAuthGuide;
  repaired: boolean;
  ms: number;
}

export class StructureError extends Error {
  constructor(message: string, public details: string) {
    super(message);
    this.name = "StructureError";
  }
}

async function callModel(contents: string, timeoutMs: number): Promise<Draft> {
  const res = await withRetry(
    (msLeft) =>
      gemini().models.generateContent({
        model: structureModel(),
        contents,
        config: {
          systemInstruction: SYSTEM,
          responseMimeType: "application/json",
          responseJsonSchema: DRAFT_JSON_SCHEMA,
          temperature: 0.1,
          abortSignal: AbortSignal.timeout(Math.max(3_000, msLeft)),
        },
      }),
    Date.now() + timeoutMs,
  );
  const text = res.text ?? "";
  try {
    return JSON.parse(text) as Draft;
  } catch {
    throw new StructureError("The model returned invalid JSON.", text.slice(0, 500));
  }
}

export async function runStructure(
  args: { slug: string; query: string; website?: string; brief: string; sources: GuideSource[]; probe: LiveProbeData; composio?: ComposioLookup },
  opts: { timeoutMs?: number; repairBudgetMs?: number } = {},
): Promise<StructureResult> {
  const t0 = Date.now();
  const model = structureModel();
  const prompt = buildStructurePrompt(args);
  const ctx = { slug: args.slug, query: args.query, sources: args.sources, probe: args.probe, model, website: args.website, composio: args.composio };

  let draft: Draft;
  let firstError = "";
  try {
    draft = await callModel(prompt, opts.timeoutMs ?? 25_000);
    const parsed = OAuthGuideSchema.safeParse(assembleGuide(draft, ctx));
    if (parsed.success) return { guide: parsed.data, repaired: false, ms: Date.now() - t0 };
    firstError = formatZodError(parsed.error);
  } catch (e) {
    if (!(e instanceof StructureError)) throw e;
    firstError = e.message;
  }

  // One repair retry with the validation errors.
  const repairPrompt = `${prompt}\n\nYour previous output failed validation:\n${firstError}\n\nReturn a corrected JSON object that satisfies the schema. Every required string must be non-empty.`;
  const repaired = await callModel(repairPrompt, opts.repairBudgetMs ?? 15_000);
  const parsed = OAuthGuideSchema.safeParse(assembleGuide(repaired, ctx));
  if (!parsed.success) {
    throw new StructureError("The generated guide failed schema validation after one repair attempt.", formatZodError(parsed.error));
  }
  return { guide: parsed.data, repaired: true, ms: Date.now() - t0 };
}
