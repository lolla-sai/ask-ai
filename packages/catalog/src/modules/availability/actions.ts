import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { check, dateInput, now } from '../../shared/kit';
import { activeUser, lookup } from '../../shared/refs';
import { availabilityFor, availabilityOf, availabilitySchema, daySchema, intervalSchema, workingIntervals, type Availability } from './entity';

const userInput = { userId: z.string().describe('User whose availability this is, e.g. usr_0002') };
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
type Appt = { id: string; hostId: string; status: string; startAt: string; endAt: string; title: string };

/** Load (or create) a user's availability, apply a change, save, and return it. */
async function change(ctx: ActionContext, userId: string, fn: (a: Availability) => Partial<Availability>) {
  await activeUser(ctx, userId);
  const a = availabilityFor(ctx, userId);
  return availabilityOf(ctx).update(a.id, { ...fn(a), updatedAt: now(ctx) });
}

/** Booked appointments and blocks overlapping [start, end) for a user. */
function busy(ctx: ActionContext, a: Availability, start: number, end: number, ignoreAppointmentId?: string) {
  const appts = ctx.store
    .collection<Appt>('appointments')
    .all()
    .filter((x) => x.hostId === a.userId && x.status === 'booked' && x.id !== ignoreAppointmentId && Date.parse(x.startAt) < end && Date.parse(x.endAt) > start)
    .map((x) => ({ type: 'appointment' as const, id: x.id, startAt: x.startAt, endAt: x.endAt, detail: x.title }));
  const blocks = a.blocks
    .filter((b) => Date.parse(b.startAt) < end && Date.parse(b.endAt) > start)
    .map((b) => ({ type: 'block' as const, id: b.id, startAt: b.startAt, endAt: b.endAt, detail: b.reason ?? 'Blocked' }));
  return [...appts, ...blocks];
}

export const setWeeklyHours = defineAction({
  id: 'availability.setWeeklyHours',
  ref: 'M22.A01',
  title: 'Set weekly working hours',
  description: 'Set the recurring hours a user can be booked, per weekday (UTC). Days not given keep their hours; an empty list makes that day unavailable.',
  kind: 'update',
  input: z.object({ ...userInput, hours: z.partialRecord(daySchema, z.array(intervalSchema)).describe('e.g. {"mon":[{"start":"09:00","end":"12:00"},{"start":"13:00","end":"17:00"}],"fri":[]}') }),
  output: availabilitySchema,
  example: { userId: 'usr_0002', hours: { fri: [{ start: '09:00', end: '13:00' }] } },
  async handler({ userId, hours }, ctx) {
    const a = await change(ctx, userId, (cur) => ({ weeklyHours: { ...cur.weeklyHours, ...hours } }));
    const text = Object.entries(a.weeklyHours).map(([d, iv]) => `${d} ${iv.map((i) => `${i.start}-${i.end}`).join(',') || 'off'}`).join('; ');
    return ok(a, `${userId} hours: ${text}`, [{ type: 'availability', id: a.id, op: 'update' }]);
  },
});

export const getWeeklyHours = defineAction({
  id: 'availability.getWeeklyHours',
  ref: 'M22.A02',
  title: 'Get weekly working hours',
  description: "A user's recurring weekly hours, date overrides, time blocks and booking-notice rules.",
  kind: 'read',
  input: z.object(userInput),
  output: availabilitySchema,
  example: { userId: 'usr_0002' },
  async handler({ userId }, ctx) {
    await lookup(ctx, 'users.get', { userId });
    const a = availabilityFor(ctx, userId);
    return ok(a, `${userId}: ${Object.entries(a.weeklyHours).filter(([, iv]) => iv.length).map(([d, iv]) => `${d} ${iv.map((i) => `${i.start}-${i.end}`).join(',')}`).join('; ')}`);
  },
});

export const addDateOverride = defineAction({
  id: 'availability.addDateOverride',
  ref: 'M22.A03',
  title: 'Add date-specific availability',
  description: 'Give a user different hours on one date (e.g. a short day), replacing their weekly hours for that date. An empty list marks the day off.',
  kind: 'update',
  input: z.object({ ...userInput, date: ymd, intervals: z.array(intervalSchema) }),
  output: availabilitySchema,
  example: { userId: 'usr_0003', date: '2026-12-24', intervals: [{ start: '09:00', end: '12:00' }] },
  async handler({ userId, date, intervals }, ctx) {
    const a = await change(ctx, userId, (cur) => ({ overrides: [...cur.overrides.filter((o) => o.date !== date), { date, intervals }].sort((x, y) => x.date.localeCompare(y.date)) }));
    return ok(a, `${userId} on ${date}: ${intervals.map((i) => `${i.start}-${i.end}`).join(', ') || 'day off'}`, [{ type: 'availability', id: a.id, op: 'update' }]);
  },
});

