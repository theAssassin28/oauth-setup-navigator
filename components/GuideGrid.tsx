"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ShieldCheck, Sparkles } from "lucide-react";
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
}

const DIFFS: Array<Difficulty | "All"> = ["All", "Easy", "Medium", "Hard", "Gated"];
const MANAGED = ["All", "Yes", "No", "Unknown"] as const;

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-2.5 py-1 text-xs font-medium ${active ? "border-fg bg-fg text-bg" : "border-border bg-bg text-muted hover:text-fg"}`}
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
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((g) => (
            <li key={g.slug}>
              <Link href={`/guide/${g.slug}`} className="group flex h-full flex-col rounded-xl border border-border bg-bg p-4 transition hover:border-border-strong hover:shadow-sm">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold group-hover:text-accent">{g.app_name}</h3>
                  <span className="ml-auto">
                    {g.generated_by === "curated" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ok"><ShieldCheck className="size-3" aria-hidden /> Curated</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent"><Sparkles className="size-3" aria-hidden /> Live · {g.date}</span>
                    )}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <DifficultyPill difficulty={g.difficulty} />
                  <ManagedAuthPill value={g.managed} />
                </div>
                <p className="mt-3 line-clamp-2 text-sm text-muted">{g.difficulty_reason}</p>
                <p className="mt-auto pt-3 text-xs text-subtle">
                  <span className="font-medium text-muted">Wait:</span> <span className="line-clamp-1 inline">{g.approval_wait}</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted">No guides match these filters.</p>
      )}
    </div>
  );
}
