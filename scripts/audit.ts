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
  const { hasGeminiKey, structureModel, researchModel, describeGeminiError } = await import("../lib/gemini");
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

  const rescore = process.argv.includes("--rescore");
  const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const curated = getCuratedGuides().filter((g) => !only.length || only.includes(g.slug));
  const results: AuditApp[] = prevApps.filter((a) => !curated.some((c) => c.slug === a.slug));

  // --rescore: re-apply the comparison rules to the saved live outputs of apps whose last run succeeded.
  // No Gemini calls, so rule changes cost no quota.
  if (rescore) {
    const { OAuthGuideSchema } = await import("../lib/schema");
    for (const c of curated) {
      const prev = prevApps.find((a) => a.slug === c.slug);
      const file = join(liveDir, `${c.slug}.json`);
      if (prev?.live_status !== "ok" || !existsSync(file)) {
        if (prev) results.push(prev);
        console.log(`  ${c.slug}: kept as-is (${prev?.live_status ?? "never run"})`);
        continue;
      }
      const live = OAuthGuideSchema.parse(JSON.parse(readFileSync(file, "utf8")));
      const fields = compareGuides(c, live).map((f) => ({ ...f, note: notes.get(`${c.slug}:${f.field}`) ?? "" }));
      results.push({ ...prev, fields });
      console.log(`  ${c.slug}: rescored`);
      for (const f of fields) console.log(`     ${f.result.padEnd(16)} ${f.field}`);
    }
  }

  for (const [i, c] of (rescore ? [] : curated).entries()) {
    // Free-tier Gemini has a low per-minute limit; space the runs out.
    if (i > 0) await new Promise((r) => setTimeout(r, 20_000));
    const t0 = Date.now();
    process.stdout.write(`\n▶ ${c.app_name}: running live pipeline… `);
    try {
      // Same input a user would type; the pipeline never reads curated data.
      const live = await runPipeline({ query: c.app_name.replace(/\s*\(.*\)$/, ""), budgetMs: 150_000 });
      writeFileSync(join(liveDir, `${c.slug}.json`), JSON.stringify(live, null, 2) + "\n");
      const fields = compareGuides(c, live).map((f) => ({ ...f, note: notes.get(`${c.slug}:${f.field}`) ?? "" }));
      results.push({ slug: c.slug, app_name: c.app_name, live_status: "ok", live_generated_at: live.generated_at, live_duration_ms: Date.now() - t0, fields });
      console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
      for (const f of fields) console.log(`   ${f.result.padEnd(16)} ${f.field}`);
    } catch (e) {
      const msg = describeGeminiError(e);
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
    model: `research ${researchModel()} · structure ${structureModel()}`,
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
