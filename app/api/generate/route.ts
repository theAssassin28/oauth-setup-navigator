import { NextRequest } from "next/server";
import { z } from "zod";
import { getGuide, isCurated, isFresh, saveGuide } from "@/lib/guideStore";
import { checkRateLimit, clientIp, LIVE_LIMIT } from "@/lib/rateLimit";
import { hasGeminiKey, isPlausibleGeminiKey, withGeminiKey } from "@/lib/gemini";
import { resolveQuery, runPipeline, PipelineError } from "@/lib/pipeline";
import type { PipelineEvent, RunTrace } from "@/lib/types";
import { SHOWCASE_SLUG, saveLatestRunIfNotWorse } from "@/lib/showcase";

export const maxDuration = 60;
export const runtime = "nodejs";

const Body = z.object({
  query: z.string().trim().min(1, "Enter an app name or website").max(120),
  force: z.boolean().optional(),
  /** Run the showcase app live even though it also has a curated guide. */
  showcase: z.boolean().optional(),
});

function ndjson(events: PipelineEvent[]): Response {
  return new Response(events.map((e) => JSON.stringify(e)).join("\n") + "\n", {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function POST(req: NextRequest) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (e) {
    const msg = e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid request" : "Invalid JSON body";
    return Response.json({ error: msg }, { status: 400 });
  }

  // Optional visitor key (header, never the body or URL) for when the shared free quota is spent.
  const ownKey = req.headers.get("x-gemini-key")?.trim() || undefined;
  if (ownKey && !isPlausibleGeminiKey(ownKey)) return Response.json({ error: "That doesn't look like a Gemini API key." }, { status: 400 });

  const { slug, name } = resolveQuery(body.query);
  if (!slug) return Response.json({ error: "Couldn't turn that into an app name" }, { status: 400 });

  // 1. Cache: curated guides always; live guides < 7 days old unless force.
  const showcase = body.showcase === true && slug === SHOWCASE_SLUG;
  if (body.showcase && !showcase) return Response.json({ error: `Only ${SHOWCASE_SLUG} runs in showcase mode` }, { status: 400 });
  const existing = showcase ? null : await getGuide(slug);
  if (existing && (isCurated(slug) || (!body.force && isFresh(existing)))) {
    return ndjson([{ stage: "cached", status: "done", message: isCurated(slug) ? "Curated guide" : "Cached guide (< 7 days old)", guide: existing }]);
  }

  // 2. Rate limit before any LLM call. Cached guides above bypass it.
  const limit = await checkRateLimit(clientIp(req.headers));
  if (!limit.success) {
    const mins = Math.max(1, Math.ceil((limit.reset - Date.now()) / 60_000));
    return ndjson([
      {
        stage: "rate_limit",
        status: "error",
        message: `You've used all ${LIVE_LIMIT} live generations for this hour. Try again in about ${mins} min. Cached and curated guides still open instantly.`,
        data: { reset: limit.reset },
      },
    ]);
  }

  if (!ownKey && !hasGeminiKey()) {
    return ndjson([
      { stage: "error", status: "error", message: "Live generation isn't configured on this deployment (GEMINI_API_KEY missing). Curated guides still work." },
    ]);
  }

  // 3. Stream the 4-stage pipeline as NDJSON.
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: PipelineEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          /* client went away */
        }
      };
      try {
        let trace: RunTrace | null = null;
        let saved = true;
        const guide = await withGeminiKey(ownKey, () => runPipeline({ query: name, emit: send, onTrace: (t) => (trace = t) }));
        try {
          if (showcase && trace) saved = await saveLatestRunIfNotWorse({ guide, trace });
          else await saveGuide(guide);
        } catch (e) {
          console.error("[generate] save failed", e instanceof Error ? e.message : e);
          send({ stage: "verify", status: "progress", message: "Guide generated but couldn't be saved. The share link may not work." });
        }
        send({ stage: "complete", status: "done", message: "Guide ready", guide, ...(showcase ? { data: { trace, saved } } : {}) });
      } catch (e) {
        if (!(e instanceof PipelineError)) {
          console.error("[generate] pipeline crashed", e instanceof Error ? e.message : e);
          send({ stage: "error", status: "error", message: "Something went wrong while generating this guide." });
        }
        // PipelineError already emitted a stage-specific error event.
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
