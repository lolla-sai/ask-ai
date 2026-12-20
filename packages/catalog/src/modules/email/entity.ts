import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const emailStatusSchema = z.enum(['draft', 'scheduled', 'sent', 'delivered', 'opened', 'bounced', 'cancelled', 'received']);

/**
 * One row per email, either direction. `category` and `relatedId` say what it was about
 * (e.g. category "invoice_reminder", relatedId "inv_0001"), so history questions like
 * "who was reminded this week" are a simple filter.
 */
export const emailSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  conversationId: z.string().nullable(),
  direction: z.enum(['outbound', 'inbound']),
  to: z.string(),
  subject: z.string(),
  body: z.string(),
  status: emailStatusSchema,
  templateId: z.string().nullable(),
  category: z.string().nullable(),
  relatedId: z.string().nullable(),
  scheduledAt: isoDate.nullable(),
  sentAt: isoDate.nullable(),
  deliveredAt: isoDate.nullable(),
  openedAt: isoDate.nullable(),
  failureReason: z.string().nullable(),
  ...timestamps,
});
export type Email = z.infer<typeof emailSchema>;

export const emailsOf = table<Email>('emails');
export const FROM_ADDRESS = 'hello@ourco.com';
