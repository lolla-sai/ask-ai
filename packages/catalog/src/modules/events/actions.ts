import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { searchAction, updateAction } from '../../shared/actions';
import { check, conflict, dateInput, inRange, mustGet, now } from '../../shared/kit';
import { activeContact } from '../../shared/refs';
import { eventSchema, eventsOf, registrationSchema, registrationsOf, type Event, type Registration } from './entity';

const base = { noun: 'event', rows: eventsOf, schema: eventSchema, label: (e: Event) => e.title, idKey: 'eventId' };
const regs = (ctx: ActionContext, eventId: string) => registrationsOf(ctx).all().filter((r) => r.eventId === eventId);
const seated = (r: Registration) => r.status === 'registered' || r.status === 'checked_in';
const counts = (ctx: ActionContext, e: Event) => {
  const rs = regs(ctx, e.id);
  const taken = rs.filter(seated).length;
  return { registered: taken, waitlisted: rs.filter((r) => r.status === 'waitlisted').length, checkedIn: rs.filter((r) => r.status === 'checked_in').length, seatsLeft: Math.max(0, e.capacity - taken) };
};
const countsSchema = z.object({ registered: z.number().int(), waitlisted: z.number().int(), checkedIn: z.number().int(), seatsLeft: z.number().int() });
const regInput = z.object({ eventId: z.string(), contactId: z.string() });
const live = (e: Event) => check(e.status === 'scheduled', `${e.title} is ${e.status}`);
const find = (ctx: ActionContext, eventId: string, contactId: string) => regs(ctx, eventId).find((r) => r.contactId === contactId && r.status !== 'cancelled');

export const createEvent = defineAction({
  id: 'events.create',
  ref: 'M24.A01',
  title: 'Create event',
  description: 'Create a group session (webinar, workshop, class) with a time, location and capacity. Not for one-to-one meetings (appointments.create).',
  kind: 'create',
  input: z.object({ title: z.string().trim().min(1), startAt: dateInput, endAt: dateInput, capacity: z.number().int().min(1).max(10000), location: z.string().trim().optional(), description: z.string().trim().optional() }),
  output: eventSchema,
  example: { title: 'Q1 product webinar', startAt: '2027-01-15T17:00:00Z', endAt: '2027-01-15T18:00:00Z', capacity: 100, location: 'Zoom' },
  handler(input, ctx) {
    check(input.startAt < input.endAt, 'startAt must be before endAt');
    check(input.startAt > now(ctx), 'The event must be in the future');
    const at = now(ctx);
    const e = eventsOf(ctx).insert({ id: ctx.ids.next('evt'), title: input.title, description: input.description ?? null, startAt: input.startAt, endAt: input.endAt, location: input.location ?? null, capacity: input.capacity, status: 'scheduled', createdAt: at, updatedAt: at });
    return ok(e, `Created event ${e.title} on ${e.startAt} for ${e.capacity} people`, [{ type: 'event', id: e.id, op: 'create' }]);
  },
});

export const getEvent = defineAction({
  id: 'events.get',
  ref: 'M24.A02',
  title: 'Get event details',
  description: 'Fetch an event with seat counts (registered, waitlisted, checked in, seats left).',
  kind: 'read',
  input: z.object({ eventId: z.string() }),
  output: eventSchema.extend(countsSchema.shape),
  example: { eventId: 'evt_0001' },
  handler({ eventId }, ctx) {
    const e = mustGet(eventsOf(ctx), eventId, 'event');
    const c = counts(ctx, e);
    return ok({ ...e, ...c }, `${e.title}: ${c.registered}/${e.capacity} registered, ${c.waitlisted} waitlisted`);
  },
});

