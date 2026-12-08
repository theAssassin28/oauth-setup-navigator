import { CheckCircle2, BookOpen, Users, HelpCircle, Globe, Lock, ShieldAlert, Link2Off, CircleDashed } from "lucide-react";
import type { Confidence, Difficulty, UrlStatus } from "@/lib/types";
import { CONFIDENCE_LABEL, URL_STATUS_LABEL } from "@/lib/markdownExport";

/** Every badge pairs color with an icon AND written text, so meaning never relies on color alone. */

const CONF_STYLE: Record<Confidence, { cls: string; Icon: typeof CheckCircle2; title: string }> = {
  tested_live: { cls: "border-border text-ok", Icon: CheckCircle2, title: "Checked by a live HTTP request" },
  official_docs: { cls: "border-border text-info", Icon: BookOpen, title: "From the provider's or Composio's official docs" },
  community: { cls: "border-border text-warn", Icon: Users, title: "From community sources (blogs, forums)" },
  unverified: { cls: "border-border text-neutral", Icon: HelpCircle, title: "Could not be verified; treat as a lead, not a fact" },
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
  reachable_public: { cls: "border-border text-ok", Icon: Globe },
  login_wall: { cls: "border-border text-info", Icon: Lock },
  bot_blocked: { cls: "border-border text-warn", Icon: ShieldAlert },
  broken: { cls: "border-border text-danger", Icon: Link2Off },
  unchecked: { cls: "border-border text-neutral", Icon: CircleDashed },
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
  Easy: "border-border text-ok",
  Medium: "border-border text-info",
  Hard: "border-border text-warn",
  Gated: "border-border text-danger",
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
      ? "border-border text-neutral"
      : value
        ? "border-border text-ok"
        : "border-border text-warn";
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 ${cls}`}>{label}</span>;
}

export function SeverityPill({ severity }: { severity: "high" | "medium" | "low" }) {
  const cls =
    severity === "high"
      ? "border-border text-danger"
      : severity === "medium"
        ? "border-border text-warn"
        : "border-border text-neutral";
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase leading-4 tracking-wide ${cls}`}>
      {severity}
    </span>
  );
}
