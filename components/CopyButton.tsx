"use client";

import { useState } from "react";
import { Check, Copy, FileText, Link2 } from "lucide-react";

const ICONS = { copy: Copy, link: Link2, markdown: FileText } as const;

/** Serializable props only, so server components can render it. Pass `text`, or `currentUrl` to copy the page URL. */
export function CopyButton({
  text,
  currentUrl = false,
  label = "Copy",
  copiedLabel = "Copied",
  variant = "copy",
}: {
  text?: string;
  currentUrl?: boolean;
  label?: string;
  copiedLabel?: string;
  variant?: keyof typeof ICONS;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const Icon = ICONS[variant];

  async function onClick() {
    try {
      await navigator.clipboard.writeText(currentUrl ? window.location.href : (text ?? ""));
      setState("copied");
      setTimeout(() => setState("idle"), 1600);
    } catch {
      setState("failed");
    }
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-surface-2"
    >
      {state === "copied" ? <Check className="size-3.5 text-ok" aria-hidden /> : <Icon className="size-3.5" aria-hidden />}
      <span aria-live="polite">{state === "failed" ? "Copy failed" : state === "copied" ? copiedLabel : label}</span>
    </button>
  );
}
