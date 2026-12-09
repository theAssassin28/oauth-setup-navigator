import type { Metadata } from "next";
import Link from "next/link";
import { EvidenceBadge, UrlStatusPill } from "@/components/EvidenceBadge";
import { DEFAULT_MODEL, DEFAULT_RESEARCH_MODEL } from "@/lib/gemini";

export const metadata: Metadata = { title: "About" };

const STAGES = [
  {
    n: 1,
    name: "Research",
    how: "Gemini with Google Search grounding, plain-text output",
    what:
      "Writes a brief under fixed headings (portal URL, scopes, review timelines, tier gates, caps, Composio managed-auth status, blockers). Each sentence carries the ids of the search results that back it, and anything not found is written as NOT FOUND. Google's grounding redirect URLs are resolved to real destinations; unresolvable ones are dropped.",
  },
  {
    n: 2,
    name: "Protocol probe",
    how: "Direct HTTP, no LLM",
    what:
      "Fetches /.well-known/openid-configuration and /.well-known/oauth-authorization-server on up to 6 candidate domains in parallel. A discovery document with an authorization_endpoint is treated as ground truth (endpoints, scopes, PKCE methods). Most SaaS APIs don't publish one, and that is reported as normal.",
  },
  {
    n: 3,
    name: "Structure",
    how: "Gemini JSON mode, no tools",
    what:
      "Converts the brief and probe data into the guide schema, then zod-validates it with one automatic repair retry. It's a separate call because Gemini can't combine Search grounding with JSON-schema output. The model can only cite sources by id: every URL in the sources list comes from search grounding, never from the model.",
  },
  {
    n: 4,
    name: "Verify",
    how: "Direct HTTP, no LLM",
    what:
      "Checks every source and portal URL, following up to 3 redirects manually to see where they land. Each link is classified as public, login wall, bot-protected, or broken (404/5xx/soft-404/timeout). Broken portal links are removed from steps, with a note.",
  },
];

export default function About() {
  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 py-12 sm:px-6">
      <header>
        <h1 className="font-display text-[34px] leading-[1.08] tracking-[-0.03em] sm:text-[44px]">About</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          AI agent builders usually start on an integration platform&apos;s managed OAuth apps (on Composio, Composio-managed auth). They need their own
          provider OAuth app when the platform has no managed app (bring your own OAuth), when they want their own branding on the consent screen, or when they need custom scopes, dedicated rate limits, or an
          enterprise instance. Then they have to register an app with the provider, and often get it reviewed before external users can connect.
        </p>
      </header>

      <section>
        <h2 className="text-lg font-semibold">Why it hurts</h2>
        <ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted">
          <li><strong className="text-fg">Hidden time variance.</strong> A GitHub OAuth App takes minutes with no review. Gmail with restricted scopes needs Google verification, a demo video and an annual CASA assessment, and Google says verification can take months.</li>
          <li><strong className="text-fg">Stale, scattered docs.</strong> Portals move, auth flows retire, pricing changes. X is now pay-per-usage, and Xero moved to plan-based connection caps.</li>
          <li><strong className="text-fg">Expensive switching.</strong> Moving a Composio toolkit from managed to your own app forces every user to reconnect and every trigger to be recreated, because tokens are bound to the client ID.</li>
          <li><strong className="text-fg">Unclear agent/human boundary.</strong> An agent can fetch endpoints and draft manifests. Logins, 2FA, admin approval, demo videos, billing and legal steps still need a person.</li>
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Scope</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Five deeply verified curated guides (GitHub, Slack, Gmail, Xero, X), each showing a different failure mode. There&apos;s a 100-app directory for search and
          on-demand generation, a live 4-stage research agent, and a published <Link href="/audit" className="text-accent hover:underline">accuracy audit</Link>{" "}
          comparing the agent against the curated guides. Out of scope: logged-in browser automation, completing provider approvals, paid provider accounts.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold">The live pipeline</h2>
        <ol className="mt-3 space-y-3">
          {STAGES.map((s) => (
            <li key={s.n} className="rounded-xl border border-border bg-bg p-4">
              <p className="flex flex-wrap items-baseline gap-2">
                <span className="font-mono text-xs text-subtle">0{s.n}</span>
                <span className="font-semibold">{s.name}</span>
                <span className="text-xs text-subtle">{s.how}</span>
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.what}</p>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-subtle">
          Default models: research <code className="font-mono">{DEFAULT_RESEARCH_MODEL}</code>, structure <code className="font-mono">{DEFAULT_MODEL}</code> (GEMINI_RESEARCH_MODEL / GEMINI_MODEL). Live guides are cached for 7 days, and live generation is limited to 15 runs per IP per hour.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Evidence taxonomy</h2>
        <ul className="mt-3 space-y-2 text-sm">
          <li className="flex flex-wrap items-center gap-2"><EvidenceBadge confidence="tested_live" /> <span className="text-muted">Observed by a live HTTP request (discovery documents, URL reachability).</span></li>
          <li className="flex flex-wrap items-center gap-2"><EvidenceBadge confidence="official_docs" /> <span className="text-muted">Stated in the provider&apos;s or Composio&apos;s own documentation.</span></li>
          <li className="flex flex-wrap items-center gap-2"><EvidenceBadge confidence="community" /> <span className="text-muted">Blogs, forums, Q&amp;A: useful leads, not ground truth.</span></li>
          <li className="flex flex-wrap items-center gap-2"><EvidenceBadge confidence="unverified" /> <span className="text-muted">Couldn&apos;t confirm. Shown as unknown rather than guessed.</span></li>
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          <UrlStatusPill status="reachable_public" /> <UrlStatusPill status="login_wall" /> <UrlStatusPill status="bot_blocked" /> <UrlStatusPill status="broken" />
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Limitations</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
          <li>Bot-protected portals can&apos;t be verified automatically and are labelled as such.</li>
          <li>No logged-in automation, so post-login UI steps rely on official docs and manual field notes.</li>
          <li>Pricing and review queues change often. Every guide shows its verification date.</li>
          <li>Google Search grounding on Gemini 3+ models needs a paid API tier, and search volume costs money. 7-day caching and rate limits keep that bounded.</li>
          <li>Live guides are only as good as what search surfaces. The audit page measures how often that matches curated ground truth.</li>
        </ul>
      </section>
    </div>
  );
}
