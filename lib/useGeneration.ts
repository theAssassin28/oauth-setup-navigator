"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { OAuthGuide, PipelineEvent, RunTrace } from "./types";

export const STAGES = [
  { key: "research", label: "Research", hint: "Grounded Google Search" },
  { key: "probe", label: "Probe", hint: ".well-known discovery" },
  { key: "structure", label: "Structure", hint: "JSON schema + zod" },
  { key: "verify", label: "Verify", hint: "Live URL checks" },
] as const;
export type StageKey = (typeof STAGES)[number]["key"];

export interface StageState {
  status: "pending" | "running" | "done" | "error";
  message?: string;
  startedAt?: number;
  ms?: number;
}

const initialStages = (): Record<StageKey, StageState> => ({
  research: { status: "pending" },
  probe: { status: "pending" },
  structure: { status: "pending" },
  verify: { status: "pending" },
});

export interface GenerationState {
  running: boolean;
  query: string | null;
  stages: Record<StageKey, StageState>;
  error: string | null;
  notice: string | null; // e.g. cached / rate limit
  elapsedMs: number;
  guide: OAuthGuide | null;
  trace: RunTrace | null;
}

/** Client hook that POSTs to /api/generate and folds the NDJSON event stream into UI state. */
export function useGeneration() {
  const [state, setState] = useState<GenerationState>({
    running: false,
    query: null,
    stages: initialStages(),
    error: null,
    notice: null,
    elapsedMs: 0,
    guide: null,
    trace: null,
  });
  const startRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  // elapsed timer
  useEffect(() => {
    if (!state.running) return;
    const id = setInterval(() => setState((s) => ({ ...s, elapsedMs: Date.now() - startRef.current })), 100);
    return () => clearInterval(id);
  }, [state.running]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const apply = useCallback((e: PipelineEvent) => {
    setState((s) => {
      const next: GenerationState = { ...s, stages: { ...s.stages } };
      const key = e.stage as StageKey;
      if (key in next.stages) {
        const prev = next.stages[key];
        if (e.status === "start") next.stages[key] = { status: "running", message: e.message, startedAt: Date.now() };
        else if (e.status === "done") next.stages[key] = { status: "done", message: e.message, ms: prev.startedAt ? Date.now() - prev.startedAt : undefined };
        else if (e.status === "error") {
          next.stages[key] = { ...prev, status: "error", message: e.message };
          next.error = e.message;
        } else next.stages[key] = { ...prev, message: e.message };
      }
      if (e.stage === "cached" && e.guide) {
        next.notice = e.message;
        next.guide = e.guide;
      }
      if (e.stage === "complete" && e.guide) {
        next.guide = e.guide;
        const d = e.data as { trace?: RunTrace; saved?: boolean } | undefined;
        if (d?.trace) next.trace = d.trace;
        if (d?.saved === false)
          next.notice = "This run is shown only to you: it cites fewer official sources than the run visitors see, so that one was kept.";
      }
      if (e.stage === "rate_limit" || e.stage === "error") next.error = e.message;
      return next;
    });
  }, []);

  const start = useCallback(
    async (query: string, force = false, showcase = false, ownKey?: string): Promise<OAuthGuide | null> => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      startRef.current = Date.now();
      setState({ running: true, query, stages: initialStages(), error: null, notice: null, elapsedMs: 0, guide: null, trace: null });

      let guide: OAuthGuide | null = null;
      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          // A visitor's own Gemini key goes in a header for this one request; it is never stored.
          headers: { "content-type": "application/json", ...(ownKey ? { "x-gemini-key": ownKey } : {}) },
          body: JSON.stringify({ query, force, ...(showcase ? { showcase: true } : {}) }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? `Request failed (${res.status})`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (value) buf += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            try {
              const evt = JSON.parse(line) as PipelineEvent;
              if (evt.guide) guide = evt.guide;
              apply(evt);
            } catch {
              /* ignore partial/garbled line */
            }
          }
          if (done) break;
        }
      } catch (e) {
        if (controller.signal.aborted) return null;
        const msg = e instanceof Error ? e.message : "Network error";
        setState((s) => ({ ...s, error: msg }));
      } finally {
        setState((s) => ({ ...s, running: false, elapsedMs: Date.now() - startRef.current }));
      }
      return guide;
    },
    [apply],
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setState({ running: false, query: null, stages: initialStages(), error: null, notice: null, elapsedMs: 0, guide: null, trace: null });
  }, []);

  return { state, start, reset };
}

/** Errors a visitor can get past with their own Gemini key (shared quota spent, overload, no server key). */
export function canRetryWithOwnKey(error: string | null): boolean {
  return !!error && /quota|rate limit|overloaded|isn't configured|rejected the API key/i.test(error);
}
