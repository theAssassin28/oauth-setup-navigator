"use client";

import { useRouter } from "next/navigation";
import { RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import type { OAuthGuide } from "@/lib/types";
import { guideToMarkdown } from "@/lib/markdownExport";
import { useGeneration } from "@/lib/useGeneration";
import { CopyButton } from "./CopyButton";
import { ProgressTracker } from "./ProgressTracker";

export function GuideTopBar({ guide }: { guide: OAuthGuide }) {
  const router = useRouter();
  const { state, start } = useGeneration();
  const live = guide.generated_by === "live_agent";

  async function regenerate() {
    const g = await start(guide.app_name, true);
    if (g) router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[30px] leading-[1.1] tracking-[-0.028em] sm:text-3xl">{guide.app_name}: OAuth app setup</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {live ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 font-medium text-accent">
                <Sparkles className="size-3" aria-hidden />
                Live agent · {guide.generated_at.slice(0, 10)}
                {guide.model ? ` · ${guide.model}` : ""}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border bg-surface px-2 py-0.5 font-medium text-ok">
                <ShieldCheck className="size-3" aria-hidden />
                Curated · verified {guide.last_verified_at}
              </span>
            )}
            <a href={guide.website} target="_blank" rel="noreferrer" className="text-subtle hover:text-accent">
              {guide.website.replace(/^https?:\/\//, "")}
            </a>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <CopyButton currentUrl label="Copy share link" copiedLabel="Link copied" variant="link" />
          <CopyButton text={guideToMarkdown(guide)} label="Copy as Markdown" copiedLabel="Markdown copied" variant="markdown" />
          {live ? (
            <button
              type="button"
              onClick={regenerate}
              disabled={state.running}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-medium hover:bg-surface-2 disabled:opacity-60"
            >
              <RefreshCw className={`size-3.5 ${state.running ? "animate-spin" : ""}`} aria-hidden />
              {state.running ? "Regenerating…" : "Regenerate"}
            </button>
          ) : null}
        </div>
      </div>
      {state.running || state.error ? <ProgressTracker state={state} /> : null}
    </div>
  );
}
