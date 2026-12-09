import apps from "@/data/apps.json";
import { FEATURED_SLUG, getCuratedGuides, getGuide, getRecentLiveGuides } from "@/lib/guideStore";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { AppCatalogEntry, OAuthGuide } from "@/lib/types";
import { GeneratorProvider, LiveGenerator } from "@/components/LiveGenerator";
import { GuideGrid, type GuideCardData } from "@/components/GuideGrid";
import { AppDirectory } from "@/components/AppDirectory";

export const dynamic = "force-dynamic";

function toCard(g: OAuthGuide, featured = false): GuideCardData {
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
    featured,
  };
}

export default async function Home() {
  const curated = getCuratedGuides();
  const recent = (await getRecentLiveGuides(9)).filter((g) => g.slug !== FEATURED_SLUG);
  const featured = (await getGuide(FEATURED_SLUG))!;
  const cards = [toCard(featured, true), ...curated.map((g) => toCard(g)), ...recent.map((g) => toCard(g))];
  const catalog = apps as AppCatalogEntry[];
  const cited = featured.steps.filter((s) => s.source_ids?.length).length;
  const official = featured.sources.filter((s) => s.type === "official").length;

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
        <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10 sm:grid-cols-[1fr_auto] sm:items-end sm:px-6">
          <div>
            <p className="eyebrow">
              <span className="mr-2 inline-block size-1.5 translate-y-[-1px] rounded-full bg-ok align-middle" aria-hidden />
              Live AI · {featured.app_name}, built by the agent on {featured.generated_at.slice(0, 10)}
            </p>
            <h2 id="live" className="section-head mt-3">Every claim cites the page it came from.</h2>
            <p className="mt-3 max-w-[60ch] text-sm text-muted">
              Gemini researches with Google Search, plain HTTP probes the discovery endpoints, Gemini structures the result, and every link is checked.
              Type any app above to run the same pipeline. The five curated guides below are hand-verified and make no AI calls.
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-6 sm:gap-10">
            <div><dt className="eyebrow">Sources</dt><dd className="stat mt-2">{featured.sources.length}</dd></div>
            <div><dt className="eyebrow">Official</dt><dd className="stat mt-2">{official}</dd></div>
            <div><dt className="eyebrow">Steps cited</dt><dd className="stat mt-2">{cited}/{featured.steps.length}</dd></div>
          </dl>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 sm:col-span-2">
            <Link href={`/guide/${featured.slug}`} className="group btn-primary w-fit">
              Open the {featured.app_name} guide <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
            </Link>
            <Link href="/live/gmail" className="text-sm text-muted underline underline-offset-4 hover:text-fg">
              See every stage of a recorded agent run, scored against the hand-verified Gmail guide
            </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-14 px-4 py-14 sm:px-6">
        <section aria-labelledby="guides">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <h2 id="guides" className="section-head">Guides</h2>
            <p className="text-xs text-subtle">
              {curated.length} curated with fixed data · 1 featured live{recent.length ? ` · ${recent.length} recent live` : ""}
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
