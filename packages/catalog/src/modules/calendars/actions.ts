import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { archiveAction, getAction, searchAction, updateAction } from '../../shared/actions';
import { check, conflict, now } from '../../shared/kit';
import { activeUser } from '../../shared/refs';
import { calendarSchema, calendarsOf, isTimezone, type Calendar } from './entity';

const base = { noun: 'calendar', rows: calendarsOf, schema: calendarSchema, label: (c: Calendar) => c.name, idKey: 'calendarId' };
const timezone = z.string().refine(isTimezone, 'Expected an IANA timezone like America/New_York');
const live = (c: Calendar) => check(!c.archivedAt, `${c.name} is archived`);

export const createCalendar = defineAction({
  id: 'calendars.create',
  ref: 'M20.A01',
  title: 'Create calendar',
  description: 'Create a bookable calendar (e.g. "Sales demo") with hosts, meeting length and timezone. Hosts must be active users.',
  kind: 'create',
  input: z.object({
    name: z.string().trim().min(1),
    description: z.string().trim().optional(),
    hostIds: z.array(z.string()).default([]),
    durationMinutes: z.number().int().min(5).max(480).default(30),
    timezone: timezone.default('America/New_York'),
  }),
  output: calendarSchema,
  example: { name: 'Onboarding call', hostIds: ['usr_0004'], durationMinutes: 45 },
  async handler(input, ctx) {
    if (calendarsOf(ctx).all().some((c) => !c.archivedAt && c.name.toLowerCase() === input.name.toLowerCase())) conflict(`Calendar "${input.name}" already exists`);
    for (const id of input.hostIds) await activeUser(ctx, id);
    const at = now(ctx);
    const cal = calendarsOf(ctx).insert({
      id: ctx.ids.next('cal'), name: input.name, description: input.description ?? null, timezone: input.timezone, hostIds: [...new Set(input.hostIds)],
      durationMinutes: input.durationMinutes, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, visibility: 'internal', createdAt: at, updatedAt: at, archivedAt: null,
    });
    return ok(cal, `Created calendar ${cal.name} (${cal.durationMinutes} min, hosts: ${cal.hostIds.join(', ') || 'none'})`, [{ type: 'calendar', id: cal.id, op: 'create' }]);
  },
});

export const getCalendar = getAction({ ...base, id: 'calendars.get', ref: 'M20.A02', title: 'Get calendar settings', description: 'Fetch a calendar: hosts, meeting length, buffers, timezone and visibility.', example: 'cal_0001' });

export const listCalendars = searchAction({
  ...base,
  id: 'calendars.list',
  ref: 'M20.A03',
  title: 'List calendars',
  description: 'List calendars by name, optionally those a given user hosts.',
  archivable: true,
  text: (c) => [c.name, c.description],
  filters: { hostId: z.string().optional() },
  match: (c, f) => !f.hostId || c.hostIds.includes(f.hostId),
});

export const updateCalendarDetails = updateAction({
  ...base,
  id: 'calendars.updateDetails',
  ref: 'M20.A04',
  title: 'Update calendar details',
  description: "Change a calendar's name or description.",
  fields: { name: z.string().trim().min(1).optional(), description: z.string().trim().optional() },
  example: { calendarId: 'cal_0001', description: '30-minute product demo with a sales rep' },
  apply(c, input) {
    live(c);
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return Object.keys(patch).length ? patch : null;
  },
  summary: (c) => `Updated calendar ${c.name}`,
});

export const setCalendarTimezone = updateAction({
  ...base,
  id: 'calendars.setTimezone',
  ref: 'M20.A05',
  title: 'Set calendar timezone',
  description: 'Set the timezone a calendar shows times in (IANA name, e.g. Europe/London).',
  fields: { timezone },
  example: { calendarId: 'cal_0001', timezone: 'America/Chicago' },
  apply: (c, { timezone: tz }) => (c.timezone === tz ? null : { timezone: tz }),
  summary: (c) => `${c.name} timezone is ${c.timezone}`,
});

export const assignCalendarHost = updateAction({
  ...base,
  id: 'calendars.assignHost',
  ref: 'M20.A06',
  title: 'Assign calendar host',
  description: 'Add an active user as a host of a calendar (replaceExisting: true makes them the only host).',
  fields: { userId: z.string(), replaceExisting: z.boolean().default(false) },
  example: { calendarId: 'cal_0001', userId: 'usr_0006' },
  async apply(c, { userId, replaceExisting }, ctx) {
    live(c);
    await activeUser(ctx, userId);
    const hostIds = replaceExisting ? [userId] : [...new Set([...c.hostIds, userId])];
    return JSON.stringify(hostIds) === JSON.stringify(c.hostIds) ? null : { hostIds };
  },
  summary: (c) => `${c.name} hosts: ${c.hostIds.join(', ')}`,
});

export const setAppointmentDuration = updateAction({
  ...base,
  id: 'calendars.setDuration',
  ref: 'M20.A07',
  title: 'Set appointment duration',
  description: 'Set the default meeting length for new bookings on a calendar (5–480 minutes).',
  fields: { durationMinutes: z.number().int().min(5).max(480) },
  example: { calendarId: 'cal_0001', durationMinutes: 45 },
  apply: (c, { durationMinutes }) => (c.durationMinutes === durationMinutes ? null : { durationMinutes }),
  summary: (c) => `${c.name} meetings are ${c.durationMinutes} min`,
});

export const setBookingBuffer = updateAction({
  ...base,
  id: 'calendars.setBuffer',
  ref: 'M20.A08',
  title: 'Set booking buffer',
  description: 'Free time kept before and/or after each meeting on a calendar, in minutes. availability.findSlots respects it.',
  fields: { beforeMinutes: z.number().int().min(0).max(240).optional(), afterMinutes: z.number().int().min(0).max(240).optional() },
  example: { calendarId: 'cal_0001', afterMinutes: 15 },
  apply: (c, { beforeMinutes, afterMinutes }) => ({ bufferBeforeMinutes: beforeMinutes ?? c.bufferBeforeMinutes, bufferAfterMinutes: afterMinutes ?? c.bufferAfterMinutes }),
  summary: (c) => `${c.name} buffers: ${c.bufferBeforeMinutes} min before, ${c.bufferAfterMinutes} min after`,
});

export const setCalendarVisibility = updateAction({
  ...base,
  id: 'calendars.setVisibility',
  ref: 'M20.A09',
  title: 'Set calendar visibility',
  description: 'Who can book: public (anyone via booking pages), internal (team only) or private (hosts only). Making it public is customer-visible.',
  risk: { external: true },
  fields: { visibility: z.enum(['public', 'internal', 'private']) },
  example: { calendarId: 'cal_0002', visibility: 'public' },
  apply: (c, { visibility }) => (c.visibility === visibility ? null : { visibility }),
  summary: (c) => `${c.name} is ${c.visibility}`,
});

export const archiveCalendar = archiveAction({
  ...base,
  id: 'calendars.archive',
  ref: 'M20.A10',
  title: 'Archive calendar',
  description: 'Archive a calendar so it can no longer be booked. Fails while it has upcoming booked appointments; cancel or move them first.',
  example: { calendarId: 'cal_0002' },
  guard(c, ctx) {
    const upcoming = ctx.store
      .collection<{ id: string; calendarId: string; status: string; startAt: string }>('appointments')
      .all()
      .filter((a) => a.calendarId === c.id && a.status === 'booked' && a.startAt >= now(ctx)).length;
    check(upcoming === 0, `${c.name} has ${upcoming} upcoming appointments`);
  },
});
