import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { addInterval, subscriptionsOf, type Subscription } from './entity';

/** sub_0001 Sarah Chen Growth monthly ×10 active · sub_0002 Marcus Starter trialing · sub_0003 Ben Carter Starter yearly paused · sub_0004 Aisha cancelled. */
export function seedSubscriptions(ctx: ActionContext) {
  const rows: Array<[string, string, string, number, Subscription['status'], number, string]> = [
    ['con_0001', 'prd_0002', 'prc_0003', 10, 'active', -20, 'month'],
    ['con_0003', 'prd_0001', 'prc_0001', 2, 'trialing', -4, 'trial'],
    ['con_0010', 'prd_0001', 'prc_0002', 1, 'paused', -200, 'year'],
    ['con_0005', 'prd_0001', 'prc_0001', 1, 'cancelled', -90, 'month'],
  ];
  for (const [contactId, productId, priceId, quantity, status, started, interval] of rows) {
    const start = daysFromNow(ctx, started);
    const trialEndsAt = interval === 'trial' ? addInterval(start, 'day', 14) : null;
    subscriptionsOf(ctx).insert({
      id: ctx.ids.next('sub'), contactId, productId, priceId, quantity, status, trialEndsAt, currentPeriodStart: start,
      currentPeriodEnd: trialEndsAt ?? addInterval(start, interval, 1), pausedAt: status === 'paused' ? daysFromNow(ctx, -30) : null, resumesAt: null,
      cancelAtPeriodEnd: false, cancelledAt: status === 'cancelled' ? daysFromNow(ctx, -60) : null, cancelReason: status === 'cancelled' ? 'Too expensive' : null, createdAt: start, updatedAt: start,
    });
  }
}
