"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { useGeneration } from "@/lib/useGeneration";
import { ProgressTracker } from "./ProgressTracker";

/** Shown when a share link points at a guide that isn't stored (expired or never generated). */
export function MissingGuide({ slug, name }: { slug: string; name: string }) {
  const router = useRouter();
  const { state, start } = useGeneration();

  async function go() {
    const g = await start(name);
    if (g) {
      if (g.slug === slug) router.refresh();
      else router.push(`/guide/${g.slug}`);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-16 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">No guide for “{name}” yet</h1>
      <p className="text-muted">
        This link points to a guide that hasn&apos;t been generated, or whose live guide expired. You can run the research agent now. It takes about 15–20 seconds.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={go}
          disabled={state.running}
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
        >
          <Sparkles className="size-4" aria-hidden /> {state.running ? "Generating…" : `Generate live guide for ${name}`}
        </button>
        <Link href="/" className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-surface-2">
          Back to guides
        </Link>
      </div>
      {state.running || state.error ? <ProgressTracker state={state} /> : null}
    </div>
  );
}
