import { AlertTriangle, CornerDownRight, Link as LinkIcon } from "lucide-react";
import type { OAuthGuide } from "@/lib/types";
import { ManagedAuthPill } from "./EvidenceBadge";

export function TriageCallout({ ctx }: { ctx: OAuthGuide["composio_context"] }) {
  const verdict =
    ctx.managed_auth_available === true
      ? "Probably not yet: Composio has a managed app you can ship on."
      : ctx.managed_auth_available === false
        ? "Yes: Composio has no managed app for this toolkit, so you bring your own."
        : "Unclear: we couldn't confirm whether Composio offers managed auth here.";

  return (
    <section aria-labelledby="triage" className="rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="triage" className="text-base font-semibold">Do you need your own OAuth app right now?</h2>
        <ManagedAuthPill value={ctx.managed_auth_available} />
      </div>
      <p className="mt-2 font-medium">{verdict}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted">{ctx.triage_recommendation}</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-warn/30 bg-warn-soft p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-warn">
            <AlertTriangle className="size-3.5" aria-hidden /> Switching later costs reconnects
          </p>
          <p className="mt-1 text-sm leading-relaxed text-fg">{ctx.migration_warning}</p>
        </div>
        <div className="rounded-lg border border-border bg-bg p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            <LinkIcon className="size-3.5" aria-hidden /> Redirect URI
          </p>
          <p className="mt-1 text-sm leading-relaxed text-fg">
            <CornerDownRight className="mr-1 inline size-3.5 text-subtle" aria-hidden />
            {ctx.redirect_uri_note}
          </p>
        </div>
      </div>
    </section>
  );
}
