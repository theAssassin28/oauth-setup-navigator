import type { OAuthGuide, UrlStatus } from "./types";

/**
 * Stage 4: direct HTTP reachability checks. No LLM.
 * Follows up to 3 redirects manually so we can see *where* a link sends people (login walls).
 */

const TIMEOUT_MS = 4000;
const MAX_HOPS = 3;
const CONCURRENCY = 5;
const UA = "Mozilla/5.0 (compatible; OAuthSetupNavigator/1.0; +link-check)";

export interface UrlCheck {
  url: string;
  status: UrlStatus;
  http_status?: number;
  final_url?: string;
  reason: string;
}

// "auth" must be a whole path/host segment so ".../authentication" docs pages don't count as login walls.
const LOGIN_LOOSE = /(log-?in|sign-?in|sign_in|servicelogin|\/sso\b|\bsso\.|\/oauth\/authorize|\/session\b)/i;
const LOGIN_SEGMENT = /(^|[\/.])auth([\/.?#]|$)/i;
const BOT_MARKERS = /(cf-chl|just a moment\.\.\.|attention required! \| cloudflare|captcha|are you a robot|access denied|perimeterx|px-captcha|ddos-guard)/i;
const SOFT_404 = /(page not found|not found|\b404\b|page (doesn't|does not|could not be found|no longer) exist)/i;

function looksLikeLogin(target: string): boolean {
  try {
    const u = new URL(target);
    const s = `${u.hostname}${u.pathname}`;
    return LOGIN_LOOSE.test(s) || LOGIN_SEGMENT.test(u.pathname) || /^(login|signin|auth|sso|accounts?)\./i.test(u.hostname);
  } catch {
    return false;
  }
}

function isLoginRedirect(from: string, to: string): boolean {
  if (!looksLikeLogin(to)) return false;
  try {
    const a = new URL(from);
    const b = new URL(to);
    // Cross-host hop to a sign-in page (e.g. console -> accounts.google.com/ServiceLogin)
    if (a.hostname !== b.hostname) return true;
    // Same host: only if the login marker is new (e.g. /settings/x -> /login?return_to=...)
    return a.pathname !== b.pathname && !looksLikeLogin(from);
  } catch {
    return false;
  }
}

function visibleText(html: string): { title: string; text: string } {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2000);
  return { title, text };
}

async function readHead(res: Response, max = 60_000): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let out = "";
  try {
    while (out.length < max) {
      const { done, value } = await reader.read();
      if (done) break;
      out += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return out;
}

export async function checkUrl(url: string): Promise<UrlCheck> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      const res = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
        cache: "no-store",
      });
      const code = res.status;

      if (code >= 300 && code < 400) {
        const loc = res.headers.get("location");
        res.body?.cancel().catch(() => {});
        if (!loc) return { url, status: "broken", http_status: code, reason: "Redirect without Location header" };
        const next = new URL(loc, current).toString();
        // Only a login wall if the redirect *introduces* a login marker (docs paths like /api/auth/scopes don't count).
        if (isLoginRedirect(current, next)) {
          return { url, status: "login_wall", http_status: code, final_url: next, reason: "Redirects to a sign-in page" };
        }
        current = next;
        continue;
      }

      if (code === 401 || code === 402) {
        res.body?.cancel().catch(() => {});
        return { url, status: "login_wall", http_status: code, final_url: current, reason: code === 401 ? "401 Unauthorized" : "402: requires an account/payment" };
      }
      if (code === 403 || code === 429) {
        res.body?.cancel().catch(() => {});
        return { url, status: "bot_blocked", http_status: code, final_url: current, reason: `${code}: blocks automated requests` };
      }
      if (code === 404 || code === 410 || code >= 500) {
        res.body?.cancel().catch(() => {});
        return { url, status: "broken", http_status: code, final_url: current, reason: `HTTP ${code}` };
      }
      if (code >= 200 && code < 300) {
        const ctype = res.headers.get("content-type") ?? "";
        if (!ctype.includes("html")) {
          res.body?.cancel().catch(() => {});
          return { url, status: "reachable_public", http_status: code, final_url: current, reason: `HTTP ${code} (${ctype.split(";")[0] || "non-HTML"})` };
        }
        const html = await readHead(res);
        const { title, text } = visibleText(html);
        if (BOT_MARKERS.test(title) || BOT_MARKERS.test(text.slice(0, 600))) {
          return { url, status: "bot_blocked", http_status: code, final_url: current, reason: "Bot-protection page" };
        }
        if (SOFT_404.test(title) || SOFT_404.test(text.slice(0, 300))) {
          return { url, status: "broken", http_status: code, final_url: current, reason: `Soft 404 (title: "${title.slice(0, 60)}")` };
        }
        if (looksLikeLogin(current) && /sign in|log in/i.test(title)) {
          return { url, status: "login_wall", http_status: code, final_url: current, reason: "Sign-in page" };
        }
        return { url, status: "reachable_public", http_status: code, final_url: current, reason: `HTTP ${code}` };
      }
      res.body?.cancel().catch(() => {});
      return { url, status: "broken", http_status: code, final_url: current, reason: `Unexpected HTTP ${code}` };
    }
    return { url, status: "broken", final_url: current, reason: `More than ${MAX_HOPS} redirects` };
  } catch (e) {
    const aborted = e instanceof Error && e.name === "AbortError";
    return { url, status: "broken", reason: aborted ? `Timed out after ${TIMEOUT_MS / 1000}s` : `Network error: ${e instanceof Error ? e.message : String(e)}` };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkUrls(urls: string[]): Promise<Map<string, UrlCheck>> {
  const unique = [...new Set(urls)];
  const results = new Map<string, UrlCheck>();
  let i = 0;
  async function worker() {
    while (i < unique.length) {
      const url = unique[i++];
      results.set(url, await checkUrl(url));
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, unique.length) }, worker));
  return results;
}

