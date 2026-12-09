"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Search } from "lucide-react";
import type { ShowcaseRun } from "@/lib/types";
import { URL_STATUS_LABEL } from "@/lib/markdownExport";
import { EvidenceBadge } from "./EvidenceBadge";
import { NextActionBanner } from "./NextActionBanner";
import { TriageCallout } from "./TriageCallout";
import { Scorecard } from "./Scorecard";

export interface WalkthroughGap {
  label: string;
  curated: string;
  agent: string;
}

type Kind = "you" | "ai" | "http" | "result";
const KIND_LABEL: Record<Kind, string> = { you: "You", ai: "AI · Gemini", http: "Plain HTTP", result: "Result" };

const sec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

/** A framed "screen" so sample UI reads as a picture of the product, not as live controls. */
function Screen({ children, caption }: { children: React.ReactNode; caption: string }) {
  return (
    <figure className="border border-border bg-surface">
      <figcaption className="eyebrow border-b border-border px-4 py-3">{caption}</figcaption>
      <div className="p-4 sm:p-6">{children}</div>
    </figure>
  );
}

function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-border text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
          <dt className="text-subtle">{k}</dt>
          <dd className="min-w-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Walkthrough({ run, gaps, matched, total }: { run: ShowcaseRun; gaps: WalkthroughGap[]; matched: number; total: number }) {
  const { guide: g, trace: t } = run;

  const steps: { kind: Kind; title: string; body: string; screen: React.ReactNode }[] = [
    {
      kind: "you",
      title: "Type the app you want your agent to connect to.",
      body: "A developer building on Composio types an app name or website. Five apps have hand-verified guides that open instantly; anything else runs the live agent. This walkthrough replays a recorded agent run for Gmail, so you can compare it with Gmail's hand-verified guide.",
      screen: (
        <Screen caption="Home · search">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="flex h-12 flex-1 items-center gap-3 rounded-full border border-fg bg-bg px-4 text-[15px]">
              <Search className="size-4 text-subtle" aria-hidden /> Gmail<span className="h-5 w-px animate-pulse bg-fg" aria-hidden />
            </div>
            <span className="btn-primary h-12 justify-center">Generate live guide <ArrowRight className="size-4" aria-hidden /></span>
          </div>
          <p className="mt-4 text-sm text-muted">Rate limited to 15 live runs per hour per IP. A live guide is cached for 7 days, so repeat lookups cost nothing.</p>
        </Screen>
      ),
    },
    {
      kind: "ai",
      title: "Research: Gemini searches the official docs.",
      body: "Stage 1 is the first of two AI calls. Gemini runs Google searches and writes a plain-text brief under fixed headings. Every source URL comes from Google's grounding metadata, never from the model's memory.",
      screen: (
        <Screen caption={`Stage 1 · research · ${sec(t.research.ms)}`}>
          <Rows
            rows={[
              ["Model", <code key="m" className="font-mono">{t.models.research}</code>],
              ["Searches", t.research.queries.length ? t.research.queries.join(" · ") : `${t.research.query_count} Google searches`],
              ["Grounding", `${t.research.grounding_chunks} results resolved to ${t.research.sources_found} real URLs`],
              ["Brief headings", "Official domain, developer portal, scopes, review timelines, paid gates, caps, Composio status, blockers, unconfirmed items"],
            ]}
          />
        </Screen>
      ),
    },
    {
      kind: "http",
      title: "Probe: check what the provider publishes about itself.",
      body: "Stage 2 makes no AI call. It requests the provider's OAuth discovery documents and Composio's toolkit page directly. What it finds here is treated as ground truth and overrides the brief.",
      screen: (
        <Screen caption={`Stage 2 · probe · ${sec(Math.max(t.probe.ms, t.composio.ms))}`}>
          <Rows
            rows={[
              ["Domains tried", <span key="d" className="font-mono text-[13px]">{t.probe.domains_tried.join(", ")}</span>],
              ["Discovery doc", t.probe.found ? <span key="u" className="font-mono text-[13px]">{t.probe.discovery_url}</span> : "None found"],
              ["Composio", `${t.composio.toolkit_slug ?? "gmail"} toolkit: managed OAuth ${t.composio.managed === true ? "available" : t.composio.managed === false ? "not available" : "not stated"}`],
            ]}
          />
        </Screen>
      ),
    },
    {
      kind: "ai",
      title: "Structure: turn the brief into a checked guide.",
      body: "Stage 3 is the second AI call. Gemini fills a fixed JSON schema in JSON mode, and zod validates it. If it fails, one repair attempt runs. The model can only cite sources by id, and any claim with no source drops to Unverified.",
      screen: (
        <Screen caption={`Stage 3 · structure · ${sec(t.structure.ms)}`}>
          <pre className="overflow-x-auto font-mono text-[12px] leading-relaxed text-muted">{`{
  "difficulty": "${g.summary_metrics.difficulty}",
  "approval_wait": { "value": "${g.summary_metrics.approval_wait.value}",
                     "confidence": "${g.summary_metrics.approval_wait.confidence}",
                     "source_ids": ${JSON.stringify(g.summary_metrics.approval_wait.source_ids ?? [])} },
  "managed_auth_available": ${JSON.stringify(g.composio_context.managed_auth_available)},
  "steps": [ ${g.steps.length} steps … ]
}`}</pre>
          <p className="mt-4 text-sm text-muted">
            {t.structure.repaired ? "Valid after one repair." : "Valid on the first attempt."} {t.structure.sources_kept} cited sources kept.
          </p>
        </Screen>
      ),
    },
    {
      kind: "http",
      title: "Verify: open every link before showing it.",
      body: "Stage 4 is plain HTTP again. Each source and portal link is fetched, with redirects followed. Login walls and bot protection are labelled, soft-404 pages are caught, and broken portal links are removed from the steps.",
      screen: (
        <Screen caption={`Stage 4 · verify · ${sec(t.verify.ms)}`}>
          <ul className="divide-y divide-border">
            {t.verify.checks.slice(0, 6).map((c) => (
              <li key={c.url} className="flex items-baseline gap-3 py-2">
                <span className={`w-20 shrink-0 font-mono text-[11px] uppercase tracking-wider ${c.status === "reachable_public" ? "text-ok" : c.status === "broken" ? "text-danger" : "text-subtle"}`}>
                  {URL_STATUS_LABEL[c.status]}
                </span>
                <span className="min-w-0 font-mono text-[12px] text-muted">{c.url}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">{t.verify.summary}</p>
        </Screen>
      ),
    },
    {
      kind: "result",
      title: "The answer comes first, the steps after.",
      body: "The guide opens with what to do first and whether you need your own OAuth app yet, then a scorecard. Every number carries an evidence label: tested live, official docs, community, or unverified.",
      screen: (
        <div className="space-y-4">
          <NextActionBanner text={g.next_action} />
          <TriageCallout ctx={g.composio_context} />
          <Scorecard guide={g} />
        </div>
      ),
    },
    {
      kind: "result",
      title: "Then it shows what it can't be trusted on.",
      body: `The same app has a hand-verified guide, so the agent's answer is scored against it: ${matched} of ${total} fields match. The gaps below are why the other four guides are curated, and why every claim shows its evidence.`,
      screen: (
        <Screen caption="Audit · agent vs hand-verified">
          <ul className="divide-y divide-border">
            {gaps.map((x) => (
              <li key={x.label} className="grid gap-1 py-3 text-sm sm:grid-cols-[8rem_1fr] sm:gap-4">
                <span className="font-medium">{x.label}</span>
                <span className="text-muted">
                  <span className="text-fg">Curated:</span> {x.curated}
                  <br />
                  <span className="text-fg">Agent:</span> {x.agent}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <EvidenceBadge confidence="tested_live" />
            <EvidenceBadge confidence="official_docs" />
            <EvidenceBadge confidence="community" />
            <EvidenceBadge confidence="unverified" />
          </div>
        </Screen>
      ),
    },
  ];

  const [i, setI] = useState(0);
  const last = steps.length - 1;
  const go = useCallback((n: number) => setI(Math.max(0, Math.min(last, n))), [last]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowRight") go(i + 1);
      if (e.key === "ArrowLeft") go(i - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, go]);

  const s = steps[i];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="eyebrow">Sample walkthrough · recorded Gmail run · no AI calls</p>
        <p className="font-mono text-xs tabular-nums text-subtle" aria-live="polite">
          {i + 1} / {steps.length}
        </p>
      </div>

      <ol className="mt-4 grid gap-1" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Walkthrough steps">
        {steps.map((x, n) => (
          <li key={n}>
            <button
              type="button"
              onClick={() => go(n)}
              aria-label={`Step ${n + 1}: ${x.title}`}
              aria-current={n === i ? "step" : undefined}
              className="block w-full py-3"
            >
              <span className={`block h-0.5 transition-colors duration-200 ${n <= i ? "bg-fg" : "bg-border"}`} />
            </button>
          </li>
        ))}
      </ol>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <span className={`size-1.5 rounded-full ${s.kind === "ai" ? "bg-ok" : s.kind === "http" ? "bg-subtle" : "bg-fg"}`} aria-hidden />
            {KIND_LABEL[s.kind]}
          </p>
          <h1 className="section-head mt-4">{s.title}</h1>
          <p className="mt-4 max-w-[60ch] text-[16px] leading-relaxed text-muted">{s.body}</p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => go(i - 1)} disabled={i === 0} className="btn-secondary">
              <ArrowLeft className="size-4" aria-hidden /> Back
            </button>
            {i < last ? (
              <button type="button" onClick={() => go(i + 1)} className="btn-primary">
                Next <ArrowRight className="size-4" aria-hidden />
              </button>
            ) : (
              <Link href="/live/gmail" className="btn-primary">
                <Check className="size-4" aria-hidden /> See the full live run
              </Link>
            )}
          </div>
          <p className="mt-4 hidden text-xs text-subtle sm:block">Use ← → to move between steps.</p>
          {i === last ? (
            <p className="mt-4 text-sm text-muted">
              Or <Link href="/" className="text-fg underline underline-offset-4">try your own app</Link>.
            </p>
          ) : null}
        </div>

        <div key={i} className="min-w-0 animate-[wt-in_220ms_cubic-bezier(.2,.7,.3,1)]">
          {s.screen}
        </div>
      </div>
    </div>
  );
}
