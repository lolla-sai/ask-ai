import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { calendarsOf } from './entity';

/** cal_0001 Sales demo (Priya, Diego; public), cal_0002 Support call (Emma; internal). */
export function seedCalendars(ctx: ActionContext) {
  const at = daysFromNow(ctx, -90);
  const base = { description: null, timezone: 'UTC', bufferBeforeMinutes: 0, bufferAfterMinutes: 0, createdAt: at, updatedAt: at, archivedAt: null };
  calendarsOf(ctx).insert({ ...base, id: ctx.ids.next('cal'), name: 'Sales demo', hostIds: ['usr_0002', 'usr_0003'], durationMinutes: 30, visibility: 'public', bufferAfterMinutes: 10 });
  calendarsOf(ctx).insert({ ...base, id: ctx.ids.next('cal'), name: 'Support call', hostIds: ['usr_0004'], durationMinutes: 20, visibility: 'internal' });
}
