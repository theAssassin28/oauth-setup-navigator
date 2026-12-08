// Fails the build if anything that looks like a Google API key or Upstash token reaches the browser bundle.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const dir = ".next/static";
if (!existsSync(dir)) {
  console.error("check-secrets: .next/static not found; run next build first");
  process.exit(1);
}
const patterns = [/AIza[0-9A-Za-z_-]{30,}/, /GEMINI_API_KEY\s*[:=]\s*["'][^"']{10,}/, /UPSTASH_REDIS_REST_TOKEN\s*[:=]\s*["'][^"']{10,}/];
const secrets = ["GEMINI_API_KEY", "UPSTASH_REDIS_REST_TOKEN"].map((k) => process.env[k]?.trim()).filter((v) => v && v.length > 10);
const hits = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else {
      const s = readFileSync(p, "utf8");
      if (patterns.some((re) => re.test(s)) || secrets.some((v) => s.includes(v))) hits.push(p);
    }
  }
})(dir);
if (hits.length) {
  console.error(`check-secrets: possible secret in client bundle:\n  ${hits.join("\n  ")}`);
  process.exit(1);
}
console.log("check-secrets: no secrets in the client bundle.");
