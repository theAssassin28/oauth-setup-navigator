/**
 * Record the showcase run (Gmail) to data/showcase/gmail.json.
 *   npx tsx scripts/record-showcase.ts               # run the live pipeline now (uses Gemini quota)
 *   npx tsx scripts/record-showcase.ts --from-audit  # no Gemini calls: rebuild from data/audit-live/gmail.json
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const envFile = join(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

async function main() {
  const { runPipeline } = await import("../lib/pipeline");
  const { OAuthGuideSchema } = await import("../lib/schema");
  const { SHOWCASE_SLUG, SHOWCASE_QUERY, traceFromGuide } = await import("../lib/showcase");
  type RunTrace = import("../lib/types").RunTrace;

  const out = join(root, "data", "showcase", `${SHOWCASE_SLUG}.json`);
  mkdirSync(join(root, "data", "showcase"), { recursive: true });

  if (process.argv.includes("--from-audit")) {
    const guide = OAuthGuideSchema.parse(JSON.parse(readFileSync(join(root, "data", "audit-live", `${SHOWCASE_SLUG}.json`), "utf8")));
    writeFileSync(out, JSON.stringify({ guide, trace: traceFromGuide(guide) }, null, 2) + "\n");
    console.log(`Rebuilt ${out} from the audit run (no Gemini calls).`);
    return;
  }

  let trace: RunTrace | null = null;
  const guide = await runPipeline({
    query: SHOWCASE_QUERY,
    budgetMs: 150_000,
    onTrace: (t) => (trace = t),
    emit: (e) => console.log(`  ${e.stage.padEnd(9)} ${e.status.padEnd(6)} ${e.message}`),
  });
  writeFileSync(out, JSON.stringify({ guide, trace }, null, 2) + "\n");
  console.log(`Recorded ${out}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
