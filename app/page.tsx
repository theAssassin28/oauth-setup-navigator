import apps from "@/data/apps.json";
import { getCuratedGuides, getRecentLiveGuides } from "@/lib/guideStore";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { AppCatalogEntry, OAuthGuide } from "@/lib/types";
import { SHOWCASE_SLUG, getLatestRun, getRecordedRun } from "@/lib/showcase";
import { GeneratorProvider, LiveGenerator } from "@/components/LiveGenerator";
import { GuideGrid, type GuideCardData } from "@/components/GuideGrid";
import { AppDirectory } from "@/components/AppDirectory";

export const dynamic = "force-dynamic";

function toCard(g: OAuthGuide): GuideCardData {
  return {
    slug: g.slug,
    app_name: g.app_name,
    generated_by: g.generated_by,
    date: g.generated_by === "curated" ? g.last_verified_at : g.generated_at.slice(0, 10),
    difficulty: g.summary_metrics.difficulty,
    difficulty_reason: g.summary_metrics.difficulty_reason,
    managed: g.composio_context.managed_auth_available,
    approval_wait: g.summary_metrics.approval_wait.value,
    next_action: g.next_action,
    showcase: g.slug === SHOWCASE_SLUG,
  };
}

export default async function Home() {
  const curated = getCuratedGuides();
  const recent = await getRecentLiveGuides(9);
  // The showcase card shows the agent's own output, not the curated guide for the same app.
  const showcaseGuide = ((await getLatestRun()) ?? getRecordedRun()).guide;
  const cards = [showcaseGuide, ...curated.filter((g) => g.slug !== SHOWCASE_SLUG), ...recent.filter((g) => g.slug !== SHOWCASE_SLUG)].map(toCard);
  const catalog = apps as AppCatalogEntry[];
  const t = getRecordedRun().trace;

  return (
    <GeneratorProvider>
      <section className="border-b border-border">
        <div className="mx-auto max-w-5xl px-4 pb-14 pt-14 sm:px-6 sm:pt-20">
          <p className="eyebrow">For AI agent builders on Composio</p>
          <h1 className="display mt-5 max-w-3xl">Know your OAuth blockers before launch.</h1>
          <p className="mt-5 max-w-[60ch] text-[17px] leading-relaxed text-muted">
            How long until your users can connect: what to do first, whether you need your own OAuth app yet, what blocks approval, and what an agent
            can prepare versus what you must do yourself.
          </p>
          <div className="mt-8">
            <LiveGenerator apps={catalog} />
          </div>
        </div>
      </section>

      <section className="border-b border-border" aria-labelledby="live">
        <Link href={`/live/${SHOWCASE_SLUG}`} className="group mx-auto grid max-w-5xl gap-6 px-4 py-10 sm:grid-cols-[1fr_auto] sm:items-end sm:px-6">
          <div>
            <p className="eyebrow">
              <span className="mr-2 inline-block size-1.5 translate-y-[-1px] rounded-full bg-ok align-middle" aria-hidden />
              Live AI · Gmail is built by the agent
            </p>
            <h2 id="live" className="section-head mt-3">Watch four stages run, then check every claim.</h2>
            <p className="mt-3 max-w-[60ch] text-sm text-muted">
              Gemini researches with Google Search, plain HTTP probes the discovery endpoints, Gemini structures the result, and every link is checked.
              The other four guides are hand-verified and make no AI calls.
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-6 sm:gap-10">
            <div><dt className="eyebrow">Run</dt><dd className="stat mt-2">{(t.total_ms / 1000).toFixed(0)}s</dd></div>
            <div><dt className="eyebrow">Sources</dt><dd className="stat mt-2">{t.research.sources_found}</dd></div>
            <div><dt className="eyebrow">Links</dt><dd className="stat mt-2">{t.verify.checks.length}</dd></div>
          </dl>
          <span className="btn-primary w-fit sm:col-span-2">
            Open the live run <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
      </section>

      <div className="mx-auto max-w-5xl space-y-14 px-4 py-14 sm:px-6">
        <section aria-labelledby="guides">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <h2 id="guides" className="section-head">Guides</h2>
            <p className="text-xs text-subtle">
              1 live AI · {curated.length - 1} curated with fixed data{recent.length ? ` · ${recent.length} recent live` : ""}
            </p>
          </div>
          <GuideGrid guides={cards} />
        </section>

        <section aria-label="App directory">
          <AppDirectory apps={catalog} existingSlugs={cards.map((c) => c.slug)} />
        </section>
      </div>
    </GeneratorProvider>
  );
}