export const searchEvents = searchAction({
  ...base,
  id: 'events.search',
  ref: 'M24.A03',
  title: 'Search events',
  description: 'Find events by title/location, status, time window, or events a contact is registered for.',
  text: (e) => [e.title, e.location, e.description],
  filters: { status: z.enum(['scheduled', 'cancelled']).optional(), startAfter: dateInput.optional(), startBefore: dateInput.optional(), contactId: z.string().optional() },
  match: (e, f, ctx) => (!f.status || e.status === f.status) && inRange(e.startAt, f.startAfter, f.startBefore) && (!f.contactId || regs(ctx, e.id).some((r) => r.contactId === f.contactId && r.status !== 'cancelled')),
  sort: (a, b) => a.startAt.localeCompare(b.startAt),
});

export const updateEventDetails = updateAction({
  ...base,
  id: 'events.updateDetails',
  ref: 'M24.A04',
  title: 'Update event details',
  description: "Change an event's title, description, location or time.",
  fields: { title: z.string().trim().min(1).optional(), description: z.string().trim().optional(), location: z.string().trim().optional(), startAt: dateInput.optional(), endAt: dateInput.optional() },
  example: { eventId: 'evt_0001', location: 'Main hall, room 2' },
  apply(e, input) {
    live(e);
    check((input.startAt ?? e.startAt) < (input.endAt ?? e.endAt), 'startAt must be before endAt');
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return Object.keys(patch).length ? patch : null;
  },
  summary: (e) => `Updated event ${e.title}`,
});

export const setEventCapacity = updateAction({
  ...base,
  id: 'events.setCapacity',
  ref: 'M24.A05',
  title: 'Set event capacity',
  description: 'Change how many people can attend. It cannot go below the number already registered.',
  fields: { capacity: z.number().int().min(1).max(10000) },
  example: { eventId: 'evt_0001', capacity: 4 },
  apply(e, { capacity }, ctx) {
    live(e);
    const taken = counts(ctx, e).registered;
    check(capacity >= taken, `${taken} people are already registered; capacity must be at least ${taken}`);
    return e.capacity === capacity ? null : { capacity };
  },
  summary: (e) => `${e.title} capacity is ${e.capacity}`,
});

function register(ctx: ActionContext, e: Event, contactId: string, status: Registration['status']) {
  return registrationsOf(ctx).insert({ id: ctx.ids.next('reg'), eventId: e.id, contactId, status, registeredAt: now(ctx), checkedInAt: null, cancelledAt: null });
}

export const registerAttendee = defineAction({
  id: 'events.register',
  ref: 'M24.A06',
  title: 'Register attendee',
  description: 'Register a contact for an event. Fails when the event is full; then use events.addToWaitlist.',
  kind: 'create',
  input: regInput,
  output: registrationSchema,
  example: { eventId: 'evt_0001', contactId: 'con_0004' },
  async handler({ eventId, contactId }, ctx) {
    const e = mustGet(eventsOf(ctx), eventId, 'event');
    live(e);
    const contact = await activeContact(ctx, contactId);
    const existing = find(ctx, eventId, contactId);
    if (existing) conflict(`${contact.name} is already ${existing.status} for ${e.title}`);
    check(counts(ctx, e).seatsLeft > 0, `${e.title} is full (${e.capacity}); add them to the waitlist instead`);
    const r = register(ctx, e, contactId, 'registered');
    return ok(r, `Registered ${contact.name} for ${e.title}`, [{ type: 'event_registration', id: r.id, op: 'create' }]);
  },
});

export const cancelRegistration = defineAction({
  id: 'events.cancelRegistration',
  ref: 'M24.A07',
  title: 'Cancel attendee registration',
  description: "Cancel a contact's registration or waitlist spot. A freed seat is not given away automatically; use events.promoteWaitlisted.",
  kind: 'transition',
  risk: { destructive: true },
  input: regInput,
  output: registrationSchema,
  example: { eventId: 'evt_0001', contactId: 'con_0001' },
  handler({ eventId, contactId }, ctx) {
    const e = mustGet(eventsOf(ctx), eventId, 'event');
    const r = find(ctx, eventId, contactId);
    check(r, `${contactId} is not registered for ${e.title}`);
    check(r.status !== 'checked_in', `${contactId} already checked in`);
    const updated = registrationsOf(ctx).update(r.id, { status: 'cancelled', cancelledAt: now(ctx) });
    return ok(updated, `Cancelled ${contactId}'s ${r.status} spot for ${e.title}`, [{ type: 'event_registration', id: r.id, op: 'update' }]);
  },
});

