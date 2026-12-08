import type { Confidence, OAuthGuide, UrlStatus } from "./types";

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  tested_live: "Tested live",
  official_docs: "Official docs",
  community: "Community",
  unverified: "Unverified",
};

export const URL_STATUS_LABEL: Record<UrlStatus, string> = {
  reachable_public: "Public",
  login_wall: "Login wall",
  bot_blocked: "Bot protected",
  broken: "Broken",
  unchecked: "Unchecked",
};

function managedLabel(v: boolean | "unknown"): string {
  return v === "unknown" ? "Unknown" : v ? "Yes" : "No";
}

function refs(ids: string[] | undefined): string {
  return ids && ids.length ? ` [${ids.join(", ")}]` : "";
}

/**
 * Clean Markdown that pastes well into Slack, Notion, Linear and GitHub.
 * Avoids HTML and deeply nested lists (Slack flattens them).
 */
export function guideToMarkdown(g: OAuthGuide, shareUrl?: string): string {
  const L: string[] = [];
  const m = g.summary_metrics;
  const provenance =
    g.generated_by === "curated"
      ? `Curated guide, verified ${g.last_verified_at}`
      : `Live agent guide, generated ${g.generated_at.slice(0, 10)}${g.model ? ` with ${g.model}` : ""}`;

  L.push(`# ${g.app_name}: OAuth app setup guide`);
  L.push("");
  L.push(`_${provenance}${shareUrl ? ` · ${shareUrl}` : ""}_`);
  L.push("");
  L.push(`**Next action:** ${g.next_action}`);
  L.push("");

  L.push(`## Do you need your own OAuth app right now?`);
  L.push(`- **Composio managed auth available:** ${managedLabel(g.composio_context.managed_auth_available)}`);
  L.push(`- **Recommendation:** ${g.composio_context.triage_recommendation}`);
  L.push(`- **Migration warning:** ${g.composio_context.migration_warning}`);
  L.push(`- **Redirect URI:** ${g.composio_context.redirect_uri_note}`);
  L.push("");

  L.push(`## Scorecard`);
  L.push(`| Metric | Value | Confidence |`);
  L.push(`|---|---|---|`);
  L.push(`| Difficulty | ${m.difficulty}: ${m.difficulty_reason} | n/a |`);
  L.push(`| Setup effort | ${m.setup_effort.value}${refs(m.setup_effort.source_ids)} | ${CONFIDENCE_LABEL[m.setup_effort.confidence]} |`);
  L.push(`| Approval wait | ${m.approval_wait.value}${refs(m.approval_wait.source_ids)} | ${CONFIDENCE_LABEL[m.approval_wait.confidence]} |`);
  L.push(`| Cost / tier gate | ${m.cost_or_tier_gate.value}${refs(m.cost_or_tier_gate.source_ids)} | ${CONFIDENCE_LABEL[m.cost_or_tier_gate.confidence]} |`);
  L.push("");

  L.push(`## Agent vs. human`);
  L.push(`**An agent can prepare:**`);
  g.agent_vs_human.agent_can_prepare.forEach((x) => L.push(`- ${x}`));
  L.push("");
  L.push(`**You must do:**`);
  g.agent_vs_human.human_required.forEach((x) => L.push(`- ${x}`));
  L.push("");

  L.push(`## Step-by-step`);
  for (const s of g.steps) {
    const who = s.actor === "human" ? "You" : "Agent-assisted";
    L.push(`**${s.step_number}. ${s.title}** (${who} · ${CONFIDENCE_LABEL[s.confidence]})${refs(s.source_ids)}`);
    L.push(s.instructions);
    if (s.portal_url) L.push(`Portal: ${s.portal_url}`);
    if (s.gotcha) L.push(`> ⚠️ Gotcha: ${s.gotcha}`);
    L.push("");
  }

  if (g.copyable_artifact) {
    L.push(`## ${g.copyable_artifact.title}`);
    L.push("```" + g.copyable_artifact.language);
    L.push(g.copyable_artifact.content.trimEnd());
    L.push("```");
    L.push("");
  }

  if (g.blockers_and_workarounds.length) {
    L.push(`## Blockers & workarounds`);
    for (const b of g.blockers_and_workarounds) {
      L.push(`- **[${b.severity.toUpperCase()}] ${b.blocker}**: ${b.workaround} _(${CONFIDENCE_LABEL[b.confidence]})_`);
    }
    L.push("");
  }

  if (g.field_notes && g.field_notes.length) {
    L.push(`## Field notes: docs vs. reality`);
    for (const f of g.field_notes) {
      L.push(`- **Docs say:** ${f.docs_say}`);
      L.push(`  **Reality (${f.verified_on}):** ${f.reality}`);
    }
    L.push("");
  }

  const v = g.verification_log;
  if (v.could_not_verify.length) {
    L.push(`## Could not verify`);
    v.could_not_verify.forEach((x) => L.push(`- ${x}`));
    L.push("");
  }

  if (g.sources.length) {
    L.push(`## Sources`);
    for (const s of g.sources) {
      L.push(`- [${s.id}] ${s.label} (${s.type}, ${URL_STATUS_LABEL[s.status]}): ${s.url}`);
    }
  }

  return L.join("\n").trim() + "\n";
}
