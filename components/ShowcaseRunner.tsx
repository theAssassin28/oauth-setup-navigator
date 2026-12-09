"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Play, RefreshCw, X } from "lucide-react";
import { useGeneration, type StageKey } from "@/lib/useGeneration";
import type { RunTrace, ShowcaseRun, UrlStatus } from "@/lib/types";
import { URL_STATUS_LABEL } from "@/lib/markdownExport";
import { GuideView } from "./GuideView";

type Kind = "ai" | "http";
const STAGES: { key: StageKey; label: string; kind: Kind; what: string }[] = [
  { key: "research", label: "Research", kind: "ai", what: "Gemini with Google Search grounding, plain-text brief" },
  { key: "probe", label: "Probe", kind: "http", what: ".well-known discovery + Composio toolkit page" },
  { key: "structure", label: "Structure", kind: "ai", what: "Gemini JSON mode, validated with zod" },
  { key: "verify", label: "Verify", kind: "http", what: "Reachability and soft-404 check on every link" },
];

const sec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const stageMs = (t: RunTrace, k: StageKey) => (k === "probe" ? Math.max(t.probe.ms, t.composio.ms) : t[k].ms);

function StageDetail({ k, t }: { k: StageKey; t: RunTrace }) {
  const row = (label: string, value: React.ReactNode) => (
    <div className="grid grid-cols-[8.5rem_1fr] gap-3 py-1.5">
      <dt className="text-subtle">{label}</dt>
      <dd className="min-w-0">{value}</dd>
    </div>
  );
  if (k === "research")
    return (
      <dl className="divide-y divide-border">
        {row("Model", <code className="font-mono">{t.models.research}</code>)}
        {row("Searches run", t.research.queries.length ? (
          <ul className="space-y-0.5">{t.research.queries.map((q) => <li key={q} className="font-mono">{q}</li>)}</ul>
        ) : `${t.research.query_count} (query text not kept for this recording)`)}
        {row("Grounding", `${t.research.grounding_chunks} chunks → ${t.research.sources_found} real URLs`)}
        {t.research.brief_excerpt ? row("Brief (excerpt)", <pre className="max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[12px] text-muted">{t.research.brief_excerpt}</pre>) : null}
      </dl>
    );
  if (k === "probe")
    return (
      <dl className="divide-y divide-border">
        {row("Domains probed", <span className="font-mono">{t.probe.domains_tried.join(", ") || "none"}</span>)}
        {row("Discovery doc", t.probe.found ? <span className="font-mono">{t.probe.discovery_url}</span> : "Not found (normal for many SaaS APIs)")}
        {row("Composio page", t.composio.found ? (
          <span><span className="font-mono">{t.composio.page_url}</span> · managed OAuth <strong className="text-fg">{t.composio.managed === "unknown" ? "not stated" : t.composio.managed ? "available" : "not available"}</strong></span>
        ) : "No toolkit page found")}
      </dl>
    );
  if (k === "structure")
    return (
      <dl className="divide-y divide-border">
        {row("Model", <code className="font-mono">{t.models.structure}</code>)}
        {row("Schema", t.structure.repaired ? "Valid after one repair retry" : "Valid on first attempt")}
        {row("Sources", `${t.structure.sources_offered ? `${t.structure.sources_offered} offered, ` : ""}${t.structure.sources_kept} cited and kept`)}
      </dl>
    );
  return (
    <div>
      <p className="py-1.5 text-muted">{t.verify.summary}</p>
      <ul className="divide-y divide-border">
        {t.verify.checks.map((c) => (
          <li key={c.url} className="flex items-baseline gap-3 py-1.5">
            <span className={`shrink-0 font-mono text-[11px] uppercase tracking-wider ${tone(c.status)}`}>{URL_STATUS_LABEL[c.status]}</span>
            <span className="min-w-0 font-mono text-[12px] text-muted">{c.url}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function tone(s: UrlStatus) {
  return s === "reachable_public" ? "text-ok" : s === "broken" ? "text-danger" : s === "unchecked" ? "text-subtle" : "text-warn";
}

type RowState = "pending" | "running" | "done" | "error";

export function ShowcaseRunner({ recorded, latest }: { recorded: ShowcaseRun; latest: ShowcaseRun | null }) {
  const saved = latest ?? recorded;
  const [replayAt, setReplayAt] = useState(STAGES.length); // index of the stage being replayed; length = finished
  const [open, setOpen] = useState<StageKey | null>("research");
  const { state, start } = useGeneration();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A finished live run (this session) replaces the saved one on screen.
  const fresh = !state.running && state.guide && state.trace ? { guide: state.guide, trace: state.trace } : null;
  const run: ShowcaseRun = fresh ?? saved;
  const source: "recorded" | "latest" | "fresh" = fresh ? "fresh" : latest ? "latest" : "recorded";


  const replay = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return setReplayAt(STAGES.length);
    // Real durations compressed 12x, so the order and relative cost stay visible.
    const step = (i: number) => {
      setReplayAt(i);
      if (i >= STAGES.length) return;
      timer.current = setTimeout(() => step(i + 1), Math.max(350, stageMs(run.trace, STAGES[i].key) / 12));
    };
    step(0);
  }, [run.trace]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const live = state.running; // after a failed run the list goes back to the saved recording
  const rowState = (i: number, k: StageKey): RowState => {
    if (live) {
      const s = state.stages[k].status;
      return s;
    }
    return i < replayAt ? "done" : i === replayAt ? "running" : "pending";
  };

  const total = useMemo(() => STAGES.reduce((n, s) => n + stageMs(run.trace, s.key), 0), [run.trace]);
  const recordedDate = run.trace.recorded_at.slice(0, 16).replace("T", " ");

  return (
    <div>
      <section className="border-b border-border">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
          <p className="eyebrow">Agent run · scored against the hand-verified guide</p>
          <h1 className="display mt-4 max-w-3xl">Watch the agent build Gmail’s guide.</h1>
          <p className="mt-4 max-w-[65ch] text-[17px] leading-relaxed text-muted">
            Gmail also has a hand-verified guide, so this is where the agent is checked against ground truth. A recorded run of the real pipeline: two
            Gemini calls and two plain HTTP stages, with every input and output kept so you can check each claim.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => start("Gmail", true, true)} disabled={state.running} className="btn-primary">
              {state.running ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
              {state.running ? `Running live… ${sec(state.elapsedMs)}` : "Re-run live"}
            </button>
            <button type="button" onClick={replay} disabled={state.running} className="btn-secondary">
              <Play className="size-4" aria-hidden /> Replay recording
            </button>
            <span className="text-xs text-subtle">Uses Gemini quota · about 50s</span>
          </div>
          {state.error ? (
            <p role="alert" className="mt-4 max-w-[65ch] border-l-2 border-danger pl-3 text-sm text-danger">
              {state.error} Showing the {source === "recorded" ? "recorded" : "last saved"} run instead.
            </p>
          ) : null}
          {fresh && state.notice ? (
            <p role="status" className="mt-4 max-w-[65ch] border-l-2 border-warn pl-3 text-sm text-muted">
              {state.notice}
            </p>
          ) : null}
        </div>
      </section>

      <section className="border-b border-border" aria-labelledby="backend">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="backend" className="section-head">What the backend did</h2>
              <p className="mt-2 text-sm text-muted">
                {source === "fresh" ? "Run you just started" : source === "latest" ? "Last live re-run" : run.trace.origin === "reconstructed" ? "Recorded run (rebuilt from the audit log)" : "Recorded run"} ·{" "}
                {recordedDate} UTC
              </p>
            </div>
            <dl className="grid grid-cols-3 gap-6 sm:gap-8 sm:text-right">
              <div><dt className="eyebrow">Total</dt><dd className="stat">{sec(run.trace.total_ms || total)}</dd></div>
              <div><dt className="eyebrow">AI calls</dt><dd className="stat">{(run.trace.research.attempts ?? 1) + 1 + (run.trace.structure.repaired ? 1 : 0)}</dd></div>
              <div><dt className="eyebrow">Links checked</dt><dd className="stat">{run.trace.verify.checks.length}</dd></div>
            </dl>
          </div>

          <ol className="mt-8 border-t border-border">
            {STAGES.map((s, i) => {
              const st = rowState(i, s.key);
              const isOpen = open === s.key && st !== "pending" && st !== "running";
              const message = live ? state.stages[s.key].message : undefined;
              const ms = live ? state.stages[s.key].ms : stageMs(run.trace, s.key);
              return (
                <li key={s.key} className="border-b border-border">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : s.key)}
                    className="grid w-full grid-cols-[2rem_1fr_auto] items-center gap-3 py-4 text-left sm:grid-cols-[2rem_9rem_1fr_auto_auto]"
                  >
                    <span className={`grid size-6 place-items-center rounded-full border ${st === "done" ? "border-fg bg-fg text-bg" : st === "error" ? "border-danger text-danger" : "border-border text-subtle"}`}>
                      {st === "done" ? <Check className="size-3.5" aria-hidden /> : st === "running" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : st === "error" ? <X className="size-3.5" aria-hidden /> : <span className="text-[11px]">{i + 1}</span>}
                    </span>
                    <span className="font-medium">
                      {s.label}
                      <span className={`ml-2 align-middle font-mono text-[10px] uppercase tracking-[0.12em] ${s.kind === "ai" ? "text-fg" : "text-subtle"}`}>{s.kind === "ai" ? "AI" : "HTTP"}</span>
                    </span>
                    <span className="col-span-3 row-start-2 text-sm text-muted sm:col-span-1 sm:row-start-auto">{message ?? s.what}</span>
                    <span className="font-mono text-sm tabular-nums text-muted">{st === "done" && ms !== undefined ? sec(ms) : st === "running" ? "…" : ""}</span>
                    <ChevronDown className={`hidden size-4 text-subtle transition-transform duration-200 sm:block ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                  </button>
                  {isOpen ? (
                    <div className="pb-5 pl-11 text-[13px]">
                      <StageDetail k={s.key} t={run.trace} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <div className="border-b border-border">
        <div className="mx-auto max-w-5xl px-4 pt-12 sm:px-6">
          <h2 className="section-head">The guide it produced</h2>
          <p className="mt-2 text-sm text-muted">Unedited agent output. Evidence labels come from the sources above.</p>
        </div>
        <GuideView guide={run.guide} showTopBar={false} />
      </div>
    </div>
  );
}
