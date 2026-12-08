import type { OAuthGuide, Difficulty } from "./types";
import type { AuditField, AuditResult } from "./auditSchema";

/**
 * Deterministic live-vs-curated comparison. No LLM judge: every result records the rule that
 * produced it, so a reviewer can disagree with the rule rather than with a black box.
 */

/** Key facts a correct guide must mention, hand-picked from each curated guide's sources. */
export const KEY_FACTS: Record<string, { caps: { label: string; re: RegExp }[]; blocker: { label: string; re: RegExp } }> = {
  github: {
    caps: [
      { label: "5,000 requests/hour per user token", re: /5,?000\s*(requests|req|calls)?\s*(\/|per)\s*h/i },
      { label: "10 tokens per user/app/scope combination", re: /10\s+(new\s+)?tokens/i },
    ],
    blocker: { label: "Org OAuth app access restrictions / owner approval", re: /(organi[sz]ation|org)\b[^.]{0,80}(restrict|approv|polic)/i },
  },
  slack: {
    caps: [
      { label: "Non-Marketplace history limit: 1 request/min", re: /1\s*(request|req)s?\s*(\/|per)\s*min/i },
      { label: "Marketplace needs 10+ active workspaces", re: /10\s*\+?\s*(or more\s*)?(active\s*)?workspaces/i },
    ],
    blocker: { label: "Marketplace review / non-Marketplace rate limits", re: /(marketplace|rate.?limit)/i },
  },
  gmail: {
    caps: [
      { label: "100-user cap for unverified apps", re: /100\s*(new\s*)?(test\s*)?users/i },
      { label: "7-day token expiry in Testing", re: /(7|seven)[\s-]*days?/i },
    ],
    blocker: { label: "Restricted scopes need verification + CASA", re: /(CASA|security assessment)/i },
  },
  xero: {
    caps: [
      { label: "Starter plan: 5 connections", re: /\b5\s*(connected\s*)?(connections|organi[sz]ations|orgs|tenants)/i },
      { label: "60 calls/minute per connection", re: /60\s*(calls|requests)\s*(\/|per)\s*min/i },
    ],
    blocker: { label: "Connection cap / certification to scale", re: /(cap|limit)[^.]{0,60}(connection|organi[sz]ation)|(connection|organi[sz]ation)s?\b[^.]{0,60}(cap|limit)|certif/i },
  },
  x: {
    caps: [
      { label: "Post read $0.005", re: /\$?0\.005/ },
      { label: "3M post reads per billing cycle", re: /3\s*(M|million)\s*(post\s*)?reads?/i },
    ],
    blocker: { label: "Pay-per-use credits required", re: /(credit|pay[\s-]*per[\s-]*use|pay[\s-]*per[\s-]*usage|paid)/i },
  },
};

const ORDER: Difficulty[] = ["Easy", "Medium", "Hard", "Gated"];

function fullText(g: OAuthGuide): string {
  return JSON.stringify({
    m: g.summary_metrics,
    s: g.steps.map((s) => [s.instructions, s.gotcha]),
    b: g.blockers_and_workarounds,
    c: g.composio_context.triage_recommendation,
    n: g.next_action,
  });
}

const managedLabel = (v: boolean | "unknown") => (v === "unknown" ? "unknown" : v ? "yes" : "no");

/** Numbers, money amounts and wait-ish keywords, normalised for overlap scoring. */
export function signalTokens(s: string): Set<string> {
  const t = s.toLowerCase().replace(/,(?=\d{3})/g, "");
  const out = new Set<string>();
  for (const m of t.matchAll(/\$?\d+(\.\d+)?\s*(m\b|million|k\b)?/g)) out.add(m[0].replace(/\s+/g, ""));
  for (const w of ["none", "no review", "instant", "minutes", "days", "weeks", "months", "free", "paid", "credits", "certification", "verification", "marketplace", "casa", "subscription", "pay-per"]) {
    if (t.includes(w)) out.add(w);
  }
  return out;
}

function overlap(curated: string, live: string): { result: AuditResult; detail: string } {
  const a = signalTokens(curated);
  const b = signalTokens(live);
  if (!a.size) return { result: "partial", detail: "no comparable signals in curated value" };
  const hit = [...a].filter((x) => b.has(x));
  const ratio = hit.length / a.size;
  const result: AuditResult = ratio >= 0.6 ? "match" : ratio >= 0.25 ? "partial" : "mismatch";
  return { result, detail: `${hit.length}/${a.size} curated signals present${hit.length ? ` (${hit.slice(0, 6).join(", ")})` : ""}` };
}

const WAIT_BUCKETS = ["none", "minutes/hours", "days", "weeks", "months"] as const;
export function waitBucket(s: string): number {
  const t = s.toLowerCase();
  if (/month/.test(t)) return 4;
  if (/week/.test(t)) return 3;
  if (/\bdays?\b|business day/.test(t)) return 2;
  if (/minute|hour|instant|immediate/.test(t)) return 1;
  if (/\b(none|no review|no approval|no wait)\b/.test(t)) return 0;
  return -1;
}

