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

export const AuditFieldSchema = z.object({
  field: z.enum(AUDIT_FIELDS),
  curated_value: z.string(),
  live_value: z.string(),
  result: AuditResultSchema,
  method: z.string(), // how the comparison was decided (rule or reviewer)
  note: z.string(), // left blank for manual commentary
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

export const AuditReportSchema = z.object({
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

export type AuditReport = z.infer<typeof AuditReportSchema>;
export type AuditApp = z.infer<typeof AuditAppSchema>;
export type AuditField = z.infer<typeof AuditFieldSchema>;
