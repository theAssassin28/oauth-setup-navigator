import type { LiveProbeData } from "./types";

/**
 * Stage 2: protocol probe. Direct HTTP, no LLM.
 * Looks for RFC 8414 / OpenID discovery documents on up to 6 candidate domains.
 * Whatever is found here is treated as ground truth by Stage 3.
 */

const MAX_DOMAINS = 6;
const TIMEOUT_MS = 2500;
const PATHS = ["/.well-known/openid-configuration", "/.well-known/oauth-authorization-server"] as const;
const AUTH_PREFIXES = ["auth", "accounts", "login"];

// Common second-level public suffixes so "foo.co.uk" -> registrable "foo.co.uk", not "co.uk".
const MULTI_PART_TLDS = /\.(co|com|org|net|gov|ac)\.[a-z]{2}$/;

export function registrableDomain(host: string): string {
  const h = host.toLowerCase().replace(/^www\./, "");
  const parts = h.split(".");
  if (parts.length <= 2) return h;
  return MULTI_PART_TLDS.test(h) ? parts.slice(-3).join(".") : parts.slice(-2).join(".");
}

function hostOf(input: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    return u.hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Up to 6 candidates: hosts named explicitly (user URL, Stage 1 auth domains) first,
 * then auth./accounts./login. subdomains of the official registrable domain.
 */
export function candidateDomains(website: string | undefined, briefDomains: string[]): string[] {
  const explicit: string[] = [];
  const add = (list: string[], h: string | null) => {
    if (h && !list.includes(h)) list.push(h);
  };

  const siteHost = website ? hostOf(website) : null;
  const base = siteHost ? registrableDomain(siteHost) : briefDomains[0] ? registrableDomain(briefDomains[0]) : null;

  // Auth-looking hosts from the research brief are the strongest signal.
  for (const d of briefDomains) if (/^(auth|accounts?|login|oauth|sso|id|identity|api)\./.test(d)) add(explicit, hostOf(d));
  if (siteHost) add(explicit, siteHost);
  if (base) {
    add(explicit, base);
    for (const p of AUTH_PREFIXES) add(explicit, `${p}.${base}`);
  }
  for (const d of briefDomains) add(explicit, hostOf(d));

  return explicit.slice(0, MAX_DOMAINS);
}

// ---- sanitization: discovery docs are untrusted input headed into an LLM prompt ----
function cleanString(v: unknown, max = 300): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.replace(/[\u0000-\u001f\u007f<>`]/g, "").trim().slice(0, max);
  return s || undefined;
}
function cleanUrl(v: unknown): string | undefined {
  const s = cleanString(v, 300);
  if (!s) return undefined;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}
function cleanList(v: unknown, maxItems = 60): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v
    .map((x) => cleanString(x, 80))
    .filter((x): x is string => !!x && /^[\w.:\/\-+]+$/.test(x))
    .slice(0, maxItems);
  return out.length ? out : undefined;
}

interface Hit {
  domain: string;
  url: string;
  doc: Record<string, unknown>;
}

async function fetchDiscovery(domain: string, path: string): Promise<Hit | null> {
  const url = `https://${domain}${path}`;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "application/json", "user-agent": "OAuthSetupNavigator/1.0 (discovery probe)" },
      redirect: "follow",
      cache: "no-store",
    });
    if (!res.ok) {
      res.body?.cancel().catch(() => {});
      return null;
    }
    const text = (await res.text()).slice(0, 200_000);
    const doc = JSON.parse(text) as unknown;
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) return null;
    const rec = doc as Record<string, unknown>;
    if (typeof rec.authorization_endpoint !== "string") return null;
    return { domain, url: res.url || url, doc: rec };
  } catch {
    return null;
  }
}

export interface ProbeResult {
  data: LiveProbeData;
  attempts: number;
  ms: number;
}

export async function runProbe(website: string | undefined, briefDomains: string[]): Promise<ProbeResult> {
  const t0 = Date.now();
  const domains = candidateDomains(website, briefDomains);
  const jobs = domains.flatMap((d) => PATHS.map((p) => fetchDiscovery(d, p)));
  const results = await Promise.all(jobs);
  // Prefer hits in candidate order (explicit/auth hosts first), OpenID before RFC 8414.
  const hit = results.find((r): r is Hit => r !== null);

  if (!hit) {
    return { data: { domains_tried: domains, well_known_found: false }, attempts: jobs.length, ms: Date.now() - t0 };
  }

  const d = hit.doc;
  const data: LiveProbeData = {
    domains_tried: domains,
    well_known_found: true,
    discovery_url: cleanUrl(hit.url),
    authorization_endpoint: cleanUrl(d.authorization_endpoint),
    token_endpoint: cleanUrl(d.token_endpoint),
    scopes_supported: cleanList(d.scopes_supported),
    code_challenge_methods_supported: cleanList(d.code_challenge_methods_supported, 10),
  };
  // drop undefined keys so the stored JSON stays tidy
  for (const k of Object.keys(data) as (keyof LiveProbeData)[]) if (data[k] === undefined) delete data[k];
  return { data, attempts: jobs.length, ms: Date.now() - t0 };
}

/** Plain-text block for the Stage 3 prompt. */
export function probeToPrompt(p: LiveProbeData): string {
  if (!p.well_known_found) {
    return `VERIFIED LIVE: ground truth\nNo OAuth/OpenID discovery document was found on: ${p.domains_tried.join(", ")}.\nThis is normal for many SaaS providers and is NOT an error. Do not claim discovery endpoints exist.`;
  }
  return [
    "VERIFIED LIVE: ground truth (fetched directly over HTTP just now; trust over any other source)",
    `discovery_url: ${p.discovery_url}`,
    `authorization_endpoint: ${p.authorization_endpoint ?? "absent"}`,
    `token_endpoint: ${p.token_endpoint ?? "absent"}`,
    `code_challenge_methods_supported (PKCE): ${p.code_challenge_methods_supported?.join(", ") ?? "absent"}`,
    `scopes_supported: ${p.scopes_supported?.join(", ") ?? "absent"}`,
  ].join("\n");
}
