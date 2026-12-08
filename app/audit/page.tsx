import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, CircleDot, XCircle, HelpCircle, Terminal } from "lucide-react";
import auditJson from "@/data/audit.json";
import { AuditReportSchema, AUDIT_FIELDS, AUDIT_FIELD_LABEL, type AuditResult } from "@/lib/auditSchema";
import { KEY_FACTS, SCORING_TEXT } from "@/lib/auditCompare";
import { getCuratedGuides } from "@/lib/guideStore";

export const metadata: Metadata = { title: "Accuracy audit" };

const RESULT: Record<AuditResult, { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
  match: { label: "Match", cls: "bg-ok-soft text-ok border-ok/25", Icon: CheckCircle2 },
  partial: { label: "Partial", cls: "bg-warn-soft text-warn border-warn/25", Icon: CircleDot },
  mismatch: { label: "Mismatch", cls: "bg-danger-soft text-danger border-danger/25", Icon: XCircle },
  live_unverified: { label: "Live unverified", cls: "bg-neutral-soft text-neutral border-border-strong", Icon: HelpCircle },
};

function ResultPill({ r }: { r: AuditResult }) {
  const { label, cls, Icon } = RESULT[r];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${cls}`}>
      <Icon className="size-3" aria-hidden /> {label}
    </span>
  );
}

function Methodology() {
  return (
    <section className="rounded-xl border border-border bg-surface p-5 text-sm leading-relaxed text-muted">
      <h2 className="text-base font-semibold text-fg">Method</h2>
      <p className="mt-2">
        <code className="font-mono text-xs">scripts/audit.ts</code> runs the full live pipeline with <code className="font-mono text-xs">force: true</code> on each
        curated app, using the same input a user would type. The pipeline never reads curated data. Each live guide is then compared with the curated guide on seven
        fields: {AUDIT_FIELDS.map((f) => AUDIT_FIELD_LABEL[f]).join(", ")}.
      </p>
      <p className="mt-2">{SCORING_TEXT}</p>
      <p className="mt-2">Raw live outputs are saved in <code className="font-mono text-xs">data/audit-live/</code> so any row can be checked by hand. The Note column is for manual review.</p>
    </section>
  );
}

export default function AuditPage() {
  const parsed = AuditReportSchema.safeParse(auditJson);
  const report = parsed.success ? parsed.data : null;
  const curated = getCuratedGuides();

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Accuracy audit</h1>
        <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-muted">
          How often does the live research agent agree with the{" "}
          <Link href="/" className="text-accent hover:underline">five hand-verified guides</Link>? This page shows where the agent can be trusted and where
          human curation still matters.
        </p>
      </header>

      {!report || report.status === "not_run" ? (
        <>
          <section className="rounded-xl border border-dashed border-border-strong p-6">
            <p className="flex items-center gap-2 font-semibold"><Terminal className="size-4" aria-hidden /> Audit not run yet</p>
            <p className="mt-2 text-sm text-muted">{report?.status === "not_run" ? report.reason : "data/audit.json is missing or invalid."}</p>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-surface-2 p-3 font-mono text-xs">npx tsx scripts/audit.ts</pre>
          </section>
          <section>
            <h2 className="mb-3 text-lg font-semibold">What will be checked</h2>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-2 text-xs text-subtle">
                  <tr>
                    <th className="px-3 py-2 font-medium">App</th>
                    <th className="px-3 py-2 font-medium">Curated managed auth</th>
                    <th className="px-3 py-2 font-medium">Curated difficulty</th>
                    <th className="px-3 py-2 font-medium">Key caps the agent must find</th>
                    <th className="px-3 py-2 font-medium">Main blocker</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {curated.map((g) => (
                    <tr key={g.slug}>
                      <td className="px-3 py-2 font-medium">{g.app_name}</td>
                      <td className="px-3 py-2">{String(g.composio_context.managed_auth_available)}</td>
                      <td className="px-3 py-2">{g.summary_metrics.difficulty}</td>
                      <td className="px-3 py-2 text-muted">{KEY_FACTS[g.slug]?.caps.map((c) => c.label).join("; ")}</td>
                      <td className="px-3 py-2 text-muted">{KEY_FACTS[g.slug]?.blocker.label}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <Methodology />
        </>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-border bg-bg p-4 sm:col-span-2">
              <p className="text-xs font-medium uppercase tracking-wide text-subtle">Overall agreement</p>
              <p className="mt-1 text-4xl font-semibold tabular-nums">{Math.round(report.overall.agreement_score * 100)}%</p>
              <p className="mt-1 text-xs text-subtle">
                {report.generated_at.slice(0, 10)} · {report.model}
              </p>
              {(() => {
                const ok = report.apps.filter((a) => a.live_status === "ok").length;
                return ok < report.apps.length ? (
                  <p className="mt-2 rounded-md border border-warn/30 bg-warn-soft px-2 py-1 text-xs text-warn">
                    Based on {ok} of {report.apps.length} apps. {report.apps.length - ok} live run(s) failed (Gemini quota/availability), so this score is provisional.
                  </p>
                ) : null;
              })()}
            </div>
            {(["match", "partial", "mismatch", "live_unverified"] as const).map((k) => (
              <div key={k} className="rounded-xl border border-border bg-bg p-4">
                <ResultPill r={k} />
                <p className="mt-2 text-2xl font-semibold tabular-nums">{report.overall[k]}</p>
              </div>
            )).slice(0, 3)}
          </section>
          <p className="-mt-4 text-xs text-subtle">{report.overall.live_unverified} field(s) where the live agent said it couldn&apos;t verify.</p>

          {report.apps.map((a) => (
            <section key={a.slug} aria-labelledby={`audit-${a.slug}`}>
              <div className="mb-2 flex flex-wrap items-baseline gap-3">
                <h2 id={`audit-${a.slug}`} className="text-lg font-semibold">
                  <Link href={`/guide/${a.slug}`} className="hover:text-accent">{a.app_name}</Link>
                </h2>
                {a.live_status === "ok" ? (
                  <span className="text-xs text-subtle">
                    live run {((a.live_duration_ms ?? 0) / 1000).toFixed(1)}s · {a.fields.filter((f) => f.result === "match").length}/{a.fields.length} match
                  </span>
                ) : (
                  <span className="text-xs text-danger">live run failed: {a.error ?? "unknown error"}</span>
                )}
              </div>
              {a.fields.length ? (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full min-w-[820px] text-left text-sm">
                    <thead className="bg-surface-2 text-xs text-subtle">
                      <tr>
                        <th className="w-40 px-3 py-2 font-medium">Field</th>
                        <th className="px-3 py-2 font-medium">Curated (ground truth)</th>
                        <th className="px-3 py-2 font-medium">Live agent</th>
                        <th className="w-32 px-3 py-2 font-medium">Result</th>
                        <th className="w-40 px-3 py-2 font-medium">Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border align-top">
                      {a.fields.map((f) => (
                        <tr key={f.field}>
                          <td className="px-3 py-2 font-medium">{AUDIT_FIELD_LABEL[f.field]}</td>
                          <td className="px-3 py-2 text-muted">{f.curated_value}</td>
                          <td className="px-3 py-2 text-muted">{f.live_value}</td>
                          <td className="px-3 py-2">
                            <ResultPill r={f.result} />
                            <p className="mt-1 text-[11px] leading-snug text-subtle">{f.method}</p>
                          </td>
                          <td className="px-3 py-2 text-xs text-muted">{f.note || <span className="text-subtle">-</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ))}
          <Methodology />
        </>
      )}
    </div>
  );
}
