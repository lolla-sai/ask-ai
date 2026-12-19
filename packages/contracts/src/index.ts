/**
 * Shared contracts between the API and the web app.
 * Everything that crosses the network is defined here once, as a Zod schema,
 * and both sides use the inferred types.
 */
import { z } from 'zod';

// ---------- Action metadata ----------

export const actionKindSchema = z.enum([
  'read',
  'create',
  'update',
  'transition',
  'link',
  'delete',
  'external',
  'draft',
]);
export type ActionKind = z.infer<typeof actionKindSchema>;

export const riskSchema = z.object({
  /** Archive, delete, void, cancel, revoke… always needs confirmation. */
  destructive: z.boolean(),
  /** Visible to customers (send, publish, launch…) — always needs confirmation. */
  external: z.boolean(),
  /** Bulk writes above this many items need confirmation. */
  bulkThreshold: z.number().int().positive(),
});
export type Risk = z.infer<typeof riskSchema>;

// ---------- Action results ----------

export const errorCodeSchema = z.enum([
  'VALIDATION',
  'NOT_FOUND',
  'AMBIGUOUS',
  'PRECONDITION_FAILED',
  'CONFLICT',
  'PERMISSION_DENIED',
  'EXTERNAL_FAILURE',
  'TIMEOUT',
  'RATE_LIMITED',
  'INTERNAL',
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const actionErrorSchema = z.object({
  code: errorCodeSchema,
  message: z.string(),
  retryable: z.boolean(),
  details: z.unknown().optional(),
});
export type ActionErrorPayload = z.infer<typeof actionErrorSchema>;

export const affectedRecordSchema = z.object({
  type: z.string(),
  id: z.string(),
  op: z.enum(['create', 'update', 'archive', 'delete', 'link', 'unlink']),
});
export type AffectedRecord = z.infer<typeof affectedRecordSchema>;

export const actionResultSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    data: z.unknown(),
    summary: z.string(),
    affected: z.array(affectedRecordSchema),
  }),
  z.object({
    ok: z.literal(false),
    error: actionErrorSchema,
  }),
]);
export type ActionResultPayload = z.infer<typeof actionResultSchema>;

// ---------- API: catalog ----------

export const actionSummarySchema = z.object({
  id: z.string(),
  ref: z.string(),
  module: z.string(),
  moduleName: z.string(),
  title: z.string(),
  description: z.string(),
  kind: actionKindSchema,
  risk: riskSchema,
  /** JSON Schema generated from the action's Zod input schema. */
  inputSchema: z.record(z.string(), z.unknown()),
  exampleInput: z.unknown().optional(),
});
export type ActionSummary = z.infer<typeof actionSummarySchema>;

// ---------- API: health ----------

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  modules: z.number().int(),
  actions: z.number().int(),
  time: z.string(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

// ---------- API: invoke an action ----------

export const invokeActionRequestSchema = z.object({
  input: z.unknown().default({}),
});
export type InvokeActionRequest = z.input<typeof invokeActionRequestSchema>;

export const invokeActionResponseSchema = z.object({
  actionId: z.string(),
  durationMs: z.number(),
  result: actionResultSchema,
});
export type InvokeActionResponse = z.infer<typeof invokeActionResponseSchema>;
