"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Difficulty } from "@/lib/types";
import { DifficultyPill, ManagedAuthPill } from "./EvidenceBadge";

export interface GuideCardData {
  slug: string;
  app_name: string;
  generated_by: "curated" | "live_agent";
  date: string;
  difficulty: Difficulty;
  difficulty_reason: string;
  managed: boolean | "unknown";
  approval_wait: string;
  next_action: string;
  /** The one guide shown as a live agent run. */
  showcase?: boolean;
}

const DIFFS: Array<Difficulty | "All"> = ["All", "Easy", "Medium", "Hard", "Gated"];
const MANAGED = ["All", "Yes", "No", "Unknown"] as const;

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-8 rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-150 ${active ? "border-fg bg-fg text-bg" : "border-border text-muted hover:border-border-strong hover:text-fg"}`}
    >
      {children}
    </button>
  );
}

export function GuideGrid({ guides }: { guides: GuideCardData[] }) {
  const [diff, setDiff] = useState<(typeof DIFFS)[number]>("All");
  const [managed, setManaged] = useState<(typeof MANAGED)[number]>("All");

  const shown = useMemo(
    () =>
      guides.filter((g) => {
        if (diff !== "All" && g.difficulty !== diff) return false;
        if (managed === "Yes" && g.managed !== true) return false;
        if (managed === "No" && g.managed !== false) return false;
        if (managed === "Unknown" && g.managed !== "unknown") return false;
        return true;
      }),
    [guides, diff, managed],
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by difficulty">
          <span className="mr-1 text-xs text-subtle">Difficulty</span>
          {DIFFS.map((d) => (
            <Chip key={d} active={diff === d} onClick={() => setDiff(d)}>{d}</Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by Composio managed auth">
          <span className="mr-1 text-xs text-subtle">Managed auth</span>
          {MANAGED.map((m) => (
            <Chip key={m} active={managed === m} onClick={() => setManaged(m)}>{m}</Chip>
          ))}
        </div>
      </div>

      {shown.length ? (
        <ul className="grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((g) => (
            <li key={g.slug} className="bg-bg">
              <Link
                href={g.showcase ? `/live/${g.slug}` : `/guide/${g.slug}`}
                className="group flex h-full flex-col p-5 transition-colors duration-150 hover:bg-surface"
              >
                <p className="eyebrow flex items-center gap-2">
                  {g.showcase ? (
                    <>
                      <span className="size-1.5 rounded-full bg-ok" aria-hidden />
                      <span className="text-fg">Live AI</span> · agent-built
                    </>
                  ) : g.generated_by === "curated" ? (
                    <>Curated · fixed data</>
                  ) : (
                    <>Live · {g.date}</>
                  )}
                </p>
                <h3 className="mt-4 font-display text-[22px] leading-tight tracking-[-0.02em]">{g.app_name}</h3>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <DifficultyPill difficulty={g.difficulty} />
                  <ManagedAuthPill value={g.managed} />
                </div>
                <p className="mt-4 line-clamp-2 text-sm text-muted">{g.difficulty_reason}</p>
                <p className="mt-auto pt-4 text-xs text-subtle">
                  <span className="text-muted">Wait:</span> <span className="line-clamp-1 inline">{g.approval_wait}</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border border-dashed border-border p-6 text-sm text-muted">No guides match these filters.</p>
      )}
    </div>
  );
}