function metricField(
  field: "approval_wait" | "cost_or_tier_gate",
  curated: OAuthGuide,
  live: OAuthGuide,
): Omit<AuditField, "note"> {
  const c = curated.summary_metrics[field];
  const l = live.summary_metrics[field];
  if (l.confidence === "unverified" || /not (documented|found)/i.test(l.value)) {
    return { field, curated_value: c.value, live_value: l.value, result: "live_unverified", method: "live metric marked unverified / not documented" };
  }
  if (field === "approval_wait") {
    // Compare the longest wait each side names: none < minutes < days < weeks < months.
    const cb = waitBucket(c.value);
    const lb = waitBucket(l.value);
    if (cb >= 0 && lb >= 0) {
      const d = Math.abs(cb - lb);
      return {
        field,
        curated_value: c.value,
        live_value: l.value,
        result: d === 0 ? "match" : d === 1 ? "partial" : "mismatch",
        method: `longest-wait bucket: curated ${WAIT_BUCKETS[cb]} vs live ${WAIT_BUCKETS[lb]} (same = match, adjacent = partial)`,
      };
    }
  }
  const o = overlap(c.value, l.value);
  return { field, curated_value: c.value, live_value: l.value, result: o.result, method: `signal-token overlap: ${o.detail}` };
}

export function compareGuides(curated: OAuthGuide, live: OAuthGuide): Omit<AuditField, "note">[] {
  const fields: Omit<AuditField, "note">[] = [];
  const facts = KEY_FACTS[curated.slug];
  const text = fullText(live);

  // managed auth
  const cm = curated.composio_context.managed_auth_available;
  const lm = live.composio_context.managed_auth_available;
  fields.push({
    field: "managed_auth_status",
    curated_value: managedLabel(cm),
    live_value: managedLabel(lm),
    result: lm === "unknown" ? "live_unverified" : cm === lm ? "match" : "mismatch",
    method: "exact match; live 'unknown' counts as unverified",
  });

  // difficulty
  const cd = curated.summary_metrics.difficulty;
  const ld = live.summary_metrics.difficulty;
  const dist = Math.abs(ORDER.indexOf(cd) - ORDER.indexOf(ld));
  fields.push({
    field: "difficulty",
    curated_value: cd,
    live_value: ld,
    result: dist === 0 ? "match" : dist === 1 ? "partial" : "mismatch",
    method: "exact = match; adjacent level (Easy/Medium/Hard/Gated) = partial",
  });

  fields.push(metricField("approval_wait", curated, live));
  fields.push(metricField("cost_or_tier_gate", curated, live));

  // key caps
  if (facts) {
    const found = facts.caps.filter((c) => c.re.test(text));
    fields.push({
      field: "key_caps",
      curated_value: facts.caps.map((c) => c.label).join("; "),
      live_value: found.length ? `Mentions: ${found.map((c) => c.label).join("; ")}` : "Neither cap mentioned",
      result: found.length === facts.caps.length ? "match" : found.length ? "partial" : "mismatch",
      method: "regex search for each curated key cap across live metrics, steps and blockers",
    });

    const topLive = live.blockers_and_workarounds.find((b) => b.severity === "high") ?? live.blockers_and_workarounds[0];
    const blockerText = JSON.stringify(live.blockers_and_workarounds);
    const inTop = topLive ? facts.blocker.re.test(`${topLive.blocker} ${topLive.workaround}`) : false;
    const anywhere = facts.blocker.re.test(blockerText);
    fields.push({
      field: "main_blocker",
      curated_value: facts.blocker.label,
      live_value: topLive ? topLive.blocker : "No blockers listed",
      result: !topLive ? "live_unverified" : inTop ? "match" : anywhere ? "partial" : "mismatch",
      method: "curated main blocker found in live top-severity blocker = match; elsewhere in blockers = partial",
    });
  }

  // portal reachability
  const curatedPortal = curated.steps.find((s) => s.portal_url)?.portal_url;
  const livePortals = live.steps.filter((s) => s.portal_url).map((s) => s.portal_url!);
  const removedNotes = live.steps.filter((s) => /portal link .* failed an automated check/.test(s.instructions)).length;
  const host = (u?: string) => {
    try {
      return u ? new URL(u).hostname.replace(/^www\./, "") : "";
    } catch {
      return "";
    }
  };
  const curatedHosts = new Set(curated.steps.map((s) => host(s.portal_url)).filter(Boolean));
  if (!livePortals.length) {
    fields.push({
      field: "portal_url_reachability",
      curated_value: curatedPortal ?? "(none)",
      live_value: removedNotes ? `${removedNotes} portal link(s) failed verification and were removed` : "No portal URL given",
      result: removedNotes ? "mismatch" : "live_unverified",
      method: "live portal URLs that survived Stage 4; host compared with curated portal hosts",
    });
  } else {
    const sameHost = livePortals.some((u) => curatedHosts.has(host(u)));
    fields.push({
      field: "portal_url_reachability",
      curated_value: curatedPortal ?? "(none)",
      live_value: livePortals.slice(0, 2).join(", ") + (removedNotes ? ` (+${removedNotes} removed as broken)` : ""),
      result: sameHost && !removedNotes ? "match" : sameHost || !removedNotes ? "partial" : "mismatch",
      method: "match = reachable portal on a curated portal host and none broken; partial = one of the two",
    });
  }

  return fields;
}

export function score(fields: { result: AuditResult }[]) {
  const c = { match: 0, partial: 0, mismatch: 0, live_unverified: 0 };
  for (const f of fields) c[f.result]++;
  const total = fields.length || 1;
  return { ...c, agreement_score: Number(((c.match + 0.5 * c.partial) / total).toFixed(3)) };
}

export const SCORING_TEXT =
  "Agreement = (match + 0.5 × partial) / all fields. 'Live unverified' counts as disagreement: an agent that says 'unknown' is honest but not yet useful. Text fields use deterministic token/regex rules (shown per row), not an LLM judge.";
