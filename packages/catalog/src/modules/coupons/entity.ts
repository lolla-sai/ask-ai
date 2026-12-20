import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';
import { isoDate, table, timestamps } from '../../shared/kit';

/** Redemptions are not stored on the coupon: they are counted from submitted/fulfilled orders that used it. */
export const couponSchema = z.object({
  id: z.string(),
  code: z.string(),
  description: z.string().nullable(),
  type: z.enum(['percent', 'amount']),
  value: z.number(),
  startsAt: isoDate.nullable(),
  endsAt: isoDate.nullable(),
  maxRedemptions: z.number().int().nullable(),
  productIds: z.array(z.string()).describe('Empty = applies to every product'),
  minSubtotal: z.number().nullable(),
  active: z.boolean(),
  ...timestamps,
});
export type Coupon = z.infer<typeof couponSchema>;

export const couponsOf = table<Coupon>('coupons');

export function redemptions(ctx: Pick<ActionContext, 'store'>, couponId: string) {
  return ctx.store.collection<{ id: string; couponId: string | null; status: string }>('orders').all().filter((o) => o.couponId === couponId && (o.status === 'submitted' || o.status === 'fulfilled')).length;
}
