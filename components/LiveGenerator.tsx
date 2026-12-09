"use client";

import { createContext, useContext, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search, ShieldCheck } from "lucide-react";
import type { AppCatalogEntry } from "@/lib/types";
import { canRetryWithOwnKey, useGeneration } from "@/lib/useGeneration";
import { ProgressTracker } from "./ProgressTracker";
import { OwnKeyRetry } from "./OwnKeyRetry";

type Ctx = ReturnType<typeof useGeneration> & { generate: (query: string, ownKey?: string) => void };
const GeneratorContext = createContext<Ctx | null>(null);

export function useGenerator(): Ctx {
  const c = useContext(GeneratorContext);
  if (!c) throw new Error("useGenerator must be used inside <GeneratorProvider>");
  return c;
}

/** Holds one generation run shared by the hero input and the 100-app directory. */
export function GeneratorProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const gen = useGeneration();
  const value = useMemo<Ctx>(
    () => ({
      ...gen,
      generate: (query: string, ownKey?: string) => {
        if (gen.state.running) return;
        window.scrollTo({ top: 0, behavior: "smooth" });
        gen.start(query, false, false, ownKey).then((guide) => {
          if (guide) router.push(`/guide/${guide.slug}`);
        });
      },
    }),
    [gen, router],
  );
  return <GeneratorContext.Provider value={value}>{children}</GeneratorContext.Provider>;
}

export function LiveGenerator({ apps }: { apps: AppCatalogEntry[] }) {
  const { state, generate } = useGenerator();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const starts = apps.filter((a) => a.name.toLowerCase().startsWith(s));
    const contains = apps.filter((a) => !a.name.toLowerCase().startsWith(s) && (a.name.toLowerCase().includes(s) || a.category.toLowerCase().includes(s)));
    return [...starts, ...contains].slice(0, 8);
  }, [q, apps]);

  function submit(value: string) {
    const v = value.trim();
    if (!v || state.running) return;
    setQ(v);
    setOpen(false);
    generate(v);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || !matches.length) {
      if (e.key === "Enter") {
        e.preventDefault();
        submit(q);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % matches.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? matches.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      submit(active >= 0 ? matches[active].name : q);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(q);
        }}
        className="relative flex flex-col gap-2 sm:flex-row"
        role="search"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 120)}
            onKeyDown={onKeyDown}
            placeholder="Enter any app name or website, e.g. Linear, Calendly, Gusto"
            aria-label="App name or website"
            role="combobox"
            aria-expanded={open && matches.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            autoComplete="off"
            maxLength={120}
            className="h-12 w-full rounded-full border border-border-strong bg-surface pl-11 pr-4 text-[15px] outline-none transition-colors duration-150 placeholder:text-subtle focus:border-fg"
          />
          {open && matches.length > 0 ? (
            <ul id={listId} role="listbox" className="absolute z-30 mt-2 w-full overflow-hidden border border-border bg-surface py-1">
              {matches.map((a, i) => (
                <li
                  id={`${listId}-${i}`}
                  key={a.slug}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    submit(a.name);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${i === active ? "bg-surface-2" : ""}`}
                >
                  <span className="font-medium">{a.name}</span>
                  <span className="text-xs text-subtle">{a.category}</span>
                  {a.curated ? (
                    <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-ok">
                      <ShieldCheck className="size-3" aria-hidden /> Curated
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <button
          type="submit"
          disabled={state.running || !q.trim()}
          className="btn-primary h-12 justify-center"
        >
          {state.running ? "Generating…" : "Generate live guide"} <ArrowRight className="size-4" aria-hidden />
        </button>
      </form>
      {state.running || state.error ? <ProgressTracker state={state} /> : null}
      {!state.running && state.query && canRetryWithOwnKey(state.error) ? (
        <OwnKeyRetry onRetry={(key) => generate(state.query!, key)} />
      ) : null}
    </div>
  );
}
