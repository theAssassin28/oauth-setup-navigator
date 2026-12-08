export type UrlStatus =
  | "reachable_public" // 2xx, not a soft 404
  | "login_wall" // redirect to login/signin/auth/sso, or 401
  | "bot_blocked" // 403/429 or Cloudflare/captcha page
  | "broken" // 404, 5xx, soft 404, or timeout
  | "unchecked";

export type Confidence = "tested_live" | "official_docs" | "community" | "unverified";

export type Difficulty = "Easy" | "Medium" | "Hard" | "Gated";

export interface Metric {
  value: string;
  confidence: Confidence;
  source_ids?: string[];
}

export interface GuideStep {
  step_number: number;
  title: string;
  actor: "human" | "agent_assisted";
  instructions: string;
  portal_url?: string;
  gotcha?: string;
  confidence: Confidence;
  source_ids?: string[];
}

export interface GuideSource {
  id: string; // "s1", "s2", ...
  label: string;
  url: string; // Final resolved URL (never a grounding redirect URL)
  type: "official" | "composio" | "community";
  status: UrlStatus;
  http_status?: number;
}

export interface AgentRunLogEntry {
  stage: string;
  action: string;
  result: string;
  ms: number;
}

export interface LiveProbeData {
  domains_tried: string[];
  well_known_found: boolean;
  discovery_url?: string;
  authorization_endpoint?: string;
  token_endpoint?: string;
  scopes_supported?: string[];
  code_challenge_methods_supported?: string[];
}

export interface OAuthGuide {
  slug: string;
  app_name: string;
  website: string;
  generated_by: "curated" | "live_agent";
  generated_at: string; // ISO timestamp
  last_verified_at: string; // YYYY-MM-DD
  model?: string; // live guides only

  next_action: string; // The single first thing the developer should do now

  composio_context: {
    managed_auth_available: boolean | "unknown";
    triage_recommendation: string;
    migration_warning: string;
    redirect_uri_note: string;
  };

  summary_metrics: {
    difficulty: Difficulty;
    difficulty_reason: string;
    setup_effort: Metric;
    approval_wait: Metric;
    cost_or_tier_gate: Metric;
  };

  agent_vs_human: {
    agent_can_prepare: string[];
    human_required: string[];
  };

  steps: GuideStep[];

  copyable_artifact?: {
    title: string;
    language: "yaml" | "json" | "text";
    content: string;
    confidence: Confidence;
  };

  blockers_and_workarounds: Array<{
    blocker: string;
    severity: "high" | "medium" | "low";
    workaround: string;
    confidence: Confidence;
  }>;

  field_notes?: Array<{
    docs_say: string;
    reality: string;
    verified_on: string;
    evidence_path?: string;
  }>;

  verification_log: {
    tested_live: string[];
    sourced_from_docs: string[];
    could_not_verify: string[];
  };

  sources: GuideSource[];

  live_probe_data?: LiveProbeData;

  agent_run_log: AgentRunLogEntry[];
}

export interface AppCatalogEntry {
  name: string;
  slug: string;
  website: string;
  category: string;
  curated: boolean;
}

/** NDJSON event streamed from /api/generate */
export interface PipelineEvent {
  stage: "cached" | "rate_limit" | "research" | "probe" | "structure" | "verify" | "complete" | "error";
  status: "start" | "progress" | "done" | "error";
  message: string;
  data?: unknown;
  guide?: OAuthGuide;
}

/**
 * What each stage of one live run actually saw and produced. Recorded for the showcase app so the
 * page can show the backend's work, not just the finished guide.
 */
export interface RunTrace {
  query: string;
  slug: string;
  recorded_at: string;
  /** "recorded" = captured by the pipeline; "reconstructed" = rebuilt from a guide's agent_run_log. */
  origin: "recorded" | "reconstructed";
  models: { research: string; structure: string };
  research: { ms: number; attempts?: number; queries: string[]; query_count: number; grounding_chunks: number; sources_found: number; brief_excerpt?: string };
  probe: { ms: number; domains_tried: string[]; discovery_url?: string; found: boolean };
  composio: { ms: number; found: boolean; toolkit_slug?: string; managed: boolean | "unknown"; page_url?: string };
  structure: { ms: number; repaired: boolean; sources_offered: number; sources_kept: number };
  verify: { ms: number; summary: string; checks: { url: string; status: UrlStatus; http_status?: number; reason?: string }[] };
  total_ms: number;
}

export interface ShowcaseRun {
  guide: OAuthGuide;
  trace: RunTrace;
}
