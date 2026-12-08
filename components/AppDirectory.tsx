"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronRight, ShieldCheck, Sparkles } from "lucide-react";
import type { AppCatalogEntry } from "@/lib/types";
import { useGenerator } from "./LiveGenerator";

/** Compact, collapsible list of 100 apps. Known guides open directly; others start a live run. */
export function AppDirectory({ apps, existingSlugs }: { apps: AppCatalogEntry[]; existingSlugs: string[] }) {
  const { generate, state } = useGenerator();
  const [filter, setFilter] = useState("");
  const existing = useMemo(() => new Set(existingSlugs), [existingSlugs]);

  const byCategory = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const groups = new Map<string, AppCatalogEntry[]>();
    for (const a of apps) {
      if (f && !a.name.toLowerCase().includes(f) && !a.category.toLowerCase().includes(f)) continue;
      groups.set(a.category, [...(groups.get(a.category) ?? []), a]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [apps, filter]);

  return (
    <details className="group rounded-xl border border-border bg-surface">
      <summary className="flex cursor-pointer items-center gap-2 px-5 py-4">
        <ChevronRight className="size-4 text-subtle transition-transform group-open:rotate-90" aria-hidden />
        <span className="font-semibold">Browse {apps.length}-app directory</span>
        <span className="ml-auto hidden text-xs text-subtle sm:block">Click any app to open its guide or generate one live</span>
      </summary>
      <div className="border-t border-border px-5 py-4">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter apps or categories"
          aria-label="Filter the app directory"
          className="mb-4 h-9 w-full max-w-xs rounded-md border border-border bg-bg px-3 text-sm outline-none focus:border-accent"
        />
        <div className="columns-1 gap-6 sm:columns-2 lg:columns-3">
          {byCategory.map(([cat, list]) => (
            <div key={cat} className="mb-4 break-inside-avoid">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-subtle">{cat}</h3>
              <ul className="space-y-0.5">
                {list.map((a) => (
                  <li key={a.slug}>
                    {existing.has(a.slug) ? (
                      <Link href={`/guide/${a.slug}`} className="inline-flex items-center gap-1.5 text-sm hover:text-accent">
                        {a.name}
                        {a.curated ? <ShieldCheck className="size-3 text-ok" aria-label="Curated guide" /> : <Sparkles className="size-3 text-accent" aria-label="Cached live guide" />}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={state.running}
                        onClick={() => generate(a.name)}
                        className="text-left text-sm text-muted hover:text-accent disabled:opacity-50"
                        title={`Generate a live guide for ${a.name}`}
                      >
                        {a.name}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-subtle">
          <ShieldCheck className="mr-1 inline size-3 text-ok" aria-hidden />curated ·{" "}
          <Sparkles className="mx-1 inline size-3 text-accent" aria-hidden />cached live guide · others generate on click (about 15–20 s). We don&apos;t list difficulty or managed-auth status for apps we haven&apos;t researched.
        </p>
      </div>
    </details>
  );
}
