import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, conflict, now, slugify } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { bookingPageSchema, bookingPagesOf, DEFAULT_INTAKE, intakeFieldSchema, type BookingPage } from './entity';

const base = { noun: 'booking page', rows: bookingPagesOf, schema: bookingPageSchema, label: (p: BookingPage) => p.title, idKey: 'bookingPageId' };

export const createBookingPage = defineAction({
  id: 'bookingPages.create',
  ref: 'M23.A01',
  title: 'Create booking page',
  description: 'Create a draft public scheduling page (with a URL slug), optionally linked to a calendar. Publish it to accept bookings.',
  kind: 'create',
  input: z.object({ title: z.string().trim().min(1), slug: z.string().trim().optional(), calendarId: z.string().optional(), description: z.string().trim().optional() }),
  output: bookingPageSchema,
  example: { title: 'Book a support call', calendarId: 'cal_0002' },
  async handler(input, ctx) {
    const slug = slugify(input.slug ?? input.title);
    if (bookingPagesOf(ctx).all().some((p) => p.slug === slug)) conflict(`A booking page already uses /${slug}`);
    if (input.calendarId) await lookup(ctx, 'calendars.get', { calendarId: input.calendarId });
    const at = now(ctx);
    const page = bookingPagesOf(ctx).insert({
      id: ctx.ids.next('bkp'), title: input.title, slug, description: input.description ?? null, calendarId: input.calendarId ?? null, intakeFields: DEFAULT_INTAKE,
      confirmationMessage: "You're booked! We've emailed you the details.", redirectUrl: null, status: 'draft', publishedAt: null, createdAt: at, updatedAt: at,
    });
    return ok(page, `Created booking page /${page.slug}`, [{ type: 'booking_page', id: page.id, op: 'create' }]);
  },
});

export const getBookingPage = getAction({ ...base, id: 'bookingPages.get', ref: 'M23.A02', title: 'Get booking page', description: 'Fetch a booking page: slug, linked calendar, intake fields, messages and status.', example: 'bkp_0001' });

export const listBookingPages = searchAction({
  ...base,
  id: 'bookingPages.list',
  ref: 'M23.A03',
  title: 'List booking pages',
  description: 'List booking pages by title/slug, status or calendar.',
  text: (p) => [p.title, p.slug],
  filters: { status: z.enum(['draft', 'published']).optional(), calendarId: z.string().optional() },
  match: (p, f) => (!f.status || p.status === f.status) && (!f.calendarId || p.calendarId === f.calendarId),
});

export const updateBookingPageContent = updateAction({
  ...base,
  id: 'bookingPages.updateContent',
  ref: 'M23.A04',
  title: 'Update booking page content',
  description: "Change a booking page's title or description.",
  fields: { title: z.string().trim().min(1).optional(), description: z.string().trim().optional() },
  example: { bookingPageId: 'bkp_0001', description: 'Pick a time for a 30-minute product demo.' },
  apply: (_p, input) => {
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return Object.keys(patch).length ? patch : null;
  },
  summary: (p) => `Updated booking page ${p.title}`,
});

export const linkBookingCalendar = updateAction({
  ...base,
  id: 'bookingPages.linkCalendar',
  ref: 'M23.A05',
  title: 'Link calendar to booking page',
  description: 'Choose which calendar a booking page books into (its hosts, duration and availability).',
  kind: 'link',
  fields: { calendarId: z.string() },
  example: { bookingPageId: 'bkp_0002', calendarId: 'cal_0002' },
  async apply(p, { calendarId }, ctx) {
    if (p.calendarId === calendarId) return null;
    const cal = await lookup(ctx, 'calendars.get', { calendarId });
    check(!cal.archivedAt, `Calendar ${String(cal.name)} is archived`);
    return { calendarId };
  },
  summary: (p) => `${p.title} books into ${p.calendarId}`,
});

export const setBookingIntakeFields = updateAction({
  ...base,
  id: 'bookingPages.setIntakeFields',
  ref: 'M23.A06',
  title: 'Set booking intake fields',
  description: 'Set the questions people answer when booking. Name and email are always kept.',
  fields: { fields: z.array(intakeFieldSchema.partial({ type: true, required: true })) },
  example: { bookingPageId: 'bkp_0001', fields: [{ key: 'company', label: 'Company' }, { key: 'goals', label: 'What do you want to achieve?', type: 'textarea' }] },
  apply(_p, { fields }) {
    const extra = fields.filter((f) => !DEFAULT_INTAKE.some((d) => d.key === f.key)).map((f) => ({ key: f.key, label: f.label, type: f.type ?? 'text', required: f.required ?? false }));
    return { intakeFields: [...DEFAULT_INTAKE, ...extra] };
  },
  summary: (p) => `${p.title} asks: ${p.intakeFields.map((f) => f.label).join(', ')}`,
});

export const setBookingConfirmation = updateAction({
  ...base,
  id: 'bookingPages.setConfirmationMessage',
  ref: 'M23.A07',
  title: 'Set booking confirmation message',
  description: 'Set the message shown after someone books.',
  fields: { message: z.string().trim().min(1).max(500) },
  example: { bookingPageId: 'bkp_0001', message: 'Thanks! See you soon — check your inbox for the invite.' },
  apply: (p, { message }) => (p.confirmationMessage === message ? null : { confirmationMessage: message }),
  summary: (p) => `${p.title} confirmation: "${p.confirmationMessage}"`,
});

export const setBookingRedirect = updateAction({
  ...base,
  id: 'bookingPages.setRedirectUrl',
  ref: 'M23.A08',
  title: 'Set booking redirect URL',
  description: 'Send people to a URL after booking instead of showing the confirmation message (null to clear).',
  fields: { url: z.url().nullable() },
  example: { bookingPageId: 'bkp_0001', url: 'https://ourco.com/thanks' },
  apply: (p, { url }) => (p.redirectUrl === url ? null : { redirectUrl: url }),
  summary: (p) => `${p.title} redirects to ${p.redirectUrl ?? 'nothing'}`,
});

export const publishBookingPage = transitionAction({
  ...base,
  id: 'bookingPages.publish',
  ref: 'M23.A09',
  title: 'Publish booking page',
  description: 'Make a booking page live at its URL. It needs a linked calendar that is not archived.',
  risk: { external: true },
  from: ['draft'],
  to: 'published',
  example: { bookingPageId: 'bkp_0003' },
  async guard(p, _i, ctx) {
    check(p.calendarId, `${p.title} has no calendar; use bookingPages.linkCalendar`);
    const cal = await lookup(ctx, 'calendars.get', { calendarId: p.calendarId });
    check(!cal.archivedAt, `Calendar ${String(cal.name)} is archived`);
  },
  extra: (_p, _i, ctx) => ({ publishedAt: now(ctx) }),
  summary: (p) => `Published booking page /${p.slug}`,
});

export const unpublishBookingPage = transitionAction({
  ...base,
  id: 'bookingPages.unpublish',
  ref: 'M23.A10',
  title: 'Unpublish booking page',
  description: 'Take a booking page offline. Existing appointments are kept.',
  risk: { external: true, destructive: true },
  from: ['published'],
  to: 'draft',
  example: { bookingPageId: 'bkp_0001' },
  extra: () => ({ publishedAt: null }),
  summary: (p) => `Unpublished /${p.slug}`,
});
