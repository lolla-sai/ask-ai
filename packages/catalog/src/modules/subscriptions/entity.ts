import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

/** A recurring billing agreement: one contact on one recurring price. */
export const subscriptionSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  productId: z.string(),
  priceId: z.string(),
  quantity: z.number().int(),
  status: z.enum(['trialing', 'active', 'paused', 'cancelled']),
  trialEndsAt: isoDate.nullable(),
  currentPeriodStart: isoDate,
  currentPeriodEnd: isoDate,
  pausedAt: isoDate.nullable(),
  resumesAt: isoDate.nullable(),
  cancelAtPeriodEnd: z.boolean(),
  cancelledAt: isoDate.nullable(),
  cancelReason: z.string().nullable(),
  ...timestamps,
});
export type Subscription = z.infer<typeof subscriptionSchema>;

export const subscriptionsOf = table<Subscription>('subscriptions');

export function addInterval(iso: string, interval: string, count: number) {
  const d = new Date(iso);
  if (interval === 'day') d.setUTCDate(d.getUTCDate() + count);
  if (interval === 'week') d.setUTCDate(d.getUTCDate() + 7 * count);
  if (interval === 'month') d.setUTCMonth(d.getUTCMonth() + count);
  if (interval === 'year') d.setUTCFullYear(d.getUTCFullYear() + count);
  return d.toISOString();
}
