import { test } from "node:test";
import assert from "node:assert/strict";
import { evidenceScore, getLatestRun, getRecordedRun, saveLatestRunIfNotWorse } from "../lib/showcase";

test("a weaker live re-run doesn't replace the shared showcase; an equal one does", async () => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  const recorded = getRecordedRun();
  assert.deepEqual(evidenceScore(recorded.guide), [6, 5]);

  const weak = structuredClone(recorded);
  weak.guide.steps = weak.guide.steps.map((s) => ({ ...s, confidence: "unverified" as const, source_ids: [] }));
  assert.equal(await saveLatestRunIfNotWorse(weak), false);
  assert.equal(await getLatestRun(), null);

  assert.equal(await saveLatestRunIfNotWorse(structuredClone(recorded)), true);
  assert.deepEqual(evidenceScore((await getLatestRun())!.guide), [6, 5]);
});