export const removeDateOverride = defineAction({
  id: 'availability.removeDateOverride',
  ref: 'M22.A04',
  title: 'Remove date-specific availability',
  description: 'Remove a date override so the user\'s normal weekly hours apply that day again.',
  kind: 'update',
  input: z.object({ ...userInput, date: ymd }),
  output: availabilitySchema,
  example: { userId: 'usr_0002', date: '2026-12-25' },
  async handler({ userId, date }, ctx) {
    const before = availabilityFor(ctx, userId).overrides.length;
    const a = await change(ctx, userId, (cur) => ({ overrides: cur.overrides.filter((o) => o.date !== date) }));
    const removed = before !== a.overrides.length;
    return ok(a, removed ? `Removed ${date} override for ${userId}` : `${userId} had no override on ${date} (no change)`, removed ? [{ type: 'availability', id: a.id, op: 'update' }] : []);
  },
});

export const blockTime = defineAction({
  id: 'availability.blockTime',
  ref: 'M22.A05',
  title: 'Block time range',
  description: 'Mark a time range as unavailable for a user (holiday, focus time). Existing appointments in it are reported, not cancelled.',
  kind: 'update',
  input: z.object({ ...userInput, startAt: dateInput, endAt: dateInput, reason: z.string().trim().optional() }),
  output: availabilitySchema.extend({ overlappingAppointments: z.array(z.string()) }),
  example: { userId: 'usr_0002', startAt: '2026-12-28T00:00:00Z', endAt: '2026-12-29T00:00:00Z', reason: 'Vacation' },
  async handler({ userId, startAt, endAt, reason }, ctx) {
    check(startAt < endAt, 'startAt must be before endAt');
    const a = await change(ctx, userId, (cur) => ({ blocks: [...cur.blocks, { id: ctx.ids.next('blk'), startAt, endAt, reason: reason ?? null }] }));
    const overlapping = busy(ctx, { ...a, blocks: [] }, Date.parse(startAt), Date.parse(endAt)).map((b) => b.id);
    return ok({ ...a, overlappingAppointments: overlapping }, `Blocked ${startAt} → ${endAt} for ${userId}${overlapping.length ? `; ${overlapping.length} appointments overlap: ${overlapping.join(', ')}` : ''}`, [{ type: 'availability', id: a.id, op: 'update' }]);
  },
});

export const removeTimeBlock = defineAction({
  id: 'availability.removeBlock',
  ref: 'M22.A06',
  title: 'Remove time block',
  description: 'Delete a time block so that time is bookable again. Use availability.getWeeklyHours to see block ids.',
  kind: 'update',
  input: z.object({ ...userInput, blockId: z.string() }),
  output: availabilitySchema,
  example: { userId: 'usr_0003', blockId: 'blk_0001' },
  async handler({ userId, blockId }, ctx) {
    check(availabilityFor(ctx, userId).blocks.some((b) => b.id === blockId), `${userId} has no block ${blockId}`);
    const a = await change(ctx, userId, (cur) => ({ blocks: cur.blocks.filter((b) => b.id !== blockId) }));
    return ok(a, `Removed block ${blockId} for ${userId}`, [{ type: 'availability', id: a.id, op: 'update' }]);
  },
});

export const setMinimumNotice = defineAction({
  id: 'availability.setMinimumNotice',
  ref: 'M22.A07',
  title: 'Set minimum booking notice',
  description: 'How many hours ahead a meeting with this user must be booked (0–168).',
  kind: 'update',
  input: z.object({ ...userInput, hours: z.number().int().min(0).max(168) }),
  output: availabilitySchema,
  example: { userId: 'usr_0002', hours: 24 },
  async handler({ userId, hours }, ctx) {
    const a = await change(ctx, userId, () => ({ minNoticeHours: hours }));
    return ok(a, `${userId} needs ${hours}h notice`, [{ type: 'availability', id: a.id, op: 'update' }]);
  },
});

export const setMaximumHorizon = defineAction({
  id: 'availability.setMaximumHorizon',
  ref: 'M22.A08',
  title: 'Set maximum booking horizon',
  description: 'How many days into the future this user can be booked (1–365).',
  kind: 'update',
  input: z.object({ ...userInput, days: z.number().int().min(1).max(365) }),
  output: availabilitySchema,
  example: { userId: 'usr_0002', days: 30 },
  async handler({ userId, days }, ctx) {
    const a = await change(ctx, userId, () => ({ maxHorizonDays: days }));
    return ok(a, `${userId} can be booked up to ${days} days ahead`, [{ type: 'availability', id: a.id, op: 'update' }]);
  },
});

const slotSchema = z.object({ userId: z.string(), startAt: z.string(), endAt: z.string() });

