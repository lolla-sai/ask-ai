import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { searchAction } from '../../shared/actions';
import { check, currency, dateInput, inRange, mustGet, now, plural, round2 } from '../../shared/kit';
import { buildLine, lineInput, money2 } from '../../shared/lines';
import { activeContact, lookup, perform } from '../../shared/refs';
import { addressSchema, orderSchema, ordersOf, type Order } from './entity';

const idInput = { orderId: z.string().describe('Order id, e.g. ord_0001') };
const load = (ctx: ActionContext, orderId: string) => mustGet(ordersOf(ctx), orderId, 'order');
const draft = (o: Order) => check(o.status === 'draft', `${o.number} is ${o.status}; only draft orders can change`);

/** Recalculate coupon discount (Coupons) and tax (Tax Rules) and save. A coupon that no longer fits is dropped. */
async function reprice(ctx: ActionContext, o: Order, patch: Partial<Order>) {
  const next = { ...o, ...patch };
  const subtotal = round2(next.lineItems.reduce((t, l) => t + l.quantity * l.unitPrice, 0));
  let discountTotal = 0;
  let note = '';
  if (next.couponCode && next.lineItems.length) {
    const v = await lookup(ctx, 'coupons.validate', { code: next.couponCode, lines: next.lineItems.map((l) => ({ productId: l.productId, quantity: l.quantity, unitPrice: l.unitPrice })) });
    if (v.valid) discountTotal = Number(v.discountAmount);
    else {
      note = ` (coupon ${next.couponCode} removed: ${String(v.reason)})`;
      next.couponCode = null;
      next.couponId = null;
    }
  }
  let taxTotal = 0;
  if (next.lineItems.length && subtotal > 0) {
    const share = (subtotal - discountTotal) / subtotal;
    const region = next.shippingAddress ? { country: next.shippingAddress.country, state: next.shippingAddress.state } : undefined;
    const tax = await lookup(ctx, 'taxRules.calculate', { region, contactId: next.contactId, lines: next.lineItems.map((l) => ({ amount: l.quantity * l.unitPrice * share, taxCategory: l.taxCategory })) });
    taxTotal = Number(tax.addedTax);
  }
  const saved = ordersOf(ctx).update(o.id, {
    ...patch, couponCode: next.couponCode, couponId: next.couponId, subtotal, discountTotal: round2(discountTotal), taxTotal, total: round2(subtotal - discountTotal + taxTotal), updatedAt: now(ctx),
  });
  return { order: saved, note };
}
const done = (o: Order, text: string) => ok(o, `${o.number}: ${text}; total ${money2(o.currency, o.total)}`, [{ type: 'order', id: o.id, op: 'update' as const }]);

export const createDraftOrder = defineAction({
  id: 'orders.create',
  ref: 'M32.A01',
  title: 'Create draft order',
  description: 'Start a draft order for a contact, optionally with line items (products, variants, or custom). Submit it with orders.submit.',
  kind: 'create',
  input: z.object({ contactId: z.string(), currency, lineItems: z.array(z.object(lineInput)).default([]), shippingAddress: addressSchema.optional() }),
  output: orderSchema,
  example: { contactId: 'con_0006', lineItems: [{ productId: 'prd_0003', variantId: 'pvr_0001', quantity: 2 }] },
  async handler(input, ctx) {
    const contact = await activeContact(ctx, input.contactId);
    const lineItems = [];
    for (const l of input.lineItems) lineItems.push(await buildLine(ctx, input.currency, l));
    const at = now(ctx);
    const o = ordersOf(ctx).insert({
      id: ctx.ids.next('ord'), number: `ORD-${String(ordersOf(ctx).all().length + 1).padStart(4, '0')}`, contactId: contact.id, currency: input.currency, lineItems: [],
      couponId: null, couponCode: null, shippingAddress: input.shippingAddress ?? null, subtotal: 0, discountTotal: 0, taxTotal: 0, total: 0,
      status: 'draft', submittedAt: null, fulfilledAt: null, cancelledAt: null, cancelReason: null, trackingNumber: null, createdAt: at, updatedAt: at,
    });
    const { order } = await reprice(ctx, o, { lineItems });
    return ok(order, `Draft ${order.number} for ${contact.name}: ${money2(order.currency, order.total)}`, [{ type: 'order', id: order.id, op: 'create' }]);
  },
});

export const getOrder = defineAction({
  id: 'orders.get',
  ref: 'M32.A02',
  title: 'Get order details',
  description: 'Fetch an order: lines, coupon, shipping address, totals (subtotal, discount, tax), status and tracking.',
  kind: 'read',
  input: z.object(idInput),
  output: orderSchema,
  example: { orderId: 'ord_0002' },
  handler({ orderId }, ctx) {
    const o = load(ctx, orderId);
    return ok(o, `${o.number}: ${o.status}, ${plural(o.lineItems.length, 'line')}, total ${money2(o.currency, o.total)}`);
  },
});

