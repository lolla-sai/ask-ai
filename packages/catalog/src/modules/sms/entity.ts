import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const smsStatusSchema = z.enum(['draft', 'scheduled', 'sent', 'delivered', 'failed', 'cancelled', 'received']);

/** One row per text message, either direction. conversationId ties it to the contact's thread once it is sent or received. */
export const smsSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  conversationId: z.string().nullable(),
  direction: z.enum(['outbound', 'inbound']),
  to: z.string(),
  body: z.string(),
  status: smsStatusSchema,
  segments: z.number().int(),
  templateId: z.string().nullable(),
  scheduledAt: isoDate.nullable(),
  sentAt: isoDate.nullable(),
  deliveredAt: isoDate.nullable(),
  failureReason: z.string().nullable(),
  ...timestamps,
});
export type Sms = z.infer<typeof smsSchema>;

export const smsOf = table<Sms>('sms_messages');
export const FROM_NUMBER = '+1 555 010 0000';
