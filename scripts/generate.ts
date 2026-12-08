/**
 * Run the live pipeline from the CLI.
 *   npx tsx scripts/generate.ts "Linear" [--out guide.json]
 * Without GEMINI_API_KEY, Stage 2 (probe) still runs live; Stages 1 and 3 are reported as blocked.
 */
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const envFile = join(__dirname, "..", ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

async function main() {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf("--out");
  const out = outIdx >= 0 ? args[outIdx + 1] : undefined;
  const query = args.filter((_, i) => outIdx < 0 || (i !== outIdx && i !== outIdx + 1)).join(" ").trim();
  if (!query) {
    console.error('Usage: npx tsx scripts/generate.ts "<app name or URL>" [--out file.json]');
    process.exit(2);
  }

  const { hasGeminiKey } = await import("../lib/gemini");
  const { resolveQuery, runPipeline } = await import("../lib/pipeline");
  const { runProbe } = await import("../lib/probe");
  const { OAuthGuideSchema } = await import("../lib/schema");

  const r = resolveQuery(query);
  console.log(`query="${query}" slug=${r.slug} name=${r.name} website=${r.website ?? "(unknown)"}`);

  if (!hasGeminiKey()) {
    console.log("\n[research]  BLOCKED: GEMINI_API_KEY not set");
    const t0 = Date.now();
    const probe = await runProbe(r.website, []);
    console.log(`[probe]     ${Date.now() - t0}ms`, JSON.stringify(probe.data, null, 2));
    console.log("[structure] BLOCKED: needs Stage 1 output");
    console.log("[verify]    skipped (no guide to verify)");
    return;
  }

  const t0 = Date.now();
  const guide = await runPipeline({
    query,
    emit: (e) => console.log(`[${e.stage.padEnd(9)}] ${e.status.padEnd(5)} ${((Date.now() - t0) / 1000).toFixed(1)}s  ${e.message}`),
  });
  OAuthGuideSchema.parse(guide);
  console.log(`\nValid guide in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log(
    JSON.stringify(
      {
        app: guide.app_name,
        managed_auth: guide.composio_context.managed_auth_available,
        difficulty: guide.summary_metrics.difficulty,
        approval_wait: guide.summary_metrics.approval_wait,
        cost_or_tier_gate: guide.summary_metrics.cost_or_tier_gate,
        next_action: guide.next_action,
        steps: guide.steps.map((s) => `${s.step_number}. ${s.title} [${s.confidence}]${s.portal_url ? ` ${s.portal_url}` : ""}`),
        sources: guide.sources.map((s) => `${s.id} ${s.type} ${s.status} ${s.url}`),
        could_not_verify: guide.verification_log.could_not_verify,
        run_log: guide.agent_run_log,
      },
      null,
      2,
    ),
  );
  if (out) {
    writeFileSync(out, JSON.stringify(guide, null, 2));
    console.log(`Saved ${out}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
  process.exit(1);
});
