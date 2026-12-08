import { ChevronRight, ExternalLink, Radar, ScrollText, Timer } from "lucide-react";
import type { OAuthGuide, UrlStatus } from "@/lib/types";
import { EvidenceBadge, UrlStatusPill } from "./EvidenceBadge";

function LogColumn({ title, items, kind }: { title: string; items: string[]; kind: "tested_live" | "official_docs" | "unverified" }) {
  return (
    <div className="rounded-lg border border-border bg-bg p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{title}</h4>
        <EvidenceBadge confidence={kind} />
      </div>
      {items.length ? (
        <ul className="mt-2 space-y-1.5 text-sm text-muted">
          {items.map((x, i) => (
            <li key={i} className="leading-snug">• {x}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-subtle">None.</p>
      )}
    </div>
  );
}

export function VerificationDrawer({ guide }: { guide: OAuthGuide }) {
  const v = guide.verification_log;
  const counts = guide.sources.reduce<Partial<Record<UrlStatus, number>>>((acc, s) => ((acc[s.status] = (acc[s.status] ?? 0) + 1), acc), {});
  const p = guide.live_probe_data;
  const summaryBits = [
    `${guide.sources.length} sources`,
    counts.reachable_public ? `${counts.reachable_public} public` : null,
    counts.login_wall ? `${counts.login_wall} login wall` : null,
    counts.bot_blocked ? `${counts.bot_blocked} bot-protected` : null,
    counts.broken ? `${counts.broken} broken` : null,
    `${v.could_not_verify.length} unverified`,
  ].filter(Boolean);

  return (
    <details id="verification" className="group rounded-xl border border-border bg-surface">
      <summary className="flex cursor-pointer items-center gap-2 px-5 py-4">
        <ChevronRight className="size-4 text-subtle transition-transform group-open:rotate-90" aria-hidden />
        <span className="font-semibold">How this was verified</span>
        <span className="ml-auto hidden text-xs text-subtle sm:block">{summaryBits.join(" · ")}</span>
      </summary>

      <div className="space-y-6 border-t border-border px-5 py-5">
        <section>
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><ScrollText className="size-4" aria-hidden /> Evidence log</h3>
          <div className="grid gap-3 md:grid-cols-3">
            <LogColumn title="Tested live" items={v.tested_live} kind="tested_live" />
            <LogColumn title="From official docs" items={v.sourced_from_docs} kind="official_docs" />
            <LogColumn title="Could not verify" items={v.could_not_verify} kind="unverified" />
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold">Sources (live HTTP status)</h3>
          {guide.sources.length ? (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-bg">
              {guide.sources.map((s) => (
                <li id={`source-${s.id}`} key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                  <span className="font-mono text-xs text-subtle">{s.id}</span>
                  <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 hover:text-accent">
                    <span className="truncate">{s.label}</span>
                    <ExternalLink className="size-3 shrink-0" aria-hidden />
                  </a>
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] capitalize text-muted">{s.type}</span>
                  <span className="ml-auto"><UrlStatusPill status={s.status} httpStatus={s.http_status} /></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-subtle">Search returned no resolvable sources.</p>
          )}
        </section>

        {p ? (
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Radar className="size-4" aria-hidden /> .well-known discovery probe</h3>
            <div className="rounded-lg border border-border bg-bg p-3 text-sm">
              <p className="text-muted">
                Probed <span className="font-mono text-xs">{p.domains_tried.join(", ") || "none"}</span>:{" "}
                {p.well_known_found ? <span className="font-medium text-ok">discovery document found</span> : <span>no discovery document (normal for many SaaS APIs)</span>}
              </p>
              {p.well_known_found ? (
                <dl className="mt-2 grid gap-x-4 gap-y-1 font-mono text-xs sm:grid-cols-[max-content_1fr]">
                  {(
                    [
                      ["discovery_url", p.discovery_url],
                      ["authorization_endpoint", p.authorization_endpoint],
                      ["token_endpoint", p.token_endpoint],
                      ["PKCE methods", p.code_challenge_methods_supported?.join(", ")],
                      ["scopes_supported", p.scopes_supported?.join(", ")],
                    ] as const
                  ).map(([k, val]) =>
                    val ? (
                      <div key={k} className="contents">
                        <dt className="text-subtle">{k}</dt>
                        <dd className="break-all">{val}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
              ) : null}
            </div>
          </section>
        ) : null}

        {guide.agent_run_log.length ? (
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Timer className="size-4" aria-hidden /> Agent run log</h3>
            <div className="overflow-x-auto rounded-lg border border-border bg-bg">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-2 text-xs text-subtle">
                  <tr>
                    <th className="px-3 py-2 font-medium">Stage</th>
                    <th className="px-3 py-2 font-medium">Action</th>
                    <th className="px-3 py-2 font-medium">Result</th>
                    <th className="px-3 py-2 text-right font-medium">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {guide.agent_run_log.map((r, i) => (
                    <tr key={i} className={r.stage === "total" ? "font-medium" : ""}>
                      <td className="px-3 py-2 font-mono text-xs capitalize">{r.stage}</td>
                      <td className="px-3 py-2 text-muted">{r.action}</td>
                      <td className="px-3 py-2 text-muted">{r.result}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs">{(r.ms / 1000).toFixed(1)}s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <p className="text-xs text-subtle">
            {guide.generated_by === "curated"
              ? "Curated guide: researched by hand from official and Composio docs; links checked by the Stage 4 verifier."
              : "No run log recorded."}
          </p>
        )}
      </div>
    </details>
  );
}
