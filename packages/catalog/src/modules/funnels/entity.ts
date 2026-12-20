import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { statusSchema } from '../../shared/content';

export const stepTypeSchema = z.enum(['optin', 'sales', 'checkout', 'upsell', 'webinar', 'thank_you']);
/** Steps are the ordered journey: JSON on the funnel, each pointing at a landing page. */
export const funnelStepSchema = z.object({ id: z.string(), name: z.string(), type: stepTypeSchema, landingPageId: z.string().nullable() });
export const goalSchema = z.object({ type: z.enum(['form_submission', 'purchase', 'booking', 'event_registration']), targetId: z.string().nullable().describe('Form, product, calendar or event id') });

export const funnelSchema = z.object({
  id: z.string(),
  name: z.string(),
  steps: z.array(funnelStepSchema),
  goal: goalSchema.nullable(),
  status: statusSchema,
  publishedAt: isoDate.nullable(),
  ...timestamps,
});
export type Funnel = z.infer<typeof funnelSchema>;

export const funnelsOf = table<Funnel>('funnels');
