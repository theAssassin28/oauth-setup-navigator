/**
 * Normalize a free-text query ("Google Calendar", "https://www.linear.app/docs", "X (Twitter)")
 * into a stable kebab-case slug used as the guide's storage key and URL.
 */
const ALIASES: Record<string, string> = {
  twitter: "x",
  "x-twitter": "x",
  "twitter-x": "x",
  "x-com": "x",
  "google-mail": "gmail",
  "github-com": "github",
  "slack-com": "slack",
  "xero-com": "xero",
};

const STRIP_TLDS = /\.(com|io|app|ai|dev|co|so|org|net|xyz|tech|us|cc)$/;

export function slugify(query: string): string {
  let q = query.trim().toLowerCase();

  // If it looks like a URL or domain, reduce to the registrable name ("app.linear.app/x" -> "linear").
  const looksLikeUrl = /^https?:\/\//.test(q) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/.test(q);
  if (looksLikeUrl) {
    try {
      const host = new URL(q.startsWith("http") ? q : `https://${q}`).hostname.replace(/^www\./, "");
      const parts = host.split(".");
      // drop common subdomains like app./api./developer.
      const core = parts.length > 2 ? parts.slice(-2) : parts;
      q = core.join(".").replace(STRIP_TLDS, "");
    } catch {
      /* fall through to plain slugify */
    }
  }

  const slug = q
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\(.*?\)/g, " ") // "X (Twitter)" -> "X"
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

  return ALIASES[slug] ?? slug;
}

/** Returns a normalized website URL if the query looks like one, else undefined. */
export function extractWebsite(query: string): string | undefined {
  const q = query.trim();
  if (!/^https?:\/\//i.test(q) && !/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q)) return undefined;
  try {
    const u = new URL(/^https?:\/\//i.test(q) ? q : `https://${q}`);
    return `${u.protocol}//${u.hostname}`;
  } catch {
    return undefined;
  }
}
