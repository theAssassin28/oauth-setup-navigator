import type { Metadata } from "next";
import Link from "next/link";
import auditJson from "@/data/audit.json";
import { AuditReportSchema, AUDIT_FIELD_LABEL } from "@/lib/auditSchema";
import { getLatestRun, getRecordedRun, SHOWCASE_SLUG } from "@/lib/showcase";
import { ShowcaseRunner } from "@/components/ShowcaseRunner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Gmail: agent run vs hand-verified", description: "A recorded run of the research agent for Gmail, every stage shown, scored against the hand-verified guide." };

export default async function ShowcasePage() {
  const recorded = getRecordedRun();
  const latest = await getLatestRun();
  const audit = AuditReportSchema.safeParse(auditJson);
  const row = audit.success && audit.data.status === "complete" ? audit.data.apps.find((a) => a.slug === SHOWCASE_SLUG && a.live_status === "ok") : undefined;
  const misses = row?.fields.filter((f) => f.result !== "match") ?? [];
  const agree = row ? row.fields.filter((f) => f.result === "match").length : 0;

  return (
    <>
      <ShowcaseRunner recorded={recorded} latest={latest} />
      {row ? (
        <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6" aria-labelledby="fell-short">
          <h2 id="fell-short" className="section-head">Where the agent fell short</h2>
          <p className="mt-2 max-w-[65ch] text-sm text-muted">
            Compared field by field with the{" "}
            <Link href={`/guide/${SHOWCASE_SLUG}`} className="text-fg underline underline-offset-4">hand-verified Gmail guide</Link>: {agree} of {row.fields.length} fields
            match. These gaps are why the five guides on the home page are hand-verified.
          </p>
          <ul className="mt-6 border-t border-border">
            {misses.map((f) => (
              <li key={f.field} className="grid gap-2 border-b border-border py-4 sm:grid-cols-[10rem_1fr_1fr_6rem] sm:gap-6">
                <span className="font-medium">{AUDIT_FIELD_LABEL[f.field]}</span>
                <span className="text-sm text-muted"><span className="eyebrow mr-2 sm:hidden">Curated</span>{f.curated_value}</span>
                <span className="text-sm text-muted"><span className="eyebrow mr-2 sm:hidden">Agent</span>{f.live_value}</span>
                <span className={`font-mono text-[11px] uppercase tracking-[0.12em] ${f.result === "partial" ? "text-warn" : "text-danger"}`}>{f.result.replace("_", " ")}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-subtle">
            Full method on the <Link href="/audit" className="underline underline-offset-4">audit page</Link>.
          </p>
        </section>
      ) : null}
    </>
  );
}
