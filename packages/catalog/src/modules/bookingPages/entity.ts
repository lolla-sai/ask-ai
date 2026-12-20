import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const intakeFieldSchema = z.object({ key: z.string(), label: z.string(), type: z.enum(['text', 'email', 'phone', 'textarea']), required: z.boolean() });

/** The public page for one calendar. Intake fields are part of the page: JSON on the row. */
export const bookingPageSchema = z.object({
  id: z.string(),
  title: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  calendarId: z.string().nullable(),
  intakeFields: z.array(intakeFieldSchema),
  confirmationMessage: z.string(),
  redirectUrl: z.string().nullable(),
  status: z.enum(['draft', 'published']),
  publishedAt: isoDate.nullable(),
  ...timestamps,
});
export type BookingPage = z.infer<typeof bookingPageSchema>;

export const bookingPagesOf = table<BookingPage>('booking_pages');
export const DEFAULT_INTAKE = [
  { key: 'name', label: 'Name', type: 'text' as const, required: true },
  { key: 'email', label: 'Email', type: 'email' as const, required: true },
];
