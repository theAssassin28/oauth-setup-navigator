/**
 * Accuracy audit: run the live pipeline (force) on each curated app and diff field by field.
 *   npx tsx scripts/audit.ts            # all 5
 *   npx tsx scripts/audit.ts gmail x    # subset (others keep their previous rows)
 * Writes data/audit.json and the raw live guides to data/audit-live/<slug>.json.
 * Manual `note` values in an existing audit.json are preserved.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const envFile = join(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

async function main() {
  const { hasGeminiKey, structureModel } = await import("../lib/gemini");
  const { getCuratedGuides } = await import("../lib/guideStore");
  const { runPipeline } = await import("../lib/pipeline");
  const { compareGuides, score, SCORING_TEXT } = await import("../lib/auditCompare");
  const { AuditReportSchema } = await import("../lib/auditSchema");
  type AuditApp = import("../lib/auditSchema").AuditApp;

  if (!hasGeminiKey()) {
    console.error("GEMINI_API_KEY is not set (.env.local). The audit needs the live pipeline; nothing was written.");
    process.exit(1);
  }

  const auditPath = join(root, "data", "audit.json");
  const liveDir = join(root, "data", "audit-live");
  mkdirSync(liveDir, { recursive: true });

  const previous = existsSync(auditPath) ? AuditReportSchema.safeParse(JSON.parse(readFileSync(auditPath, "utf8"))) : null;
  const prevApps = previous?.success && previous.data.status === "complete" ? previous.data.apps : [];
  const notes = new Map(prevApps.flatMap((a) => a.fields.map((f) => [`${a.slug}:${f.field}`, f.note] as const)));

  const only = process.argv.slice(2);
  const curated = getCuratedGuides().filter((g) => !only.length || only.includes(g.slug));
  const results: AuditApp[] = prevApps.filter((a) => !curated.some((c) => c.slug === a.slug));

  for (const c of curated) {
    const t0 = Date.now();
    process.stdout.write(`\n▶ ${c.app_name}: running live pipeline… `);
    try {
      // Same input a user would type; the pipeline never reads curated data.
      const live = await runPipeline({ query: c.app_name.replace(/\s*\(.*\)$/, ""), budgetMs: 58_000 });
      writeFileSync(join(liveDir, `${c.slug}.json`), JSON.stringify(live, null, 2) + "\n");
      const fields = compareGuides(c, live).map((f) => ({ ...f, note: notes.get(`${c.slug}:${f.field}`) ?? "" }));
      results.push({ slug: c.slug, app_name: c.app_name, live_status: "ok", live_generated_at: live.generated_at, live_duration_ms: Date.now() - t0, fields });
      console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
      for (const f of fields) console.log(`   ${f.result.padEnd(16)} ${f.field}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.log(`FAILED: ${msg}`);
      results.push({ slug: c.slug, app_name: c.app_name, live_status: "error", error: msg.slice(0, 400), live_duration_ms: Date.now() - t0, fields: [] });
    }
  }

  const order = getCuratedGuides().map((g) => g.slug);
  results.sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug));
  const all = results.flatMap((a) => a.fields);
  const report = AuditReportSchema.parse({
    status: "complete",
    generated_at: new Date().toISOString(),
    model: structureModel(),
    scoring: SCORING_TEXT,
    overall: score(all),
    apps: results,
  });
  writeFileSync(auditPath, JSON.stringify(report, null, 2) + "\n");
  if (report.status === "complete") {
    console.log(`\nAgreement score: ${(report.overall.agreement_score * 100).toFixed(0)}%  (${report.overall.match} match, ${report.overall.partial} partial, ${report.overall.mismatch} mismatch, ${report.overall.live_unverified} unverified)`);
  }
  console.log(`Wrote ${auditPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
