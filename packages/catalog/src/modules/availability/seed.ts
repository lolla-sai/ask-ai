import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { availabilityOf, DEFAULT_WEEK } from './entity';

/** Priya and Diego work Mon–Fri 09–17 UTC; Diego has a block (blk_0001) and a Christmas Eve short day. */
export function seedAvailability(ctx: ActionContext) {
  const at = daysFromNow(ctx, -30);
  const base = { weeklyHours: DEFAULT_WEEK, overrides: [], blocks: [], minNoticeHours: 2, maxHorizonDays: 60, createdAt: at, updatedAt: at };
  availabilityOf(ctx).insert({ ...base, id: ctx.ids.next('avl'), userId: 'usr_0002', overrides: [{ date: '2026-12-25', intervals: [] }] });
  availabilityOf(ctx).insert({
    ...base, id: ctx.ids.next('avl'), userId: 'usr_0003',
    overrides: [{ date: '2026-12-24', intervals: [{ start: '09:00', end: '12:00' }] }],
    blocks: [{ id: ctx.ids.next('blk'), startAt: '2026-12-22T13:00:00.000Z', endAt: '2026-12-22T17:00:00.000Z', reason: 'Team offsite' }],
  });
  availabilityOf(ctx).insert({ ...base, id: ctx.ids.next('avl'), userId: 'usr_0004' });
}
