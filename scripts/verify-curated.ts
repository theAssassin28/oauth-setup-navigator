/**
 * Runs Stage 4 (URL verification) against the curated guides and writes the
 * live HTTP statuses back into /data/guides/*.json.
 *   npx tsx scripts/verify-curated.ts
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OAuthGuideSchema } from "../lib/schema";
import { verifyGuide } from "../lib/verify";

const dir = join(__dirname, "..", "data", "guides");

async function main() {
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const path = join(dir, file);
    const guide = OAuthGuideSchema.parse(JSON.parse(readFileSync(path, "utf8")));
    const { guide: updated, checks, summary } = await verifyGuide(guide);
    writeFileSync(path, JSON.stringify(OAuthGuideSchema.parse(updated), null, 2) + "\n");
    console.log(`\n${file}: ${summary}`);
    for (const c of checks.values()) {
      if (c.status !== "reachable_public") console.log(`  ${c.status.padEnd(16)} ${c.http_status ?? "-"}  ${c.url}  (${c.reason})`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
