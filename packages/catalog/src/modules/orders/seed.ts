import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow, round2 } from '../../shared/kit';
import type { LineItem } from '../../shared/lines';
import { ordersOf, type Order } from './entity';

const SF = { name: 'Tom Becker', line1: '1 Market St', line2: null, city: 'San Francisco', state: 'CA', postalCode: '94105', country: 'US' };
const NYC = { name: 'Sarah Chen', line1: '200 Park Ave', line2: null, city: 'New York', state: 'NY', postalCode: '10166', country: 'US' };

/**
 * ord_0001 Tom draft: 2× T-shirt S (lin_o001) · ord_0002 Sarah Chen submitted: 3× T-shirt M (reserves stock), used VIP50
 * ord_0003 Lena draft: video course (digital, ready to submit) · ord_0004 Ben fulfilled: workshop, WELCOME10.
 */
export function seedOrders(ctx: ActionContext) {
  const tee = (id: string, variantId: string, size: string, quantity: number): LineItem => ({ id, productId: 'prd_0003', variantId, priceId: 'prc_0004', description: `Logo T-shirt — ${size}`, quantity, unitPrice: 25, taxCategory: 'standard' });
  const rows: Array<[string, LineItem[], Order['status'], typeof SF | null, [string, string, number] | null, number]> = [
    ['con_0006', [tee('lin_o001', 'pvr_0001', 'S', 2)], 'draft', null, null, -1],
    ['con_0001', [tee('lin_o002', 'pvr_0002', 'M', 3), { id: 'lin_o003', productId: 'prd_0005', variantId: null, priceId: 'prc_0006', description: 'Video course', quantity: 1, unitPrice: 199, taxCategory: 'digital' }], 'submitted', NYC, ['cpn_0004', 'VIP50', 50], -2],
    ['con_0007', [{ id: 'lin_o004', productId: 'prd_0005', variantId: null, priceId: 'prc_0006', description: 'Video course', quantity: 1, unitPrice: 199, taxCategory: 'digital' }], 'draft', null, null, -1],
    ['con_0010', [{ id: 'lin_o005', productId: 'prd_0004', variantId: null, priceId: 'prc_0005', description: 'Onboarding workshop', quantity: 1, unitPrice: 1200, taxCategory: 'standard' }], 'fulfilled', null, ['cpn_0001', 'WELCOME10', 120], -30],
  ];
  rows.forEach(([contactId, lineItems, status, address, coupon, day], i) => {
    const at = daysFromNow(ctx, day);
    const subtotal = round2(lineItems.reduce((t, l) => t + l.quantity * l.unitPrice, 0));
    const discountTotal = coupon?.[2] ?? 0;
    const taxTotal = address === NYC ? round2(((subtotal - discountTotal) * 8) / 100) : 0;
    ordersOf(ctx).insert({
      id: ctx.ids.next('ord'), number: `ORD-${String(i + 1).padStart(4, '0')}`, contactId, currency: 'USD', lineItems, couponId: coupon?.[0] ?? null, couponCode: coupon?.[1] ?? null,
      shippingAddress: address, subtotal, discountTotal, taxTotal, total: round2(subtotal - discountTotal + taxTotal), status,
      submittedAt: status === 'draft' ? null : at, fulfilledAt: status === 'fulfilled' ? daysFromNow(ctx, day + 3) : null, cancelledAt: null, cancelReason: null,
      trackingNumber: status === 'fulfilled' ? 'DIGITAL' : null, createdAt: at, updatedAt: at,
    });
  });
}
