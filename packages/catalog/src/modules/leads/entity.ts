import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const leadStatusSchema = z.enum(['new', 'contacted', 'qualified', 'disqualified', 'converted']);
export const OPEN_LEAD = ['new', 'contacted', 'qualified'] as const;

/**
 * A prospect being qualified. Every lead points at a contact (the person), so
 * conversations, appointments and timelines join on contactId. Name and email
 * are a snapshot taken at capture time for display.
 */
export const leadSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  companyName: z.string().nullable(),
  interest: z.string().nullable(),
  estimatedValue: z.number().nullable(),
  status: leadStatusSchema,
  /** Lower-case channel, e.g. facebook, google_ads, website, referral. */
  source: z.string().nullable(),
  campaignId: z.string().nullable(),
  ownerId: z.string().nullable(),
  score: z.number().int().min(0).max(100),
  /** Answers to qualification questions (budget, authority, need, timeline…). Small: JSON on the row. */
  qualification: z.record(z.string(), z.string()),
  disqualifyReason: z.string().nullable(),
  opportunityId: z.string().nullable(),
  convertedAt: isoDate.nullable(),
  ...timestamps,
});
export type Lead = z.infer<typeof leadSchema>;

export const leadsOf = table<Lead>('leads');
