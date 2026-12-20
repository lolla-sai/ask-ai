import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const attendeeSchema = z.object({ contactId: z.string(), status: z.enum(['invited', 'attended', 'no_show']) });

/**
 * A booked meeting. Attendees are a handful of contacts always shown with the meeting,
 * so they are JSON on the row; the primary contact is also kept in contactId for joins.
 */
export const appointmentSchema = z.object({
  id: z.string(),
  calendarId: z.string(),
  title: z.string(),
  contactId: z.string(),
  hostId: z.string(),
  startAt: isoDate,
  endAt: isoDate,
  status: z.enum(['booked', 'cancelled', 'completed', 'no_show']),
  attendees: z.array(attendeeSchema),
  location: z.string().nullable(),
  cancelReason: z.string().nullable(),
  outcomeNotes: z.string().nullable(),
  ...timestamps,
});
export type Appointment = z.infer<typeof appointmentSchema>;

export const appointmentsOf = table<Appointment>('appointments');
