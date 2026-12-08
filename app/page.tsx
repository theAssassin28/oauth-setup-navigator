import apps from "@/data/apps.json";
import { getCuratedGuides, getRecentLiveGuides } from "@/lib/guideStore";
import type { AppCatalogEntry, OAuthGuide } from "@/lib/types";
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
  };
}

export default async function Home() {
  const curated = getCuratedGuides();
  const recent = await getRecentLiveGuides(9);
  const cards = [...curated, ...recent].map(toCard);
  const catalog = apps as AppCatalogEntry[];

  return (
    <GeneratorProvider>
      <section className="border-b border-border bg-surface">
        <div className="mx-auto max-w-5xl px-4 pb-10 pt-12 sm:px-6 sm:pt-16">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">For AI agent builders on Composio</p>
          <h1 className="mt-2 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
            How long until your users can connect? Find out before launch week.
          </h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
            Evidence-labelled guides for registering your own provider OAuth app and getting it approved: what to do first, whether you need it yet,
            what blocks you, and what an agent can prepare versus what you must do yourself.
          </p>
          <div className="mt-6">
            <LiveGenerator apps={catalog} />
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-10 px-4 py-10 sm:px-6">
        <section aria-labelledby="guides">
          <div className="mb-3 flex items-baseline justify-between gap-4">
            <h2 id="guides" className="text-lg font-semibold tracking-tight">Guides</h2>
            <p className="text-xs text-subtle">
              {curated.length} curated{recent.length ? ` · ${recent.length} recent live` : ""}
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