export const searchOrders = searchAction({
  noun: 'order', rows: ordersOf, schema: orderSchema, label: (o) => o.number,
  id: 'orders.search',
  ref: 'M32.A03',
  title: 'Search orders',
  description: 'Find orders by number or item, contact, status, product, coupon, or date.',
  text: (o) => [o.number, o.couponCode, ...o.lineItems.map((l) => l.description)],
  filters: {
    contactId: z.string().optional(),
    status: orderSchema.shape.status.optional(),
    productId: z.string().optional(),
    couponCode: z.string().toUpperCase().optional(),
    createdAfter: dateInput.optional(),
    createdBefore: dateInput.optional(),
  },
  match: (o, f) =>
    (!f.contactId || o.contactId === f.contactId) && (!f.status || o.status === f.status) && (!f.productId || o.lineItems.some((l) => l.productId === f.productId)) &&
    (!f.couponCode || o.couponCode === f.couponCode) && inRange(o.createdAt, f.createdAfter, f.createdBefore),
  example: { status: 'submitted' },
});

export const addOrderLineItem = defineAction({
  id: 'orders.addLineItem',
  ref: 'M32.A04',
  title: 'Add order line item',
  description: 'Add a product (with variant) or custom line to a draft order. Coupon and tax are recalculated.',
  kind: 'update',
  input: z.object({ ...idInput, ...lineInput }),
  output: orderSchema,
  example: { orderId: 'ord_0001', productId: 'prd_0005' },
  async handler({ orderId, ...line }, ctx) {
    const o = load(ctx, orderId);
    draft(o);
    const { order, note } = await reprice(ctx, o, { lineItems: [...o.lineItems, await buildLine(ctx, o.currency, line)] });
    return done(order, `added ${order.lineItems.at(-1)!.description}${note}`);
  },
});

export const updateOrderQuantity = defineAction({
  id: 'orders.updateQuantity',
  ref: 'M32.A05',
  title: 'Update order quantity',
  description: 'Change the quantity of a line on a draft order; 0 removes the line.',
  kind: 'update',
  input: z.object({ ...idInput, lineItemId: z.string(), quantity: z.number().int().min(0) }),
  output: orderSchema,
  example: { orderId: 'ord_0001', lineItemId: 'lin_o001', quantity: 3 },
  async handler({ orderId, lineItemId, quantity }, ctx) {
    const o = load(ctx, orderId);
    draft(o);
    check(o.lineItems.some((l) => l.id === lineItemId), `${o.number} has no line ${lineItemId}`, { lineItems: o.lineItems.map((l) => `${l.id} ${l.description}`) });
    const lineItems = quantity === 0 ? o.lineItems.filter((l) => l.id !== lineItemId) : o.lineItems.map((l) => (l.id === lineItemId ? { ...l, quantity } : l));
    const { order, note } = await reprice(ctx, o, { lineItems });
    return done(order, `${quantity ? `quantity ${quantity}` : 'line removed'}${note}`);
  },
});

export const setShippingAddress = defineAction({
  id: 'orders.setShippingAddress',
  ref: 'M32.A06',
  title: 'Set order shipping address',
  description: 'Set where a draft order ships; tax is recalculated for that country/state.',
  kind: 'update',
  input: z.object({ ...idInput, address: addressSchema }),
  output: orderSchema,
  example: { orderId: 'ord_0001', address: { name: 'Tom Becker', line1: '1 Market St', city: 'San Francisco', state: 'CA', postalCode: '94105', country: 'US' } },
  async handler({ orderId, address }, ctx) {
    const o = load(ctx, orderId);
    draft(o);
    const { order } = await reprice(ctx, o, { shippingAddress: address });
    return done(order, `ships to ${address.city}, ${address.state ? `${address.state}, ` : ''}${address.country}; tax ${order.taxTotal.toFixed(2)}`);
  },
});

export const applyOrderCoupon = defineAction({
  id: 'orders.applyCoupon',
  ref: 'M32.A07',
  title: 'Apply coupon to order',
  description: 'Apply a promo code to a draft order (validated by the Coupons module). Pass code null to remove it.',
  kind: 'update',
  input: z.object({ ...idInput, code: z.string().trim().toUpperCase().nullable() }),
  output: orderSchema,
  example: { orderId: 'ord_0001', code: 'TEESHIRT5' },
  async handler({ orderId, code }, ctx) {
    const o = load(ctx, orderId);
    draft(o);
    if (!code) return done((await reprice(ctx, o, { couponCode: null, couponId: null })).order, 'coupon removed');
    const v = await lookup(ctx, 'coupons.validate', { code, orderId });
    check(v.valid, `${code} cannot be used: ${String(v.reason)}`);
    const { order } = await reprice(ctx, o, { couponCode: code, couponId: String(v.couponId) });
    return done(order, `${code} saves ${order.discountTotal.toFixed(2)}`);
  },
});

