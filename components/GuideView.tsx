import { Bot, ExternalLink, Lightbulb, User, Wrench, FileWarning, NotebookPen } from "lucide-react";
import type { OAuthGuide } from "@/lib/types";
import { NextActionBanner } from "./NextActionBanner";
import { TriageCallout } from "./TriageCallout";
import { Scorecard } from "./Scorecard";
import { VerificationDrawer } from "./VerificationDrawer";
import { EvidenceBadge, SeverityPill } from "./EvidenceBadge";
import { SourceRefs } from "./SourceRefs";
import { CopyButton } from "./CopyButton";
import { GuideTopBar } from "./GuideTopBar";

function SectionTitle({ children, id }: { children: React.ReactNode; id: string }) {
  return (
    <h2 id={id} className="mb-3 text-lg font-semibold tracking-tight">
      {children}
    </h2>
  );
}

export function GuideView({ guide }: { guide: OAuthGuide }) {
  return (
    <article className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
      <GuideTopBar guide={guide} />
      <NextActionBanner text={guide.next_action} />
      <TriageCallout ctx={guide.composio_context} />
      <Scorecard guide={guide} />

      {/* Agent vs human */}
      <section aria-labelledby="split">
        <SectionTitle id="split">Who does what</SectionTitle>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-bg p-4">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Bot className="size-4 text-accent" aria-hidden /> An agent can prepare</h3>
            <ul className="mt-2 space-y-1.5 text-sm text-muted">
              {guide.agent_vs_human.agent_can_prepare.map((x, i) => <li key={i}>• {x}</li>)}
            </ul>
          </div>
          <div className="rounded-xl border border-border bg-bg p-4">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold"><User className="size-4 text-warn" aria-hidden /> You must do</h3>
            <ul className="mt-2 space-y-1.5 text-sm text-muted">
              {guide.agent_vs_human.human_required.map((x, i) => <li key={i}>• {x}</li>)}
            </ul>
          </div>
        </div>
      </section>

      {/* Steps */}
      <section aria-labelledby="steps">
        <SectionTitle id="steps">Step-by-step playbook</SectionTitle>
        <ol className="space-y-3">
          {guide.steps.map((s) => (
            <li key={s.step_number} className="rounded-xl border border-border bg-bg p-4">
              <div className="flex flex-wrap items-start gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 font-mono text-xs font-semibold">{s.step_number}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{s.title}</h3>
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">
                      {s.actor === "human" ? <User className="size-3" aria-hidden /> : <Bot className="size-3" aria-hidden />}
                      {s.actor === "human" ? "You" : "Agent-assisted"}
                    </span>
                    <EvidenceBadge confidence={s.confidence} />
                    <SourceRefs ids={s.source_ids} sources={guide.sources} />
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.instructions}</p>
                  {s.portal_url ? (
                    <a href={s.portal_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex max-w-full items-center gap-1 text-sm font-medium text-accent hover:underline">
                      <span className="truncate">{s.portal_url.replace(/^https?:\/\//, "")}</span>
                      <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                    </a>
                  ) : null}
                  {s.gotcha ? (
                    <div className="mt-3 flex gap-2 rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-sm">
                      <Lightbulb className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
                      <p><span className="font-semibold text-warn">Gotcha: </span>{s.gotcha}</p>
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Artifact */}
      {guide.copyable_artifact ? (
        <section aria-labelledby="artifact">
          <SectionTitle id="artifact">{guide.copyable_artifact.title}</SectionTitle>
          <div className="overflow-hidden rounded-xl border border-border">
            <div className="flex items-center gap-2 border-b border-border bg-surface-2 px-3 py-2">
              <span className="font-mono text-xs uppercase text-subtle">{guide.copyable_artifact.language}</span>
              <EvidenceBadge confidence={guide.copyable_artifact.confidence} />
              <span className="ml-auto"><CopyButton text={guide.copyable_artifact.content} /></span>
            </div>
            <pre className="max-h-[28rem] overflow-auto bg-surface p-4 font-mono text-[13px] leading-relaxed"><code>{guide.copyable_artifact.content}</code></pre>
          </div>
        </section>
      ) : null}

      {/* Blockers */}
      {guide.blockers_and_workarounds.length ? (
        <section aria-labelledby="blockers">
          <SectionTitle id="blockers">Blockers &amp; workarounds</SectionTitle>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-bg">
            {guide.blockers_and_workarounds.map((b, i) => (
              <li key={i} className="p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <FileWarning className="size-4 text-subtle" aria-hidden />
                  <SeverityPill severity={b.severity} />
                  <span className="font-medium">{b.blocker}</span>
                  <EvidenceBadge confidence={b.confidence} className="ml-auto" />
                </div>
                <p className="mt-1.5 flex gap-1.5 pl-6 text-sm leading-relaxed text-muted">
                  <Wrench className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {b.workaround}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Field notes */}
      {guide.field_notes?.length ? (
        <section aria-labelledby="field-notes">
          <SectionTitle id="field-notes">Field notes: docs vs. reality</SectionTitle>
          <div className="space-y-3">
            {guide.field_notes.map((f, i) => (
              <div key={i} className="grid gap-3 rounded-xl border border-border bg-bg p-4 md:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Docs say</p>
                  <p className="mt-1 text-sm">{f.docs_say}</p>
                </div>
                <div>
                  <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-ok">
                    <NotebookPen className="size-3.5" aria-hidden /> Reality · {f.verified_on}
                  </p>
                  <p className="mt-1 text-sm">{f.reality}</p>
                  {f.evidence_path ? (
                    <a href={f.evidence_path} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-accent hover:underline">
                      Evidence
                    </a>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <VerificationDrawer guide={guide} />
    </article>
  );
}
