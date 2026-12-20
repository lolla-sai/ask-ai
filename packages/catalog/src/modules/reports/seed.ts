import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { reportsOf } from './entity';

/** rpt_0001 Revenue collected (sum payments.amount, this month, weekly to Alex) · rpt_0002 Leads by source (last 30 days) · rpt_0003 Open tickets by priority. */
export function seedReports(ctx: ActionContext) {
  const at = daysFromNow(ctx, -30);
  const base = { ownerId: 'usr_0001', lastRunAt: null, createdAt: at, updatedAt: at };
  reportsOf(ctx).insert({ ...base, id: ctx.ids.next('rpt'), name: 'Revenue collected', source: 'payments', metric: { op: 'sum', field: 'amount' }, filters: [{ field: 'status', op: 'eq', value: 'succeeded' }], groupBy: 'method', dateRange: { preset: 'this_month', from: null, to: null },
    schedule: { frequency: 'weekly', recipients: ['usr_0001'], format: 'summary', nextRunAt: daysFromNow(ctx, 3) } });
  reportsOf(ctx).insert({ ...base, id: ctx.ids.next('rpt'), name: 'Leads by source', source: 'leads', metric: { op: 'count', field: null }, filters: [], groupBy: 'source', dateRange: { preset: 'last_30_days', from: null, to: null }, schedule: null });
  reportsOf(ctx).insert({ ...base, id: ctx.ids.next('rpt'), name: 'Open tickets by priority', source: 'tickets', metric: { op: 'count', field: null }, filters: [{ field: 'status', op: 'in', value: ['new', 'open', 'pending', 'on_hold'] }], groupBy: 'priority', dateRange: { preset: 'all_time', from: null, to: null }, schedule: null });
}
