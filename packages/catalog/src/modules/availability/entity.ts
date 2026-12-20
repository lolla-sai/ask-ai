import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';
import { isoDate, table, timestamps } from '../../shared/kit';

/**
 * One availability row per user. Weekly hours, date overrides and time blocks are
 * small and always evaluated together when finding slots, so they are JSON on the row.
 * Assumption: times are in UTC (calendar timezones are display settings only).
 */
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM, e.g. 09:00');
export const intervalSchema = z.object({ start: hhmm, end: hhmm }).refine((i) => i.start < i.end, 'start must be before end');
export const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export const daySchema = z.enum(days);

export const availabilitySchema = z.object({
  id: z.string(),
  userId: z.string(),
  weeklyHours: z.record(daySchema, z.array(intervalSchema)),
  /** A date with its own hours; an empty list means the whole day off. */
  overrides: z.array(z.object({ date: z.string(), intervals: z.array(intervalSchema) })),
  blocks: z.array(z.object({ id: z.string(), startAt: isoDate, endAt: isoDate, reason: z.string().nullable() })),
  minNoticeHours: z.number().int(),
  maxHorizonDays: z.number().int(),
  ...timestamps,
});
export type Availability = z.infer<typeof availabilitySchema>;

export const availabilityOf = table<Availability>('availability');

const nineToFive = [{ start: '09:00', end: '17:00' }];
export const DEFAULT_WEEK: Availability['weeklyHours'] = { sun: [], mon: nineToFive, tue: nineToFive, wed: nineToFive, thu: nineToFive, fri: nineToFive, sat: [] };

/** The user's availability, created with defaults (Mon–Fri 09:00–17:00) the first time it is needed. */
export function availabilityFor(ctx: Pick<ActionContext, 'store' | 'ids' | 'clock'>, userId: string): Availability {
  const existing = availabilityOf(ctx).all().find((a) => a.userId === userId);
  if (existing) return existing;
  const at = ctx.clock.now().toISOString();
  return availabilityOf(ctx).insert({ id: ctx.ids.next('avl'), userId, weeklyHours: DEFAULT_WEEK, overrides: [], blocks: [], minNoticeHours: 2, maxHorizonDays: 60, createdAt: at, updatedAt: at });
}

/** Working intervals for a UTC date, as [startMs, endMs] pairs. */
export function workingIntervals(a: Availability, date: Date): Array<[number, number]> {
  const ymd = date.toISOString().slice(0, 10);
  const intervals = a.overrides.find((o) => o.date === ymd)?.intervals ?? a.weeklyHours[days[date.getUTCDay()]!] ?? [];
  return intervals.map((i) => [Date.parse(`${ymd}T${i.start}:00Z`), Date.parse(`${ymd}T${i.end}:00Z`)]);
}
