import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { pricesOf, type Price } from './entity';

/**
 * prc_0001 Starter monthly $49 (default, 14-day trial), prc_0002 Starter yearly $490, prc_0003 Growth monthly $149 (default),
 * prc_0004 T-shirt $25, prc_0005 Workshop $1,200, prc_0006 Video course $199, prc_0007 Growth yearly legacy $1,490 (unused).
 */
export function seedPrices(ctx: ActionContext) {
  const at = daysFromNow(ctx, -180);
  const rows: Array<[string, string, number, Price['interval'], boolean, number]> = [
    ['prd_0001', 'Starter monthly', 49, 'month', true, 14],
    ['prd_0001', 'Starter yearly', 490, 'year', false, 0],
    ['prd_0002', 'Growth monthly', 149, 'month', true, 0],
    ['prd_0003', 'T-shirt', 25, null, true, 0],
    ['prd_0004', 'Workshop', 1200, null, true, 0],
    ['prd_0005', 'Video course', 199, null, true, 0],
    ['prd_0002', 'Growth yearly (legacy)', 1490, 'year', false, 0],
  ];
  for (const [productId, label, amount, interval, isDefault, trialDays] of rows) {
    pricesOf(ctx).insert({ id: ctx.ids.next('prc'), productId, label, amount, currency: 'USD', type: interval ? 'recurring' : 'one_time', interval, intervalCount: 1, trialDays, isDefault, createdAt: at, updatedAt: at, archivedAt: null });
  }
}
