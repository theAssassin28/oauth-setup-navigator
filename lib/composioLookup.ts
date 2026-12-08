/**
 * Deterministic Composio toolkit lookup (direct HTTP, no LLM), run alongside Stage 2.
 * docs.composio.dev/toolkits/<slug>.md carries a structured line:
 *   - **Composio-managed OAuth available?** Yes|No
 * When found, this overrides the model's guess and is labelled tested_live.
 */

const BASE = "https://docs.composio.dev/toolkits";
const TIMEOUT_MS = 3000;

// App slug -> Composio toolkit slug where they differ.
const ALIASES: Record<string, string> = {
  x: "twitter",
  "microsoft-teams": "microsoft_teams",
  "microsoft-onedrive": "one_drive",
  "amazon-seller-central": "amazon",
  "dropbox-sign": "dropbox_sign",
  cal: "cal",
};

export interface ComposioLookup {
  found: boolean;
  toolkit_slug?: string;
  page_url?: string; // human-readable page (no .md)
  managed: boolean | "unknown";
  auth_schemes?: string[];
  tried: string[];
  ms: number;
}

export function toolkitCandidates(slug: string): string[] {
  const c = [ALIASES[slug], slug.replace(/-/g, ""), slug.replace(/-/g, "_"), slug].filter((x): x is string => !!x);
  return [...new Set(c)];
}

export function parseToolkitMarkdown(md: string): { managed: boolean | "unknown"; auth?: string[] } {
  const m = md.match(/Composio-managed OAuth available\?\*{0,2}\s*(Yes|No)\b/i);
  const auth = md.match(/\*\*Auth:\*\*\s*([A-Z0-9_, ]+)/)?.[1]?.split(",").map((s) => s.trim()).filter(Boolean);
  let managed: boolean | "unknown" = m ? m[1].toLowerCase() === "yes" : "unknown";
  if (managed === "unknown" && /no managed OAuth app/i.test(md)) managed = false;
  return { managed, auth };
}

export async function lookupComposioToolkit(slug: string): Promise<ComposioLookup> {
  const t0 = Date.now();
  const tried = toolkitCandidates(slug);
  const results = await Promise.all(
    tried.map(async (t) => {
      try {
        const res = await fetch(`${BASE}/${t}.md`, {
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { "user-agent": "OAuthSetupNavigator/1.0 (toolkit lookup)" },
          cache: "no-store",
        });
        if (!res.ok) {
          res.body?.cancel().catch(() => {});
          return null;
        }
        const md = (await res.text()).slice(0, 100_000);
        if (!/Composio-managed OAuth|\*\*Slug:\*\*/i.test(md)) return null;
        return { t, ...parseToolkitMarkdown(md) };
      } catch {
        return null;
      }
    }),
  );
  const hit = results.find((r) => r !== null);
  if (!hit) return { found: false, managed: "unknown", tried, ms: Date.now() - t0 };
  return {
    found: true,
    toolkit_slug: hit.t,
    page_url: `${BASE}/${hit.t}`,
    managed: hit.managed,
    auth_schemes: hit.auth,
    tried,
    ms: Date.now() - t0,
  };
}

export function composioToPrompt(c: ComposioLookup): string {
  if (!c.found) return `COMPOSIO TOOLKIT (VERIFIED LIVE): no toolkit page found for slugs ${c.tried.join(", ")}. Managed auth status: unknown.`;
  const m = c.managed === "unknown" ? "not stated" : c.managed ? "YES (Composio-managed OAuth available)" : "NO (bring your own OAuth app)";
  return `COMPOSIO TOOLKIT (VERIFIED LIVE: ground truth): ${c.page_url}\nComposio-managed OAuth: ${m}\nAuth schemes: ${c.auth_schemes?.join(", ") ?? "n/a"}`;
}
