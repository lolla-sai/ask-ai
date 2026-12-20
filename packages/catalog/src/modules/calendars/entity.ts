import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

/** Booking settings of a calendar. Hosts are a short list of user ids, always read with the calendar: JSON. */
export const calendarSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  timezone: z.string(),
  hostIds: z.array(z.string()),
  durationMinutes: z.number().int(),
  bufferBeforeMinutes: z.number().int(),
  bufferAfterMinutes: z.number().int(),
  visibility: z.enum(['public', 'internal', 'private']),
  ...timestamps,
  archivedAt: isoDate.nullable(),
});
export type Calendar = z.infer<typeof calendarSchema>;

export const calendarsOf = table<Calendar>('calendars');

export const isTimezone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