export const addToWaitlist = defineAction({
  id: 'events.addToWaitlist',
  ref: 'M24.A08',
  title: 'Add attendee to waitlist',
  description: 'Put a contact on the waitlist of an event (normally a full one). Waitlist order is first come, first served.',
  kind: 'create',
  input: regInput,
  output: registrationSchema.extend({ position: z.number().int() }),
  example: { eventId: 'evt_0001', contactId: 'con_0006' },
  async handler({ eventId, contactId }, ctx) {
    const e = mustGet(eventsOf(ctx), eventId, 'event');
    live(e);
    const contact = await activeContact(ctx, contactId);
    const existing = find(ctx, eventId, contactId);
    if (existing) conflict(`${contact.name} is already ${existing.status} for ${e.title}`);
    const r = register(ctx, e, contactId, 'waitlisted');
    const position = regs(ctx, eventId).filter((x) => x.status === 'waitlisted').length;
    return ok({ ...r, position }, `${contact.name} is #${position} on the ${e.title} waitlist`, [{ type: 'event_registration', id: r.id, op: 'create' }]);
  },
});

export const promoteWaitlisted = defineAction({
  id: 'events.promoteWaitlisted',
  ref: 'M24.A09',
  title: 'Promote waitlisted attendee',
  description: 'Move someone from the waitlist into a free seat: a given contact, or the first in line.',
  kind: 'transition',
  input: z.object({ eventId: z.string(), contactId: z.string().optional() }),
  output: registrationSchema,
  example: { eventId: 'evt_0001' },
  handler({ eventId, contactId }, ctx) {
    const e = mustGet(eventsOf(ctx), eventId, 'event');
    live(e);
    check(counts(ctx, e).seatsLeft > 0, `${e.title} has no free seat; raise capacity or cancel someone first`);
    const line = regs(ctx, eventId).filter((r) => r.status === 'waitlisted').sort((a, b) => a.registeredAt.localeCompare(b.registeredAt) || a.id.localeCompare(b.id));
    const r = contactId ? line.find((x) => x.contactId === contactId) : line[0];
    check(r, contactId ? `${contactId} is not on the waitlist` : 'The waitlist is empty');
    const updated = registrationsOf(ctx).update(r.id, { status: 'registered' });
    return ok(updated, `Promoted ${r.contactId} from the waitlist into ${e.title}`, [{ type: 'event_registration', id: r.id, op: 'update' }]);
  },
});

export const checkInAttendee = defineAction({
  id: 'events.checkIn',
  ref: 'M24.A10',
  title: 'Check in attendee',
  description: 'Mark a registered contact as present at the event.',
  kind: 'transition',
  input: regInput,
  output: registrationSchema,
  example: { eventId: 'evt_0001', contactId: 'con_0001' },
  handler({ eventId, contactId }, ctx) {
    const e = mustGet(eventsOf(ctx), eventId, 'event');
    const r = find(ctx, eventId, contactId);
    check(r, `${contactId} is not registered for ${e.title}`);
    if (r.status === 'checked_in') return ok(r, `${contactId} was already checked in`);
    check(r.status === 'registered', `${contactId} is ${r.status}; promote them first`);
    const updated = registrationsOf(ctx).update(r.id, { status: 'checked_in', checkedInAt: now(ctx) });
    return ok(updated, `Checked in ${contactId} at ${e.title}`, [{ type: 'event_registration', id: r.id, op: 'update' }]);
  },
});
