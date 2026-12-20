import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const prioritySchema = z.enum(['low', 'normal', 'high', 'urgent']);
export const ticketStatusSchema = z.enum(['new', 'open', 'pending', 'on_hold', 'solved', 'closed']);
export const OPEN_STATUSES = ['new', 'open', 'pending', 'on_hold'] as const;

/** The conversation on a ticket (customer messages, replies, internal notes) belongs to it: JSON on the ticket. */
export const threadEntrySchema = z.object({ id: z.string(), type: z.enum(['customer', 'reply', 'internal_note']), authorId: z.string().nullable(), body: z.string(), at: isoDate, emailId: z.string().nullable() });

export const ticketSchema = z.object({
  id: z.string(),
  number: z.string(),
  subject: z.string(),
  contactId: z.string().nullable(),
  requesterEmail: z.string().nullable(),
  channel: z.enum(['email', 'chat', 'phone', 'web']),
  priority: prioritySchema,
  status: ticketStatusSchema,
  ownerId: z.string().nullable(),
  thread: z.array(threadEntrySchema),
  firstResponseAt: isoDate.nullable(),
  solvedAt: isoDate.nullable(),
  ...timestamps,
});
export type Ticket = z.infer<typeof ticketSchema>;

export const ticketsOf = table<Ticket>('tickets');

/** SLA targets in hours by priority (assumption: 24/7 clock, not business hours). */
export const SLA_HOURS: Record<Ticket['priority'], { firstResponse: number; resolution: number }> = {
  urgent: { firstResponse: 1, resolution: 8 },
  high: { firstResponse: 4, resolution: 24 },
  normal: { firstResponse: 8, resolution: 72 },
  low: { firstResponse: 24, resolution: 120 },
};
