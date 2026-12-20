import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { lineItemSchema, totalsSchema } from '../../shared/lines';

export const addressSchema = z.object({
  name: z.string().trim().min(1),
  line1: z.string().trim().min(1),
  line2: z.string().trim().nullable().default(null),
  city: z.string().trim().min(1),
  state: z.string().trim().toUpperCase().nullable().default(null),
  postalCode: z.string().trim().min(1),
  country: z.string().trim().length(2).toUpperCase(),
});

/**
 * A purchase. Line items, address and applied coupon are JSON on the order.
 * Coupon redemption counts and product stock reservations are derived from orders.
 */
export const orderSchema = z.object({
  id: z.string(),
  number: z.string(),
  contactId: z.string(),
  currency: z.string(),
  lineItems: z.array(lineItemSchema),
  couponId: z.string().nullable(),
  couponCode: z.string().nullable(),
  shippingAddress: addressSchema.nullable(),
  ...totalsSchema,
  status: z.enum(['draft', 'submitted', 'fulfilled', 'cancelled']),
  submittedAt: isoDate.nullable(),
  fulfilledAt: isoDate.nullable(),
  cancelledAt: isoDate.nullable(),
  cancelReason: z.string().nullable(),
  trackingNumber: z.string().nullable(),
  ...timestamps,
});
export type Order = z.infer<typeof orderSchema>;

export const ordersOf = table<Order>('orders');
