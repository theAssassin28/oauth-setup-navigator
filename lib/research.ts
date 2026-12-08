import { gemini, researchModel, withRetry } from "./gemini";

/**
 * Stage 1: grounded research. Google Search tool ON, JSON mode OFF.
 * Gemini can't combine Search grounding and JSON-schema output in one call, so this stage
 * returns a plain-text brief under fixed headings and Stage 3 structures it.
 */

export const RESEARCH_HEADINGS = [
  "OFFICIAL DOMAIN",
  "OAUTH DOCS URLS",
  "DEVELOPER PORTAL URL",
  "CANDIDATE AUTH DOMAINS",
  "APP REGISTRATION STEPS",
  "SCOPES",
  "REVIEW / APPROVAL TIMELINES",
  "PAID / TIER GATES",
  "CONNECTION / TENANT CAPS",
  "COMPOSIO TOOLKIT & MANAGED AUTH STATUS",
  "COMMON BLOCKERS",
  "UNCONFIRMED ITEMS",
] as const;

const SYSTEM = `You are a meticulous developer-relations researcher. You research how a developer registers their OWN OAuth 2.0 app with a SaaS provider and gets it approved for external users, for use with Composio (an AI-agent integration platform).

Rules:
1. Never invent portal URLs, wait times, caps, prices, or scope names. If you cannot find something, write "NOT FOUND".
2. Tag every fact with exactly one of [OFFICIAL], [COMPOSIO], [COMMUNITY], [UNVERIFIED] at the start of the bullet.
   OFFICIAL = the provider's own docs/site. COMPOSIO = docs.composio.dev or composio.dev. COMMUNITY = blogs, forums, Stack Overflow.
3. Prefer official provider docs and Composio docs over blogs. Flag pricing/tier info that may be outdated and give the date you saw if possible.
4. For Composio, check docs.composio.dev/toolkits/<toolkit> for whether "Composio-managed OAuth" is available. If you cannot confirm, write "NOT FOUND".
5. Always run Google searches before answering (official developer docs, the developer portal, and docs.composio.dev/toolkits). Never answer from memory alone.
6. Be concise: bullets, no marketing language, no preamble.`;

export function buildResearchPrompt(query: string, website?: string): string {
  return `First, use Google Search several times. Search for at least:
- "${query} create OAuth app developer"
- "${query} OAuth 2.0 scopes documentation"
- "${query} app review approval marketplace"
- "${query} API pricing limits"
- "docs.composio.dev toolkits ${query}"

Then write a research brief on how a developer registers their own OAuth app for ${query}${website ? ` (website: ${website})` : ""} and gets it approved for external users.

Answer under exactly these headings, in this order, each as "## HEADING" followed by tagged bullets:
${RESEARCH_HEADINGS.map((h) => `## ${h}`).join("\n")}

Under CANDIDATE AUTH DOMAINS list bare hostnames only (e.g. auth.example.com) where an OAuth authorization server or OpenID discovery document may live.
Under DEVELOPER PORTAL URL give the exact URL where a developer creates/registers an OAuth app.`;
}

export interface ResearchSource {
  url: string;
  title: string;
}

export interface ResearchResult {
  brief: string;
  sources: ResearchSource[];
  rawChunkCount: number;
  droppedRedirects: number;
  searchQueries: string[];
  model: string;
  ms: number;
}

const REDIRECT_HOST = "vertexaisearch.cloud.google.com";

/** Resolve Google's grounding redirect URLs to their real destination (3s). Returns null if unresolvable. */
export async function resolveGroundingUrl(uri: string): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return null;
  }
  if (u.hostname !== REDIRECT_HOST) return u.toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    let current = uri;
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(current, { redirect: "manual", signal: controller.signal, cache: "no-store" });
      res.body?.cancel().catch(() => {});
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        const next = new URL(loc, current);
        if (next.hostname !== REDIRECT_HOST) return stripTracking(next).toString();
        current = next.toString();
        continue;
      }
      return null;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function stripTracking(u: URL): URL {
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|gclid|fbclid|srsltid)/i.test(k)) u.searchParams.delete(k);
  return u;
}

export async function runResearch(query: string, website: string | undefined, timeoutMs = 30_000): Promise<ResearchResult> {
  const t0 = Date.now();
  const model = researchModel();
  const deadline = t0 + timeoutMs;
  const call = (contents: string) =>
    withRetry(
      (msLeft) =>
        gemini().models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: SYSTEM,
            tools: [{ googleSearch: {} }],
            temperature: 0.2,
            abortSignal: AbortSignal.timeout(Math.max(3_000, msLeft)),
          },
        }),
      deadline,
    );
  let res = await call(buildResearchPrompt(query, website));
  // Flash-Lite sometimes answers from memory without searching. Retry once, insisting on search.
  if (!res.candidates?.[0]?.groundingMetadata?.groundingChunks?.length && deadline - Date.now() > 8_000) {
    const retry = await call(
      `${buildResearchPrompt(query, website)}\n\nIMPORTANT: your previous answer did not use Google Search. Run the searches now and base every fact on the pages you find.`,
    ).catch(() => null);
    if (retry?.candidates?.[0]?.groundingMetadata?.groundingChunks?.length) res = retry;
  }

  const brief = (res.text ?? "").trim();
  if (!brief) throw new Error("Research returned an empty brief.");

  const meta = res.candidates?.[0]?.groundingMetadata;
  const chunks = (meta?.groundingChunks ?? []).map((c) => c.web).filter((w): w is { uri?: string; title?: string } => !!w?.uri);

  const resolved = await Promise.all(
    chunks.map(async (w) => ({ url: await resolveGroundingUrl(w.uri!), title: (w.title ?? "").trim() })),
  );

  const seen = new Set<string>();
  const sources: ResearchSource[] = [];
  let dropped = 0;
  for (const r of resolved) {
    if (!r.url) {
      dropped++;
      continue;
    }
    const key = r.url.replace(/#.*$/, "").replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({ url: r.url, title: r.title || new URL(r.url).hostname });
  }

  return {
    brief,
    sources,
    rawChunkCount: chunks.length,
    droppedRedirects: dropped,
    searchQueries: meta?.webSearchQueries ?? [],
    model,
    ms: Date.now() - t0,
  };
}

/** Pull the bullets under one "## HEADING" of the brief. */
export function section(brief: string, heading: string): string {
  const re = new RegExp(`##\\s*${heading.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\s*\\n([\\s\\S]*?)(?=\\n##\\s|$)`, "i");
  return brief.match(re)?.[1]?.trim() ?? "";
}

/** Hostnames mentioned in the brief's OFFICIAL DOMAIN / CANDIDATE AUTH DOMAINS / DEVELOPER PORTAL sections. */
export function domainsFromBrief(brief: string): string[] {
  const text = ["OFFICIAL DOMAIN", "CANDIDATE AUTH DOMAINS", "DEVELOPER PORTAL URL", "OAUTH DOCS URLS"]
    .map((h) => section(brief, h))
    .join("\n");
  const hosts = text.match(/\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}\b/gi) ?? [];
  return [...new Set(hosts.map((h) => h.toLowerCase()))].filter((h) => !/composio|vertexaisearch|\.(png|jpe?g|svg|md|html?)$/.test(h));
}
