import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { ruleSchema } from '../../shared/rules';

export const eventTypes = [
  'contact.created', 'lead.created', 'lead.status_changed', 'form.submitted', 'survey.completed',
  'appointment.booked', 'appointment.cancelled', 'invoice.overdue', 'payment.received', 'tag.applied',
  'ticket.created', 'opportunity.stage_changed',
] as const;
export const eventTypeSchema = z.enum(eventTypes);

export const triggerSchema = z.object({
  id: z.string(),
  name: z.string(),
  eventType: eventTypeSchema,
  /** Rules on the event payload; all must match. */
  conditions: z.array(ruleSchema),
  workflowId: z.string().nullable(),
  enabled: z.boolean(),
  ...timestamps,
});
export type Trigger = z.infer<typeof triggerSchema>;

/** Every time a trigger saw an event (real or test). Grows forever: its own collection. */
export const firingSchema = z.object({
  id: z.string(),
  triggerId: z.string(),
  eventType: eventTypeSchema,
  payload: z.record(z.string(), z.unknown()),
  matched: z.boolean(),
  test: z.boolean(),
  workflowId: z.string().nullable(),
  firedAt: isoDate,
});
export type Firing = z.infer<typeof firingSchema>;

export const triggersOf = table<Trigger>('event_triggers');
export const firingsOf = table<Firing>('trigger_firings');
