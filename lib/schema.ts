import { z } from "zod";
import type { OAuthGuide, AppCatalogEntry } from "./types";

export const UrlStatusSchema = z.enum([
  "reachable_public",
  "login_wall",
  "bot_blocked",
  "broken",
  "unchecked",
]);

export const ConfidenceSchema = z.enum(["tested_live", "official_docs", "community", "unverified"]);

const nonEmpty = z.string().trim().min(1);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

export const MetricSchema = z.object({
  value: nonEmpty,
  confidence: ConfidenceSchema,
  source_ids: z.array(z.string()).optional(),
});

export const StepSchema = z.object({
  step_number: z.number().int().positive(),
  title: nonEmpty,
  actor: z.enum(["human", "agent_assisted"]),
  instructions: nonEmpty,
  portal_url: z.url().optional(),
  gotcha: z.string().optional(),
  confidence: ConfidenceSchema,
  source_ids: z.array(z.string()).optional(),
});

export const SourceSchema = z.object({
  id: z.string().regex(/^s\d+$/, 'Source ids look like "s1"'),
  label: nonEmpty,
  url: z.url(),
  type: z.enum(["official", "composio", "community"]),
  status: UrlStatusSchema,
  http_status: z.number().int().optional(),
});

export const OAuthGuideSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "slug must be kebab-case"),
    app_name: nonEmpty,
    website: z.url(),
    generated_by: z.enum(["curated", "live_agent"]),
    generated_at: z.iso.datetime({ offset: true }),
    last_verified_at: isoDate,
    model: z.string().optional(),

    next_action: nonEmpty,

    composio_context: z.object({
      managed_auth_available: z.union([z.boolean(), z.literal("unknown")]),
      triage_recommendation: nonEmpty,
      migration_warning: nonEmpty,
      redirect_uri_note: nonEmpty,
    }),

    summary_metrics: z.object({
      difficulty: z.enum(["Easy", "Medium", "Hard", "Gated"]),
      difficulty_reason: nonEmpty,
      setup_effort: MetricSchema,
      approval_wait: MetricSchema,
      cost_or_tier_gate: MetricSchema,
    }),

    agent_vs_human: z.object({
      agent_can_prepare: z.array(nonEmpty),
      human_required: z.array(nonEmpty),
    }),

    steps: z.array(StepSchema).min(1),

    copyable_artifact: z
      .object({
        title: nonEmpty,
        language: z.enum(["yaml", "json", "text"]),
        content: nonEmpty,
        confidence: ConfidenceSchema,
      })
      .optional(),

    blockers_and_workarounds: z.array(
      z.object({
        blocker: nonEmpty,
        severity: z.enum(["high", "medium", "low"]),
        workaround: nonEmpty,
        confidence: ConfidenceSchema,
      }),
    ),

    field_notes: z
      .array(
        z.object({
          docs_say: nonEmpty,
          reality: nonEmpty,
          verified_on: isoDate,
          evidence_path: z.string().optional(),
        }),
      )
      .optional(),

    verification_log: z.object({
      tested_live: z.array(z.string()),
      sourced_from_docs: z.array(z.string()),
      could_not_verify: z.array(z.string()),
    }),

    sources: z.array(SourceSchema),

    live_probe_data: z
      .object({
        domains_tried: z.array(z.string()),
        well_known_found: z.boolean(),
        discovery_url: z.string().optional(),
        authorization_endpoint: z.string().optional(),
        token_endpoint: z.string().optional(),
        scopes_supported: z.array(z.string()).optional(),
        code_challenge_methods_supported: z.array(z.string()).optional(),
      })
      .optional(),

    agent_run_log: z.array(
      z.object({
        stage: z.string(),
        action: z.string(),
        result: z.string(),
        ms: z.number().nonnegative(),
      }),
    ),
  })
  .superRefine((g, ctx) => {
    // Every referenced source id must exist in sources[].
    const ids = new Set(g.sources.map((s) => s.id));
    const check = (refs: string[] | undefined, path: (string | number)[]) => {
      for (const r of refs ?? []) {
        if (!ids.has(r)) {
          ctx.addIssue({ code: "custom", path, message: `Unknown source id "${r}"` });
        }
      }
    };
    check(g.summary_metrics.setup_effort.source_ids, ["summary_metrics", "setup_effort", "source_ids"]);
    check(g.summary_metrics.approval_wait.source_ids, ["summary_metrics", "approval_wait", "source_ids"]);
    check(g.summary_metrics.cost_or_tier_gate.source_ids, ["summary_metrics", "cost_or_tier_gate", "source_ids"]);
    g.steps.forEach((s, i) => check(s.source_ids, ["steps", i, "source_ids"]));
    if (ids.size !== g.sources.length) {
      ctx.addIssue({ code: "custom", path: ["sources"], message: "Duplicate source ids" });
    }
    g.steps.forEach((s, i) => {
      if (s.step_number !== i + 1) {
        ctx.addIssue({ code: "custom", path: ["steps", i, "step_number"], message: `Expected step_number ${i + 1}` });
      }
    });
  });

export const AppCatalogEntrySchema = z.object({
  name: nonEmpty,
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  website: z.url(),
  category: nonEmpty,
  curated: z.boolean(),
});

export const AppCatalogSchema = z
  .array(AppCatalogEntrySchema)
  .superRefine((apps, ctx) => {
    const seen = new Set<string>();
    apps.forEach((a, i) => {
      if (seen.has(a.slug)) ctx.addIssue({ code: "custom", path: [i, "slug"], message: `Duplicate slug ${a.slug}` });
      seen.add(a.slug);
    });
  });

/** Readable, one-line-per-issue rendering of a zod error (used for repair retries + UI). */
export function formatZodError(err: z.ZodError): string {
  return err.issues.map((i) => `- ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
}

// Compile-time guarantee that the zod schema and the TS interface never drift apart.
type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const _guideMatches: Equals<z.infer<typeof OAuthGuideSchema>, OAuthGuide> = true;
const _appMatches: Equals<z.infer<typeof AppCatalogEntrySchema>, AppCatalogEntry> = true;
void _guideMatches;
void _appMatches;
