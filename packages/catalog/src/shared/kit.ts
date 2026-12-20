import { z } from 'zod';
import { ActionError, type ActionContext, type Collection, type Row } from '@ask-ai/action-kit';

/**
 * Small building blocks every module uses: timestamps, collection access,
 * lookups that fail with typed codes, and list/search helpers.
 */

export const isoDate = z.iso.datetime();
export const timestamps = { createdAt: isoDate, updatedAt: isoDate };

/** Accepts "2026-12-20" or a full ISO timestamp and stores a full timestamp. */
export const dateInput = z
  .string()
  .trim()
  .transform((v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00.000Z` : v))
  .pipe(z.iso.datetime({ offset: true }))
  .transform((v) => new Date(v).toISOString());

export const limitInput = z.number().int().min(1).max(100).default(20);

/** Money is a plain decimal in the record's currency, rounded to cents. */
export const money = z.number().nonnegative().transform((v) => round2(v));
export const currency = z.string().trim().length(3).toUpperCase().default('USD');
export const round2 = (v: number) => Math.round(v * 100) / 100;

export const now = (ctx: Pick<ActionContext, 'clock'>) => ctx.clock.now().toISOString();
export const daysFromNow = (ctx: Pick<ActionContext, 'clock'>, days: number) =>
  new Date(ctx.clock.now().getTime() + days * 86_400_000).toISOString();

/** Typed accessor for a collection. Collection names are plural, like table names. */
export const table =
  <T extends Row>(name: string) =>
  (ctx: Pick<ActionContext, 'store'>): Collection<T> =>
    ctx.store.collection<T>(name);

/** Get a row or fail with NOT_FOUND. */
export function mustGet<T extends Row>(rows: Collection<T>, id: string, noun: string): T {
  const row = rows.get(id);
  if (!row) throw new ActionError('NOT_FOUND', `No ${noun} with id ${id}`);
  return row;
}

/** Fail with PRECONDITION_FAILED unless the condition holds. */
export function check(condition: unknown, message: string, details?: unknown): asserts condition {
  if (!condition) throw new ActionError('PRECONDITION_FAILED', message, details);
}

export function conflict(message: string, details?: unknown): never {
  throw new ActionError('CONFLICT', message, details);
}

export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** Case-insensitive "contains" across several fields. No query matches everything. */
export const matchesText = (query: string | undefined, ...values: Array<string | null | undefined>) =>
  !query || values.some((v) => v?.toLowerCase().includes(query.toLowerCase()));

/** Inclusive ISO range check; null values never match a bounded range. */
export const inRange = (value: string | null | undefined, after?: string, before?: string) => {
  if (!after && !before) return true;
  if (!value) return false;
  return (!after || value >= after) && (!before || value <= before);
};

export const listOf = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), total: z.number().int() });

export const page = <T>(items: T[], limit: number) => ({ items: items.slice(0, limit), total: items.length });

export const newest = <T extends { createdAt: string }>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt);

/** Move one item of an ordered list to a new position given as an id order. */
export function reorder<T extends { id: string }>(items: T[], order: string[], noun: string): T[] {
  const ids = new Set(items.map((i) => i.id));
  const given = new Set(order);
  if (order.length !== items.length || given.size !== order.length || order.some((id) => !ids.has(id))) {
    throw new ActionError('VALIDATION', `order must list every ${noun} id exactly once`, {
      expected: items.map((i) => i.id),
    });
  }
  return order.map((id) => items.find((i) => i.id === id)!);
}

export const slugify = (v: string) =>
  v
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** A short, stable pseudo-random number from a string: simulations stay deterministic. */
export function hashNumber(seed: string, max: number) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return Math.abs(h) % max;
}

/** An exact hour on a day relative to today (UTC), e.g. atHour(ctx, 2, 10) = the day after tomorrow at 10:00. */
export function atHour(ctx: Pick<ActionContext, 'clock'>, dayOffset: number, hour: number, minute = 0) {
  const d = ctx.clock.now();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + dayOffset, hour, minute)).toISOString();
}

export const addMinutes = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * 60_000).toISOString();
