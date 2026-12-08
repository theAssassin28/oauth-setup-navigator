import { z } from "zod";

export const AuditResultSchema = z.enum(["match", "partial", "mismatch", "live_unverified"]);
export type AuditResult = z.infer<typeof AuditResultSchema>;

export const AUDIT_FIELDS = [
  "managed_auth_status",
  "difficulty",
  "approval_wait",
  "cost_or_tier_gate",
  "key_caps",
  "main_blocker",
  "portal_url_reachability",
] as const;

export const AUDIT_FIELD_LABEL: Record<(typeof AUDIT_FIELDS)[number], string> = {
  managed_auth_status: "Managed auth status",
  difficulty: "Difficulty",
  approval_wait: "Approval wait",
  cost_or_tier_gate: "Cost / tier gate",
  key_caps: "Key caps",
  main_blocker: "Main blocker",
  portal_url_reachability: "Portal URL reachability",
};

export const AuditFieldSchema = z.object({
  field: z.enum(AUDIT_FIELDS),
  curated_value: z.string(),
  live_value: z.string(),
  result: AuditResultSchema,
  method: z.string(), // the rule that decided the result
  note: z.string(), // left blank for manual commentary; preserved across re-runs
});

export const AuditAppSchema = z.object({
  slug: z.string(),
  app_name: z.string(),
  live_status: z.enum(["ok", "error"]),
  error: z.string().optional(),
  live_generated_at: z.string().optional(),
  live_duration_ms: z.number().optional(),
  fields: z.array(AuditFieldSchema),
});

export const AuditCompletedSchema = z.object({
  status: z.literal("complete"),
  generated_at: z.string(),
  model: z.string(),
  scoring: z.string(),
  overall: z.object({
    match: z.number(),
    partial: z.number(),
    mismatch: z.number(),
    live_unverified: z.number(),
    agreement_score: z.number().min(0).max(1),
  }),
  apps: z.array(AuditAppSchema),
});

export const AuditNotRunSchema = z.object({
  status: z.literal("not_run"),
  reason: z.string(),
});

export const AuditReportSchema = z.discriminatedUnion("status", [AuditCompletedSchema, AuditNotRunSchema]);

export type AuditReport = z.infer<typeof AuditReportSchema>;
export type AuditCompleted = z.infer<typeof AuditCompletedSchema>;
export type AuditApp = z.infer<typeof AuditAppSchema>;
export type AuditField = z.infer<typeof AuditFieldSchema>;
