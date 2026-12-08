import type { Metadata } from "next";
import auditJson from "@/data/audit.json";
import { AuditReportSchema, AUDIT_FIELD_LABEL } from "@/lib/auditSchema";
import { getRecordedRun, SHOWCASE_SLUG } from "@/lib/showcase";
import { Walkthrough } from "@/components/Walkthrough";

export const metadata: Metadata = {
  title: "Sample walkthrough",
  description: "Seven steps through how a guide is built: search, research, probe, structure, verify, the answer, and the audit.",
};

export default function WalkthroughPage() {
  // Fixed sample data: the committed Gmail recording. Nothing here calls Gemini.
  const run = getRecordedRun();
  const audit = AuditReportSchema.safeParse(auditJson);
  const row = audit.success && audit.data.status === "complete" ? audit.data.apps.find((a) => a.slug === SHOWCASE_SLUG && a.live_status === "ok") : undefined;
  const gaps = (row?.fields ?? [])
    .filter((f) => f.result === "mismatch")
    .map((f) => ({ label: AUDIT_FIELD_LABEL[f.field], curated: f.curated_value, agent: f.live_value }));
  const matched = row?.fields.filter((f) => f.result === "match").length ?? 0;
  return <Walkthrough run={run} gaps={gaps} matched={matched} total={row?.fields.length ?? 0} />;
}