export const findAvailableSlots = defineAction({
  id: 'availability.findSlots',
  ref: 'M22.A09',
  title: 'Find available slots',
  description:
    'Free meeting slots for a calendar (all its hosts, its duration and buffers) or one user, over the next days. ' +
    'Respects working hours, date overrides, blocks, booked appointments, minimum notice and horizon. Times are UTC.',
  kind: 'read',
  input: z.object({
    calendarId: z.string().optional(),
    userId: z.string().optional(),
    from: dateInput.optional().describe('Start looking from this date (default: now)'),
    days: z.number().int().min(1).max(31).default(7),
    durationMinutes: z.number().int().min(5).max(480).optional(),
    limit: z.number().int().min(1).max(100).default(20),
  }),
  output: z.object({ items: z.array(slotSchema), total: z.number().int() }),
  example: { calendarId: 'cal_0001', days: 3, limit: 5 },
  async handler(input, ctx) {
    check(input.calendarId || input.userId, 'Give a calendarId or a userId');
    let hosts = input.userId ? [input.userId] : [];
    let duration = input.durationMinutes ?? 30;
    let before = 0;
    let after = 0;
    if (input.calendarId) {
      const cal = await lookup(ctx, 'calendars.get', { calendarId: input.calendarId });
      check(!cal.archivedAt, `Calendar ${String(cal.name)} is archived`);
      hosts = input.userId ? hosts : (cal.hostIds as string[]);
      duration = input.durationMinutes ?? Number(cal.durationMinutes);
      before = Number(cal.bufferBeforeMinutes) * 60_000;
      after = Number(cal.bufferAfterMinutes) * 60_000;
    }
    check(hosts.length, 'Nobody hosts this calendar');
    const nowMs = ctx.clock.now().getTime();
    const fromMs = Math.max(input.from ? Date.parse(input.from) : nowMs, nowMs);
    const slots: Array<z.infer<typeof slotSchema>> = [];
    for (const userId of hosts) {
      const a = availabilityFor(ctx, userId);
      const earliest = nowMs + a.minNoticeHours * 36e5;
      const latest = nowMs + a.maxHorizonDays * 864e5;
      for (let d = 0; d < input.days; d++) {
        const day = new Date(Date.UTC(new Date(fromMs).getUTCFullYear(), new Date(fromMs).getUTCMonth(), new Date(fromMs).getUTCDate() + d));
        for (const [start, end] of workingIntervals(a, day)) {
          for (let s = start; s + duration * 60_000 <= end; s += duration * 60_000) {
            const e = s + duration * 60_000;
            if (s < Math.max(earliest, fromMs) || e > latest) continue;
            if (busy(ctx, a, s - before, e + after).length) continue;
            slots.push({ userId, startAt: new Date(s).toISOString(), endAt: new Date(e).toISOString() });
          }
        }
      }
    }
    slots.sort((x, y) => x.startAt.localeCompare(y.startAt) || x.userId.localeCompare(y.userId));
    const first = slots[0];
    return ok({ items: slots.slice(0, input.limit), total: slots.length }, `${slots.length} free ${duration}-min slots${first ? `; earliest ${first.startAt} with ${first.userId}` : ''}`);
  },
});

export const checkSchedulingConflicts = defineAction({
  id: 'availability.checkConflicts',
  ref: 'M22.A10',
  title: 'Check scheduling conflicts',
  description: 'Whether a user is free for a time range: overlapping appointments or blocks, and whether it is inside their working hours.',
  kind: 'read',
  input: z.object({ ...userInput, startAt: dateInput, endAt: dateInput, ignoreAppointmentId: z.string().optional().describe('Leave out this appointment (when rescheduling it)') }),
  output: z.object({ free: z.boolean(), withinWorkingHours: z.boolean(), conflicts: z.array(z.object({ type: z.enum(['appointment', 'block']), id: z.string(), startAt: z.string(), endAt: z.string(), detail: z.string() })) }),
  example: { userId: 'usr_0002', startAt: '2026-12-21T15:00:00Z', endAt: '2026-12-21T15:30:00Z' },
  async handler({ userId, startAt, endAt, ignoreAppointmentId }, ctx) {
    check(startAt < endAt, 'startAt must be before endAt');
    await lookup(ctx, 'users.get', { userId });
    const a = availabilityFor(ctx, userId);
    const [s, e] = [Date.parse(startAt), Date.parse(endAt)];
    const conflicts = busy(ctx, a, s, e, ignoreAppointmentId);
    const withinWorkingHours = workingIntervals(a, new Date(s)).some(([ws, we]) => s >= ws && e <= we);
    const free = conflicts.length === 0;
    return ok({ free, withinWorkingHours, conflicts }, free ? `${userId} is free${withinWorkingHours ? '' : ' (outside working hours)'}` : `${userId} has ${conflicts.length} conflict(s): ${conflicts.map((c) => c.detail).join(', ')}`);
  },
});