type Stock = { tracked: boolean; items: Array<{ id: string; name: string; available: number }> };

export const submitOrder = defineAction({
  id: 'orders.submit',
  ref: 'M32.A08',
  title: 'Submit order',
  description: 'Place a draft order: checks stock for physical items (reserving it), a shipping address when needed, and re-validates the coupon.',
  kind: 'transition',
  input: z.object(idInput),
  output: orderSchema,
  example: { orderId: 'ord_0003' },
  async handler({ orderId }, ctx) {
    const o = load(ctx, orderId);
    if (o.status === 'submitted') return ok(o, `${o.number} was already submitted`);
    draft(o);
    check(o.lineItems.length, `${o.number} has no items`);
    let physical = false;
    for (const l of o.lineItems.filter((x) => x.productId)) {
      const stock = (await lookup(ctx, 'products.inventory', { productId: l.productId })) as unknown as Stock;
      if (!stock.tracked) continue;
      physical = true;
      const item = stock.items.find((i) => i.id === (l.variantId ?? l.productId));
      check(item && item.available >= l.quantity, `Not enough stock for ${l.description}: ${item?.available ?? 0} available, ${l.quantity} ordered`);
    }
    check(!physical || o.shippingAddress, `${o.number} has physical items; set a shipping address first`);
    const { order, note } = await reprice(ctx, o, {});
    check(!note, `${o.number}${note}; review the total and submit again`);
    const next = ordersOf(ctx).update(o.id, { status: 'submitted', submittedAt: now(ctx), updatedAt: now(ctx) });
    return ok(next, `Submitted ${order.number}: ${money2(order.currency, order.total)}`, [{ type: 'order', id: o.id, op: 'update' }]);
  },
});

export const cancelOrder = defineAction({
  id: 'orders.cancel',
  ref: 'M32.A09',
  title: 'Cancel order',
  description: 'Cancel a draft or submitted (unfulfilled) order; reserved stock and the coupon use are released. Refund payments separately.',
  kind: 'transition',
  risk: { destructive: true },
  input: z.object({ ...idInput, reason: z.string().trim().optional() }),
  output: orderSchema,
  example: { orderId: 'ord_0002', reason: 'Customer changed their mind' },
  handler({ orderId, reason }, ctx) {
    const o = load(ctx, orderId);
    if (o.status === 'cancelled') return ok(o, `${o.number} was already cancelled`);
    check(o.status !== 'fulfilled', `${o.number} is already fulfilled; use a refund instead`);
    const next = ordersOf(ctx).update(o.id, { status: 'cancelled', cancelledAt: now(ctx), cancelReason: reason ?? null, updatedAt: now(ctx) });
    return ok(next, `Cancelled ${o.number}`, [{ type: 'order', id: o.id, op: 'update' }]);
  },
});

export const markOrderFulfilled = defineAction({
  id: 'orders.markFulfilled',
  ref: 'M32.A10',
  title: 'Mark order fulfilled',
  description: 'Record that a submitted order shipped/was delivered (optional tracking number). Physical stock is deducted.',
  kind: 'transition',
  input: z.object({ ...idInput, trackingNumber: z.string().trim().optional() }),
  output: orderSchema,
  example: { orderId: 'ord_0002', trackingNumber: '1Z999AA10123456784' },
  async handler({ orderId, trackingNumber }, ctx) {
    const o = load(ctx, orderId);
    if (o.status === 'fulfilled') return ok(o, `${o.number} was already fulfilled`);
    check(o.status === 'submitted', `${o.number} is ${o.status}; submit it first`);
    const affected: Array<{ type: string; id: string; op: 'update' }> = [{ type: 'order', id: o.id, op: 'update' }];
    // Mark fulfilled first so the stock it held is no longer counted as reserved, then deduct on-hand stock.
    const next = ordersOf(ctx).update(o.id, { status: 'fulfilled', fulfilledAt: now(ctx), trackingNumber: trackingNumber ?? null, updatedAt: now(ctx) });
    for (const l of o.lineItems.filter((x) => x.productId)) {
      const p = await lookup(ctx, 'products.get', { productId: l.productId });
      if (p.type !== 'physical') continue;
      await perform(ctx, 'products.setInventory', { productId: l.productId, variantId: l.variantId ?? undefined, delta: -l.quantity });
      affected.push({ type: 'product', id: l.productId!, op: 'update' });
    }
    return ok(next, `Fulfilled ${o.number}${trackingNumber ? ` (tracking ${trackingNumber})` : ''}`, affected);
  },
});
