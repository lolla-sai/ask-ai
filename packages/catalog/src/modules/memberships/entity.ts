import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const entitlementSchema = z.object({ type: z.enum(['course', 'community']), resourceId: z.string(), label: z.string() });

/** A plan bundles access to courses and communities. Entitlements are a short list: JSON on the plan. */
export const planSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  entitlements: z.array(entitlementSchema),
  priceId: z.string().nullable(),
  status: z.enum(['active', 'archived']),
  ...timestamps,
});
export type Plan = z.infer<typeof planSchema>;

/** Contact ↔ plan grants are many-to-many and queried both ways: their own collection. */
export const grantSchema = z.object({
  id: z.string(),
  planId: z.string(),
  contactId: z.string(),
  status: z.enum(['active', 'revoked']),
  grantedAt: isoDate,
  expiresAt: isoDate.nullable(),
  revokedAt: isoDate.nullable(),
  revokeReason: z.string().nullable(),
});
export type Grant = z.infer<typeof grantSchema>;

export const plansOf = table<Plan>('membership_plans');
export const grantsOf = table<Grant>('membership_grants');
