import { z } from 'zod';
import { ActionError, defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { addMinutes, check, dateInput, inRange, now } from '../../shared/kit';
import { activeContact, activeUser, lookup } from '../../shared/refs';
import { appointmentSchema, appointmentsOf, type Appointment } from './entity';

const base = { noun: 'appointment', rows: appointmentsOf, schema: appointmentSchema, label: (a: Appointment) => `"${a.title}"`, idKey: 'appointmentId' };
const booked = (a: Appointment) => check(a.status === 'booked', `${a.title} is ${a.status}`);

/** Fail with CONFLICT if the host is busy (other appointments or blocks). */
async function assertFree(ctx: ActionContext, hostId: string, startAt: string, endAt: string, ignoreAppointmentId?: string) {
  const res = await lookup(ctx, 'availability.checkConflicts', { userId: hostId, startAt, endAt, ignoreAppointmentId });
  if (!res.free) {
    const conflicts = res.conflicts as Array<{ detail: string; startAt: string }>;
    throw new ActionError('CONFLICT', `${hostId} is busy then: ${conflicts.map((c) => `${c.detail} at ${c.startAt}`).join(', ')}. Use availability.findSlots for free times.`, { conflicts });
  }
}

export const createAppointment = defineAction({
  id: 'appointments.create',
  ref: 'M21.A01',
  title: 'Create appointment',
  description:
    'Book a meeting with a contact on a calendar. Host defaults to the calendar\'s first host, length to its duration. ' +
    'Fails with CONFLICT if the host is busy: use availability.findSlots first. Not for to-dos (tasks.create) or group events (events.create).',
  kind: 'create',
  input: z.object({
    calendarId: z.string(),
    contactId: z.string(),
    startAt: dateInput,
    hostId: z.string().optional(),
    durationMinutes: z.number().int().min(5).max(480).optional(),
    title: z.string().trim().optional(),
    location: z.string().trim().optional(),
  }),
  output: appointmentSchema,
  example: { calendarId: 'cal_0001', contactId: 'con_0004', startAt: '2026-12-21T11:00:00Z' },
  async handler(input, ctx) {
    const cal = await lookup(ctx, 'calendars.get', { calendarId: input.calendarId });
    check(!cal.archivedAt, `Calendar ${String(cal.name)} is archived`);
    const contact = await activeContact(ctx, input.contactId);
    const hosts = cal.hostIds as string[];
    const hostId = input.hostId ?? hosts[0];
    check(hostId, `${String(cal.name)} has no hosts; give a hostId`);
    await activeUser(ctx, hostId);
    check(input.startAt > now(ctx), 'startAt must be in the future');
    const endAt = addMinutes(input.startAt, input.durationMinutes ?? Number(cal.durationMinutes));
    await assertFree(ctx, hostId, input.startAt, endAt);
    const at = now(ctx);
    const appt = appointmentsOf(ctx).insert({
      id: ctx.ids.next('apt'), calendarId: input.calendarId, title: input.title ?? `${String(cal.name)} with ${contact.name}`,
      contactId: contact.id, hostId, startAt: input.startAt, endAt, status: 'booked', attendees: [{ contactId: contact.id, status: 'invited' }],
      location: input.location ?? null, cancelReason: null, outcomeNotes: null, createdAt: at, updatedAt: at,
    });
    return ok(appt, `Booked ${appt.title} on ${appt.startAt} with host ${hostId}`, [{ type: 'appointment', id: appt.id, op: 'create' }]);
  },
});

export const getAppointment = getAction({ ...base, id: 'appointments.get', ref: 'M21.A02', title: 'Get appointment details', description: 'Fetch one appointment: time, host, contact, attendees and status.', example: 'apt_0001' });

export const searchAppointments = searchAction({
  ...base,
  id: 'appointments.search',
  ref: 'M21.A03',
  title: 'Search appointments',
  description: 'Find appointments by contact(s), host, calendar, status and time window. E.g. who has a booked appointment: status="booked", contactIds=[…].',
  text: (a) => [a.title, a.location],
  filters: {
    contactId: z.string().optional(),
    contactIds: z.array(z.string()).optional().describe('Any of these contacts (primary or attendee)'),
    hostId: z.string().optional(),
    calendarId: z.string().optional(),
    status: z.enum(['booked', 'cancelled', 'completed', 'no_show']).optional(),
    startAfter: dateInput.optional(),
    startBefore: dateInput.optional(),
  },
  match: (a, f) => {
    const people = [a.contactId, ...a.attendees.map((x) => x.contactId)];
    return (
      (!f.contactId || people.includes(f.contactId)) &&
      (!f.contactIds || people.some((p) => f.contactIds!.includes(p))) &&
      (!f.hostId || a.hostId === f.hostId) &&
      (!f.calendarId || a.calendarId === f.calendarId) &&
      (!f.status || a.status === f.status) &&
      inRange(a.startAt, f.startAfter, f.startBefore)
    );
  },
  sort: (a, b) => a.startAt.localeCompare(b.startAt),
  example: { status: 'booked' },
});

export const rescheduleAppointment = updateAction({
  ...base,
  id: 'appointments.reschedule',
  ref: 'M21.A04',
  title: 'Reschedule appointment',
  description: 'Move a booked appointment to a new start time (same length unless durationMinutes is given). Fails if the host is busy then.',
  fields: { startAt: dateInput, durationMinutes: z.number().int().min(5).max(480).optional() },
  example: { appointmentId: 'apt_0001', startAt: '2026-12-23T10:00:00Z' },
  async apply(a, { startAt, durationMinutes }, ctx) {
    booked(a);
    check(startAt > now(ctx), 'startAt must be in the future');
    const minutes = durationMinutes ?? (Date.parse(a.endAt) - Date.parse(a.startAt)) / 60_000;
    const endAt = addMinutes(startAt, minutes);
    await assertFree(ctx, a.hostId, startAt, endAt, a.id);
    return { startAt, endAt };
  },
  summary: (a) => `${a.title} moved to ${a.startAt}`,
});

export const cancelAppointment = transitionAction({
  ...base,
  id: 'appointments.cancel',
  ref: 'M21.A05',
  title: 'Cancel appointment',
  description: 'Cancel a booked appointment, with an optional reason. The slot becomes free again.',
  risk: { destructive: true },
  from: ['booked'],
  to: 'cancelled',
  fields: { reason: z.string().trim().optional() },
  example: { appointmentId: 'apt_0003', reason: 'Customer asked to cancel' },
  extra: (_a, { reason }) => ({ cancelReason: reason ?? null }),
  summary: (a) => `Cancelled ${a.title}`,
});

export const assignAppointmentHost = updateAction({
  ...base,
  id: 'appointments.assignHost',
  ref: 'M21.A06',
  title: 'Assign appointment host',
  description: 'Hand a booked appointment to another active user who is free at that time.',
  fields: { hostId: z.string() },
  example: { appointmentId: 'apt_0001', hostId: 'usr_0003' },
  async apply(a, { hostId }, ctx) {
    if (a.hostId === hostId) return null;
    booked(a);
    await activeUser(ctx, hostId);
    await assertFree(ctx, hostId, a.startAt, a.endAt, a.id);
    return { hostId };
  },
  summary: (a) => `${a.title} is now hosted by ${a.hostId}`,
});

export const addAppointmentAttendee = updateAction({
  ...base,
  id: 'appointments.addAttendee',
  ref: 'M21.A07',
  title: 'Add appointment attendee',
  description: 'Invite another contact to a booked appointment.',
  kind: 'link',
  fields: { contactId: z.string() },
  example: { appointmentId: 'apt_0001', contactId: 'con_0001' },
  async apply(a, { contactId }, ctx) {
    if (a.attendees.some((x) => x.contactId === contactId)) return null;
    booked(a);
    await activeContact(ctx, contactId);
    return { attendees: [...a.attendees, { contactId, status: 'invited' as const }] };
  },
  summary: (a) => `${a.title} attendees: ${a.attendees.map((x) => x.contactId).join(', ')}`,
});

export const removeAppointmentAttendee = updateAction({
  ...base,
  id: 'appointments.removeAttendee',
  ref: 'M21.A08',
  title: 'Remove appointment attendee',
  description: 'Remove an extra attendee. The primary contact cannot be removed (cancel or reassign instead).',
  kind: 'link',
  fields: { contactId: z.string() },
  example: { appointmentId: 'apt_0003', contactId: 'con_0002' },
  apply(a, { contactId }) {
    if (!a.attendees.some((x) => x.contactId === contactId)) return null;
    check(contactId !== a.contactId, `${contactId} is the primary contact of ${a.title}`);
    return { attendees: a.attendees.filter((x) => x.contactId !== contactId) };
  },
  summary: (a) => `${a.title} attendees: ${a.attendees.map((x) => x.contactId).join(', ')}`,
});

export const markAttendeeNoShow = updateAction({
  ...base,
  id: 'appointments.markNoShow',
  ref: 'M21.A09',
  title: 'Mark attendee no-show',
  description: 'Record that an attendee (default: the primary contact) did not turn up. When nobody attended, the appointment becomes no_show.',
  fields: { contactId: z.string().optional() },
  example: { appointmentId: 'apt_0002' },
  apply(a, { contactId }, ctx) {
    check(a.status === 'booked' || a.status === 'completed' || a.status === 'no_show', `${a.title} is ${a.status}`);
    check(a.startAt <= now(ctx), `${a.title} has not started yet`);
    const who = contactId ?? a.contactId;
    check(a.attendees.some((x) => x.contactId === who), `${who} is not an attendee`);
    const attendees = a.attendees.map((x) => (x.contactId === who ? { ...x, status: 'no_show' as const } : x));
    return { attendees, status: attendees.every((x) => x.status === 'no_show') ? 'no_show' : a.status };
  },
  summary: (a) => `${a.title}: ${a.attendees.map((x) => `${x.contactId} ${x.status}`).join(', ')}`,
});

export const markAppointmentCompleted = transitionAction({
  ...base,
  id: 'appointments.markCompleted',
  ref: 'M21.A10',
  title: 'Mark appointment completed',
  description: 'Record that a meeting happened, with optional outcome notes. Invited attendees are marked attended.',
  from: ['booked'],
  to: 'completed',
  fields: { outcomeNotes: z.string().trim().optional() },
  example: { appointmentId: 'apt_0002', outcomeNotes: 'Agreed to send a proposal' },
  guard: (a, _i, ctx) => check(a.startAt <= now(ctx), `${a.title} has not started yet`),
  extra: (a, { outcomeNotes }) => ({ outcomeNotes: outcomeNotes ?? null, attendees: a.attendees.map((x) => (x.status === 'invited' ? { ...x, status: 'attended' as const } : x)) }),
  summary: (a) => `Completed ${a.title}`,
});
