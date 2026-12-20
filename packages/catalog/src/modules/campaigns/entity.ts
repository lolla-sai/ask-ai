import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const campaignStatusSchema = z.enum(['draft', 'scheduled', 'active', 'paused', 'completed']);

/** Who receives it: a smart list, everyone with a tag, or explicit contacts. */
export const audienceSchema = z.object({
  type: z.enum(['smart_list', 'tag', 'contacts']),
  smartListId: z.string().nullable(),
  tag: z.string().nullable(),
  contactIds: z.array(z.string()),
});

/** Steps and stats belong to one campaign and are always read with it: JSON on the row. Recipients are snapshotted at launch. */
export const campaignSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: campaignStatusSchema,
  audience: audienceSchema.nullable(),
  steps: z.array(z.object({ id: z.string(), channel: z.enum(['email', 'sms']), templateId: z.string(), delayDays: z.number().int().min(0) })),
  startAt: isoDate.nullable(),
  launchedAt: isoDate.nullable(),
  recipientIds: z.array(z.string()),
  stats: z.object({ recipients: z.number().int(), skipped: z.number().int(), sent: z.number().int(), delivered: z.number().int(), opened: z.number().int(), clicked: z.number().int(), replied: z.number().int() }),
  ...timestamps,
});
export type Campaign = z.infer<typeof campaignSchema>;

export const campaignsOf = table<Campaign>('campaigns');
export const emptyStats = { recipients: 0, skipped: 0, sent: 0, delivered: 0, opened: 0, clicked: 0, replied: 0 };
