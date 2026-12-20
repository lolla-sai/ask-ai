import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { couponsOf, type Coupon } from './entity';

/** cpn_0001 WELCOME10 10% · cpn_0002 TEESHIRT5 5.00 off T-shirts · cpn_0003 BLACKFRIDAY 30% expired · cpn_0004 VIP50 50.00 off, 1 use (used). */
export function seedCoupons(ctx: ActionContext) {
  const at = daysFromNow(ctx, -60);
  const rows: Array<Pick<Coupon, 'code' | 'description' | 'type' | 'value' | 'endsAt' | 'maxRedemptions' | 'productIds' | 'minSubtotal'>> = [
    { code: 'WELCOME10', description: 'New customer welcome', type: 'percent', value: 10, endsAt: null, maxRedemptions: null, productIds: [], minSubtotal: null },
    { code: 'TEESHIRT5', description: 'Merch promo', type: 'amount', value: 5, endsAt: null, maxRedemptions: null, productIds: ['prd_0003'], minSubtotal: null },
    { code: 'BLACKFRIDAY', description: 'Black Friday sale', type: 'percent', value: 30, endsAt: daysFromNow(ctx, -20), maxRedemptions: null, productIds: [], minSubtotal: null },
    { code: 'VIP50', description: 'One-off VIP credit', type: 'amount', value: 50, endsAt: null, maxRedemptions: 1, productIds: [], minSubtotal: 100 },
  ];
  for (const r of rows) couponsOf(ctx).insert({ ...r, id: ctx.ids.next('cpn'), startsAt: null, active: true, createdAt: at, updatedAt: at });
}
