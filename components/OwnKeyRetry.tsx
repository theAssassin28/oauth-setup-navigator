"use client";

import { useId, useState } from "react";
import { KeyRound } from "lucide-react";

/**
 * Shown when the shared Gemini quota is spent: lets a reviewer run this one generation with their
 * own free key. The key stays in this component's state and is sent once, in a request header.
 */
export function OwnKeyRetry({ onRetry, disabled }: { onRetry: (key: string) => void; disabled?: boolean }) {
  const [key, setKey] = useState("");
  const id = useId();
  const valid = /^[A-Za-z0-9_-]{30,64}$/.test(key.trim());

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onRetry(key.trim());
      }}
      className="border border-border bg-surface p-4"
    >
      <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
        <KeyRound className="size-4" aria-hidden /> Run it with your own Gemini key
      </label>
      <p className="mt-1 text-xs text-muted">
        Free from{" "}
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-fg underline underline-offset-4">
          aistudio.google.com/apikey
        </a>
        . Sent once to this site&apos;s server for this run only. It isn&apos;t stored, logged or cached, and the page forgets it when you leave.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id={id}
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="AIza…"
          autoComplete="off"
          spellCheck={false}
          className="h-10 flex-1 rounded-full border border-border-strong bg-bg px-4 font-mono text-[13px] outline-none focus:border-fg"
        />
        <button type="submit" disabled={disabled || !valid} className="btn-secondary h-10 justify-center">
          Retry with my key
        </button>
      </div>
    </form>
  );
}
