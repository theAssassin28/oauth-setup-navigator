"use client";

import { Check, CircleAlert, Loader2 } from "lucide-react";
import { STAGES, type GenerationState } from "@/lib/useGeneration";

export function ProgressTracker({ state }: { state: GenerationState }) {
  return (
    <div className="rounded-xl border border-border bg-bg p-4" aria-live="polite">
      <div className="mb-3 flex items-center justify-between text-sm">
        <span className="font-medium">
          {state.running ? "Researching" : state.error ? "Stopped" : "Done"}
          {state.query ? <span className="text-muted">: {state.query}</span> : null}
        </span>
        <span className="font-mono text-xs tabular-nums text-subtle">{(state.elapsedMs / 1000).toFixed(1)}s</span>
      </div>
      <ol className="grid gap-2 sm:grid-cols-4">
        {STAGES.map((st, i) => {
          const s = state.stages[st.key];
          const tone =
            s.status === "done"
              ? "border-ok/30 bg-ok-soft"
              : s.status === "running"
                ? "border-accent/40 bg-accent-soft"
                : s.status === "error"
                  ? "border-danger/30 bg-danger-soft"
                  : "border-border bg-surface";
          return (
            <li key={st.key} className={`rounded-lg border p-3 ${tone}`}>
              <div className="flex items-center gap-1.5 text-sm font-medium">
                {s.status === "done" ? (
                  <Check className="size-4 text-ok" aria-hidden />
                ) : s.status === "running" ? (
                  <Loader2 className="size-4 animate-spin text-accent" aria-hidden />
                ) : s.status === "error" ? (
                  <CircleAlert className="size-4 text-danger" aria-hidden />
                ) : (
                  <span className="grid size-4 place-items-center rounded-full border border-border-strong font-mono text-[9px] text-subtle">{i + 1}</span>
                )}
                {st.label}
                {s.ms !== undefined ? <span className="ml-auto font-mono text-[11px] text-subtle">{(s.ms / 1000).toFixed(1)}s</span> : null}
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-muted">
                <span className="sr-only">{s.status}: </span>
                {s.message ?? st.hint}
              </p>
            </li>
          );
        })}
      </ol>
      {state.error ? <p className="mt-3 whitespace-pre-line rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p> : null}
    </div>
  );
}
