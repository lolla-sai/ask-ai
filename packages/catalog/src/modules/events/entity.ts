import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const eventSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  startAt: isoDate,
  endAt: isoDate,
  location: z.string().nullable(),
  capacity: z.number().int(),
  status: z.enum(['scheduled', 'cancelled']),
  ...timestamps,
});
export type Event = z.infer<typeof eventSchema>;

/**
 * Event ↔ contact registrations: many per event, queried per contact too
 * ("what is Sarah registered for"), with their own lifecycle. A join collection.
 */
export const registrationSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  contactId: z.string(),
  status: z.enum(['registered', 'waitlisted', 'cancelled', 'checked_in']),
  registeredAt: isoDate,
  checkedInAt: isoDate.nullable(),
  cancelledAt: isoDate.nullable(),
});
export type Registration = z.infer<typeof registrationSchema>;

export const eventsOf = table<Event>('events');
export const registrationsOf = table<Registration>('event_registrations');
