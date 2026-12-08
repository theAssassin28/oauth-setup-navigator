import { CheckCircle2, BookOpen, Users, HelpCircle, Globe, Lock, ShieldAlert, Link2Off, CircleDashed } from "lucide-react";
import type { Confidence, Difficulty, UrlStatus } from "@/lib/types";
import { CONFIDENCE_LABEL, URL_STATUS_LABEL } from "@/lib/markdownExport";

/** Every badge pairs color with an icon AND written text, so meaning never relies on color alone. */

const CONF_STYLE: Record<Confidence, { cls: string; Icon: typeof CheckCircle2; title: string }> = {
  tested_live: { cls: "bg-ok-soft text-ok border-ok/25", Icon: CheckCircle2, title: "Checked by a live HTTP request" },
  official_docs: { cls: "bg-info-soft text-info border-info/25", Icon: BookOpen, title: "From the provider's or Composio's official docs" },
  community: { cls: "bg-warn-soft text-warn border-warn/25", Icon: Users, title: "From community sources (blogs, forums)" },
  unverified: { cls: "bg-neutral-soft text-neutral border-border-strong", Icon: HelpCircle, title: "Could not be verified; treat as a lead, not a fact" },
};

export function EvidenceBadge({ confidence, className = "" }: { confidence: Confidence; className?: string }) {
  const { cls, Icon, title } = CONF_STYLE[confidence];
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 ${cls} ${className}`}
    >
      <Icon className="size-3" aria-hidden />
      {CONFIDENCE_LABEL[confidence]}
    </span>
  );
}

const STATUS_STYLE: Record<UrlStatus, { cls: string; Icon: typeof Globe }> = {
  reachable_public: { cls: "bg-ok-soft text-ok border-ok/25", Icon: Globe },
  login_wall: { cls: "bg-info-soft text-info border-info/25", Icon: Lock },
  bot_blocked: { cls: "bg-warn-soft text-warn border-warn/25", Icon: ShieldAlert },
  broken: { cls: "bg-danger-soft text-danger border-danger/25", Icon: Link2Off },
  unchecked: { cls: "bg-neutral-soft text-neutral border-border-strong", Icon: CircleDashed },
};

export function UrlStatusPill({ status, httpStatus }: { status: UrlStatus; httpStatus?: number }) {
  const { cls, Icon } = STATUS_STYLE[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 ${cls}`}>
      <Icon className="size-3" aria-hidden />
      {URL_STATUS_LABEL[status]}
      {httpStatus ? <span className="font-mono opacity-70">{httpStatus}</span> : null}
    </span>
  );
}

const DIFF_STYLE: Record<Difficulty, string> = {
  Easy: "bg-ok-soft text-ok border-ok/25",
  Medium: "bg-info-soft text-info border-info/25",
  Hard: "bg-warn-soft text-warn border-warn/25",
  Gated: "bg-danger-soft text-danger border-danger/25",
};

export function DifficultyPill({ difficulty }: { difficulty: Difficulty }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-4 ${DIFF_STYLE[difficulty]}`}>
      {difficulty}
    </span>
  );
}

export function ManagedAuthPill({ value }: { value: boolean | "unknown" }) {
  const label = value === "unknown" ? "Managed auth: unknown" : value ? "Managed auth: yes" : "Managed auth: no (BYO)";
  const cls =
    value === "unknown"
      ? "bg-neutral-soft text-neutral border-border-strong"
      : value
        ? "bg-ok-soft text-ok border-ok/25"
        : "bg-warn-soft text-warn border-warn/25";
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 ${cls}`}>{label}</span>;
}

export function SeverityPill({ severity }: { severity: "high" | "medium" | "low" }) {
  const cls =
    severity === "high"
      ? "bg-danger-soft text-danger border-danger/25"
      : severity === "medium"
        ? "bg-warn-soft text-warn border-warn/25"
        : "bg-neutral-soft text-neutral border-border-strong";
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase leading-4 tracking-wide ${cls}`}>
      {severity}
    </span>
  );
}
