/**
 * Zod-validates every JSON file in /data.
 *   npx tsx scripts/validate-data.ts
 * Exits non-zero on any failure so it can gate CI / `npm run build`.
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { OAuthGuideSchema, AppCatalogSchema, formatZodError } from "../lib/schema";
import { AuditReportSchema } from "../lib/auditSchema";

const DATA = join(__dirname, "..", "data");
let failures = 0;
const ok = (msg: string) => console.log(`  ✓ ${msg}`);
const fail = (msg: string) => {
  failures++;
  console.error(`  ✗ ${msg}`);
};

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

// 1. Curated guides
console.log("data/guides/*.json");
const guideDir = join(DATA, "guides");
const guideSlugs = new Set<string>();
for (const file of readdirSync(guideDir).filter((f) => f.endsWith(".json"))) {
  const r = OAuthGuideSchema.safeParse(readJson(join(guideDir, file)));
  if (!r.success) {
    fail(`${file}\n${formatZodError(r.error)}`);
    continue;
  }
  const g = r.data;
  if (`${g.slug}.json` !== file) fail(`${file}: slug "${g.slug}" does not match filename`);
  else if (g.generated_by !== "curated") fail(`${file}: generated_by must be "curated"`);
  else {
    // Evidence rule: every metric must cite a source unless it is explicitly unverified.
    const m = g.summary_metrics;
    const uncited = (["setup_effort", "approval_wait", "cost_or_tier_gate"] as const).filter(
      (k) => m[k].confidence !== "unverified" && !(m[k].source_ids && m[k].source_ids.length),
    );
    if (uncited.length) fail(`${file}: metrics without source_ids: ${uncited.join(", ")}`);
    else ok(`${file} (${g.steps.length} steps, ${g.sources.length} sources, ${g.verification_log.could_not_verify.length} unverified items)`);
  }
  guideSlugs.add(g.slug);
}

// 2. App catalog
console.log("data/apps.json");
const appsPath = join(DATA, "apps.json");
if (existsSync(appsPath)) {
  const r = AppCatalogSchema.safeParse(readJson(appsPath));
  if (!r.success) fail(`apps.json\n${formatZodError(r.error)}`);
  else {
    const flagged = new Set(r.data.filter((a) => a.curated).map((a) => a.slug));
    const mismatch = [...new Set([...flagged, ...guideSlugs])].filter((s) => flagged.has(s) !== guideSlugs.has(s));
    if (mismatch.length) fail(`apps.json: curated flag disagrees with /data/guides for: ${mismatch.join(", ")}`);
    else ok(`apps.json (${r.data.length} apps, ${flagged.size} curated)`);
  }
} else {
  console.log("  - apps.json not present yet (skipped)");
}

// 3. Audit
console.log("data/audit.json");
const auditPath = join(DATA, "audit.json");
if (existsSync(auditPath)) {
  const r = AuditReportSchema.safeParse(readJson(auditPath));
  if (!r.success) fail(`audit.json\n${formatZodError(r.error)}`);
  else ok(r.data.status === "complete" ? `audit.json (${r.data.apps.length} apps)` : `audit.json (not run yet: ${r.data.reason})`);
} else {
  console.log("  - audit.json not present yet (skipped)");
}

if (failures) {
  console.error(`\n${failures} validation failure(s).`);
  process.exit(1);
}
console.log("\nAll data valid.");
