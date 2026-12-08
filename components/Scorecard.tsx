import { Gauge, Timer, Hourglass, CreditCard } from "lucide-react";
import type { Metric, OAuthGuide } from "@/lib/types";
import { DifficultyPill, EvidenceBadge } from "./EvidenceBadge";
import { SourceRefs } from "./SourceRefs";

function Card({
  label,
  Icon,
  children,
  footer,
}: {
  label: string;
  Icon: typeof Gauge;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-bg p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-subtle">
        <Icon className="size-3.5" aria-hidden /> {label}
      </p>
      <div className="mt-2 flex-1 text-sm leading-relaxed">{children}</div>
      {footer ? <div className="mt-3 flex flex-wrap items-center gap-1.5">{footer}</div> : null}
    </div>
  );
}

function MetricCard({ label, Icon, metric, sources }: { label: string; Icon: typeof Gauge; metric: Metric; sources: OAuthGuide["sources"] }) {
  return (
    <Card label={label} Icon={Icon} footer={<><EvidenceBadge confidence={metric.confidence} /><SourceRefs ids={metric.source_ids} sources={sources} /></>}>
      {metric.value}
    </Card>
  );
}

export function Scorecard({ guide }: { guide: OAuthGuide }) {
  const m = guide.summary_metrics;
  return (
    <section aria-labelledby="scorecard">
      <h2 id="scorecard" className="sr-only">Scorecard</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card label="Difficulty" Icon={Gauge} footer={<DifficultyPill difficulty={m.difficulty} />}>
          <span className="text-lg font-semibold">{m.difficulty}</span>
          <p className="mt-1 text-muted">{m.difficulty_reason}</p>
        </Card>
        <MetricCard label="Setup effort" Icon={Timer} metric={m.setup_effort} sources={guide.sources} />
        <MetricCard label="Approval wait" Icon={Hourglass} metric={m.approval_wait} sources={guide.sources} />
        <MetricCard label="Cost / tier gate" Icon={CreditCard} metric={m.cost_or_tier_gate} sources={guide.sources} />
      </div>
    </section>
  );
}
