import { AllModelsExhaustedError, gemini, RESEARCH_FALLBACKS, researchModel, withRetry } from "./gemini";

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

/**
 * Research rules, appended to the prompt. Keep them short and leave out source tags
 * ([OFFICIAL] etc.): asking gemini-2.5-flash-lite to tag facts itself, or sending rules as a
 * systemInstruction, made it run searches but return 0 grounding chunks (checked 2026-12-09).
 * Evidence labels come from the grounded sources' types in Stage 3 instead.
 */
const RULES = `Rules: plain bullets, no preamble. If you can't find something, write "NOT FOUND"; never invent URLs, wait times, caps, prices or scope names. Prefer the provider's own docs and docs.composio.dev over blogs, and give the date for any price. For Composio, say whether docs.composio.dev/toolkits/<toolkit> shows Composio-managed OAuth, or NOT FOUND.`;

export function buildResearchPrompt(query: string, website?: string): string {
  return `First, use Google Search several times. Search for at least:
- "${query} create OAuth app developer"
- "${query} OAuth 2.0 scopes documentation"
- "${query} app review approval marketplace"
- "${query} API pricing limits"
- "docs.composio.dev toolkits ${query}"

Then write a research brief on how a developer registers their own OAuth app for ${query}${website ? ` (website: ${website})` : ""} and gets it approved for external users.

Answer under exactly these headings, in this order, each as "## HEADING" followed by bullets:
${RESEARCH_HEADINGS.map((h) => `## ${h}`).join("\n")}

Under CANDIDATE AUTH DOMAINS list bare hostnames only (e.g. auth.example.com) where an OAuth authorization server or OpenID discovery document may live.
Under DEVELOPER PORTAL URL give the exact URL where a developer creates/registers an OAuth app.`;
}

export interface ResearchSource {
  url: string;
  title: string;
}

/** Fallback when the full brief comes back ungrounded: a short, search-only task grounds far more reliably. */
export function buildNarrowPrompt(query: string, website?: string): string {
  return `Use Google Search now. Find the official pages for ${query}${website ? ` (${website})` : ""} on these topics, and nothing from memory:
- how to create or register an OAuth app (developer portal)
- OAuth scopes / authentication documentation
- app review, approval or marketplace publishing
- API pricing, plans or rate limits
- the Composio toolkit page for ${query} (docs.composio.dev/toolkits)

Then answer under these headings with plain bullets, using only what the pages say:
${RESEARCH_HEADINGS.map((h) => `## ${h}`).join("\n")}`;
}

export interface ResearchResult {
  /** How many model calls it took, and which one (1-based) was grounded; 0 = none. */
  attempts: number;
  groundedAttempt: number;
  /** What the final response's grounding metadata contained, for debugging ungrounded runs. */
  diagnostics: string;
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
  // Free-tier quota is per model, so when one model's daily quota is spent, fall back to the next.
  const models = [...new Set([researchModel(), ...RESEARCH_FALLBACKS])];
  let model = models[0];
  const deadline = t0 + timeoutMs;
  const call = (contents: string, temperature: number) =>
    withRetry(
      (msLeft) =>
        gemini().models.generateContent({
          model,
          contents: `${contents}\n\n${RULES}`,
          config: {
            tools: [{ googleSearch: {} }],
            temperature,
            abortSignal: AbortSignal.timeout(Math.max(3_000, msLeft)),
          },
        }),
      deadline,
    );
  const grounded = (r: Awaited<ReturnType<typeof call>> | null) => !!r?.candidates?.[0]?.groundingMetadata?.groundingChunks?.length;
  // Flash-Lite sometimes runs searches but answers without grounding chunks. Try up to three prompts,
  // stopping at the first grounded answer, while enough of the budget is left for a real call.
  const prompts = [
    { contents: buildResearchPrompt(query, website), temperature: 0.2 },
    {
      contents: `${buildResearchPrompt(query, website)}\n\nIMPORTANT: your previous answer did not use Google Search. Run the searches now and base every fact on the pages you find.`,
      temperature: 0.4,
    },
    { contents: buildNarrowPrompt(query, website), temperature: 0.7 },
  ];
  let res!: Awaited<ReturnType<typeof call>>;
  for (let m = 0; ; m++) {
    model = models[m];
    try {
      res = await call(prompts[0].contents, prompts[0].temperature);
      break;
    } catch (e) {
      const quota = /429|RESOURCE_EXHAUSTED/i.test(e instanceof Error ? e.message : String(e));
      if (!quota) throw e;
      // Quota everywhere we could try: say so plainly instead of "try again in a minute".
      if (m === models.length - 1) throw new AllModelsExhaustedError(models);
      if (deadline - Date.now() < 10_000) throw e;
    }
  }
  const first = res;
  let attempts = 1;
  let groundedAttempt = grounded(res) ? 1 : 0;
  for (let i = 1; i < prompts.length && !groundedAttempt && deadline - Date.now() > 8_000; i++) {
    attempts++;
    const retry = await call(prompts[i].contents, prompts[i].temperature).catch(() => null);
    if (grounded(retry)) {
      res = retry!;
      groundedAttempt = i + 1;
    }
  }

  const meta = res.candidates?.[0]?.groundingMetadata;
  const rawChunks = meta?.groundingChunks ?? [];
  const chunks = rawChunks.map((c) => c.web).filter((w): w is { uri?: string; title?: string } => !!w?.uri);

  // Resolve each grounding chunk to a real URL, keeping the chunk index so citations can be mapped.
  const resolved = await Promise.all(
    rawChunks.map(async (c) => (c.web?.uri ? { url: await resolveGroundingUrl(c.web.uri), title: (c.web.title ?? "").trim() } : null)),
  );

  const seen = new Map<string, number>();
  const sources: ResearchSource[] = [];
  const chunkToSource: (number | undefined)[] = [];
  let dropped = 0;
  resolved.forEach((r, i) => {
    if (!r) return;
    if (!r.url) {
      dropped++;
      return;
    }
    const key = r.url.replace(/#.*$/, "").replace(/\/$/, "");
    if (!seen.has(key)) {
      seen.set(key, sources.length);
      sources.push({ url: r.url, title: r.title || new URL(r.url).hostname });
    }
    chunkToSource[i] = seen.get(key)! + 1;
  });

  let brief = citeBrief((res.text ?? "").trim(), meta?.groundingSupports ?? [], chunkToSource);
  if (!brief) throw new Error("Research returned an empty brief.");
  // The narrow prompt's brief is short; keep the first (ungrounded) brief as clearly marked notes.
  const firstText = (first.text ?? "").trim();
  if (groundedAttempt === 3 && firstText) {
    brief += `\n\n## UNGROUNDED NOTES (model memory, not from search: label anything from here unverified)\n${firstText}`;
  }

  const cand = res.candidates?.[0];
  const diagnostics = [
    `finish=${cand?.finishReason ?? "?"}`,
    `metadata=${meta ? "yes" : "no"}`,
    `queries=${meta?.webSearchQueries?.length ?? 0}`,
    `chunks=${meta?.groundingChunks?.length ?? 0}`,
    `supports=${meta?.groundingSupports?.length ?? 0}`,
    `entryPoint=${meta?.searchEntryPoint ? "yes" : "no"}`,
    `retrieval=${meta?.retrievalMetadata ? JSON.stringify(meta.retrievalMetadata).slice(0, 80) : "none"}`,
  ].join(" ");
  return {
    attempts,
    groundedAttempt,
    diagnostics,
    brief,
    sources,
    rawChunkCount: chunks.length,
    droppedRedirects: dropped,
    searchQueries: meta?.webSearchQueries ?? [],
    model,
    ms: Date.now() - t0,
  };
}

/**
 * Mark which search result backs each sentence: Gemini's groundingSupports map text segments to
 * grounding chunks, and each chunk maps to a 1-based research source. Adds "[r2][r5]" after the
 * segment, so Stage 3 can cite real sources instead of guessing.
 */
export function citeBrief(
  text: string,
  supports: { segment?: { text?: string }; groundingChunkIndices?: number[] }[],
  chunkToSource: (number | undefined)[],
): string {
  const inserts: { at: number; mark: string }[] = [];
  let from = 0;
  for (const sup of supports) {
    const seg = sup.segment?.text?.trim();
    const ids = [...new Set((sup.groundingChunkIndices ?? []).map((i) => chunkToSource[i]).filter((n): n is number => !!n))];
    if (!seg || !ids.length) continue;
    let at = text.indexOf(seg, from);
    if (at < 0) at = text.indexOf(seg);
    if (at < 0) continue;
    from = at + seg.length;
    inserts.push({ at: at + seg.length, mark: ids.map((n) => ` [r${n}]`).join("") });
  }
  let out = text;
  for (const { at, mark } of inserts.sort((a, b) => b.at - a.at)) out = out.slice(0, at) + mark + out.slice(at);
  return out;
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