/** Apply Stage 4 to a guide: set source statuses, strip broken portal links, log a summary. */
export async function verifyGuide(guide: OAuthGuide, today = new Date().toISOString().slice(0, 10)) {
  const t0 = Date.now();
  const urls = [...guide.sources.map((s) => s.url), ...guide.steps.flatMap((s) => (s.portal_url ? [s.portal_url] : []))];
  const checks = await checkUrls(urls);

  const sources = guide.sources.map((s) => {
    const c = checks.get(s.url)!;
    return { ...s, status: c.status, ...(c.http_status ? { http_status: c.http_status } : {}) };
  });

  let stripped = 0;
  const steps = guide.steps.map((s) => {
    if (!s.portal_url) return s;
    const c = checks.get(s.portal_url)!;
    if (c.status !== "broken") return s;
    stripped++;
    const { portal_url, ...rest } = s;
    return {
      ...rest,
      instructions: `${s.instructions} (Note: the portal link ${portal_url} failed an automated check on ${today}: ${c.reason}. Find the page from the provider's developer docs.)`,
    };
  });

  const counts: Record<UrlStatus, number> = { reachable_public: 0, login_wall: 0, bot_blocked: 0, broken: 0, unchecked: 0 };
  for (const c of checks.values()) counts[c.status]++;
  const summary =
    `URL check ${today}: ${checks.size} unique links: ${counts.reachable_public} public, ${counts.login_wall} login wall, ` +
    `${counts.bot_blocked} bot-protected, ${counts.broken} broken` +
    (stripped ? `; removed ${stripped} broken portal link(s) from steps` : "");

  const tested_live = [...guide.verification_log.tested_live.filter((l) => !l.startsWith("URL check ")), summary];

  return {
    guide: { ...guide, sources, steps, verification_log: { ...guide.verification_log, tested_live } } as OAuthGuide,
    checks,
    summary,
    ms: Date.now() - t0,
  };
}
