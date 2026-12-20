import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { searchAction, updateAction } from '../../shared/actions';
import { check, conflict, dateInput, now, round2 } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { couponSchema, couponsOf, redemptions, type Coupon } from './entity';

const base = { noun: 'coupon', rows: couponsOf, schema: couponSchema, label: (c: Coupon) => c.code, idKey: 'couponId' };
const codeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/, 'Code: 3–24 letters, digits, - or _');
const viewSchema = couponSchema.extend({ redemptions: z.number().int() });
const view = (ctx: ActionContext, c: Coupon) => ({ ...c, redemptions: redemptions(ctx, c.id) });
const off = (c: Pick<Coupon, 'type' | 'value'>) => (c.type === 'percent' ? `${c.value}% off` : `${c.value.toFixed(2)} off`);
const valueCheck = (type: string, value: number) => check(type !== 'percent' || value <= 100, 'A percent discount cannot exceed 100');

export const createCoupon = defineAction({
  id: 'coupons.create',
  ref: 'M31.A01',
  title: 'Create coupon',
  description: 'Create a promo code worth a percent or fixed amount off, optionally time-boxed, limited in uses, or limited to products.',
  kind: 'create',
  input: z.object({
    code: codeSchema,
    type: z.enum(['percent', 'amount']),
    value: z.number().positive(),
    description: z.string().trim().optional(),
    startsAt: dateInput.optional(),
    endsAt: dateInput.optional(),
    maxRedemptions: z.number().int().min(1).optional(),
    productIds: z.array(z.string()).default([]),
    minSubtotal: z.number().positive().optional(),
  }),
  output: viewSchema,
  example: { code: 'NEWYEAR20', type: 'percent', value: 20, endsAt: '2027-01-31', maxRedemptions: 100 },
  async handler(input, ctx) {
    if (couponsOf(ctx).all().some((c) => c.code === input.code)) conflict(`Coupon code ${input.code} already exists`);
    valueCheck(input.type, input.value);
    for (const productId of input.productIds) await lookup(ctx, 'products.get', { productId });
    const at = now(ctx);
    const c = couponsOf(ctx).insert({
      id: ctx.ids.next('cpn'), code: input.code, description: input.description ?? null, type: input.type, value: input.value, startsAt: input.startsAt ?? null, endsAt: input.endsAt ?? null,
      maxRedemptions: input.maxRedemptions ?? null, productIds: input.productIds, minSubtotal: input.minSubtotal ?? null, active: true, createdAt: at, updatedAt: at,
    });
    return ok(view(ctx, c), `Created coupon ${c.code}: ${off(c)}`, [{ type: 'coupon', id: c.id, op: 'create' }]);
  },
});

/** Find by id or by code. */
function find(ctx: ActionContext, ref: { couponId?: string; code?: string }) {
  const c = couponsOf(ctx).all().find((x) => x.id === ref.couponId || (ref.code && x.code === ref.code.trim().toUpperCase()));
  check(c, `No coupon ${ref.couponId ?? ref.code}`);
  return c;
}

export const getCoupon = defineAction({
  id: 'coupons.get',
  ref: 'M31.A02',
  title: 'Get coupon details',
  description: 'Fetch a coupon by id or code, with how many times it has been redeemed.',
  kind: 'read',
  input: z.object({ couponId: z.string().optional(), code: z.string().optional() }),
  output: viewSchema,
  example: { code: 'WELCOME10' },
  handler(input, ctx) {
    const v = view(ctx, find(ctx, input));
    return ok(v, `${v.code}: ${off(v)}, ${v.active ? 'active' : 'inactive'}, used ${v.redemptions}${v.maxRedemptions ? `/${v.maxRedemptions}` : ''}`);
  },
});

export const searchCoupons = searchAction({
  ...base,
  id: 'coupons.search',
  ref: 'M31.A03',
  title: 'Search coupons',
  description: 'Find coupons by code or description; activeOnly hides deactivated and expired ones.',
  text: (c) => [c.code, c.description],
  filters: { activeOnly: z.boolean().optional(), productId: z.string().optional() },
  match: (c, f, ctx) => (!f.activeOnly || (c.active && (!c.endsAt || c.endsAt > now(ctx)))) && (!f.productId || c.productIds.length === 0 || c.productIds.includes(f.productId)),
});

export const updateCouponDescription = updateAction({
  ...base,
  id: 'coupons.updateDescription',
  ref: 'M31.A04',
  title: 'Update coupon description',
  description: 'Change the internal description of a coupon.',
  fields: { description: z.string().trim() },
  example: { couponId: 'cpn_0001', description: 'Welcome offer for new signups' },
  apply: (c, { description }) => (c.description === description ? null : { description }),
  summary: (c) => `${c.code}: ${c.description}`,
});

export const setCouponDiscount = updateAction({
  ...base,
  id: 'coupons.setDiscount',
  ref: 'M31.A05',
  title: 'Set discount value',
  description: 'Change what a coupon is worth (percent or fixed amount). Orders already submitted keep their discount.',
  fields: { type: z.enum(['percent', 'amount']).optional(), value: z.number().positive() },
  example: { couponId: 'cpn_0001', value: 15 },
  apply(c, { type, value }) {
    valueCheck(type ?? c.type, value);
    return { type: type ?? c.type, value };
  },
  summary: (c) => `${c.code} is now ${off(c)}`,
});

export const setCouponValidity = updateAction({
  ...base,
  id: 'coupons.setValidityWindow',
  ref: 'M31.A06',
  title: 'Set coupon validity window',
  description: 'Set when a coupon starts and stops working (null removes a bound).',
  fields: { startsAt: dateInput.nullable().optional(), endsAt: dateInput.nullable().optional() },
  example: { couponId: 'cpn_0002', endsAt: '2027-01-15' },
  apply(c, input) {
    const startsAt = input.startsAt === undefined ? c.startsAt : input.startsAt;
    const endsAt = input.endsAt === undefined ? c.endsAt : input.endsAt;
    check(!startsAt || !endsAt || startsAt < endsAt, 'startsAt must be before endsAt');
    return { startsAt, endsAt };
  },
  summary: (c) => `${c.code} valid ${c.startsAt?.slice(0, 10) ?? 'now'} → ${c.endsAt?.slice(0, 10) ?? 'no end'}`,
});

export const setRedemptionLimit = updateAction({
  ...base,
  id: 'coupons.setRedemptionLimit',
  ref: 'M31.A07',
  title: 'Set redemption limit',
  description: 'Cap how many orders can use a coupon (null = unlimited). Cannot go below the uses so far.',
  fields: { maxRedemptions: z.number().int().min(1).nullable() },
  example: { couponId: 'cpn_0001', maxRedemptions: 500 },
  apply(c, { maxRedemptions }, ctx) {
    const used = redemptions(ctx, c.id);
    check(maxRedemptions === null || maxRedemptions >= used, `${c.code} has already been used ${used} times`);
    return { maxRedemptions };
  },
  summary: (c) => `${c.code} limit: ${c.maxRedemptions ?? 'unlimited'}`,
});

export const restrictCouponProducts = updateAction({
  ...base,
  id: 'coupons.restrictToProducts',
  ref: 'M31.A08',
  title: 'Restrict coupon to products',
  description: 'Limit a coupon to certain products (the discount applies only to those lines). An empty list removes the restriction.',
  fields: { productIds: z.array(z.string()) },
  example: { couponId: 'cpn_0002', productIds: ['prd_0003'] },
  async apply(_c, { productIds }, ctx) {
    for (const productId of productIds) await lookup(ctx, 'products.get', { productId });
    return { productIds };
  },
  summary: (c) => `${c.code} applies to ${c.productIds.length ? c.productIds.join(', ') : 'all products'}`,
});

const validationSchema = z.object({ valid: z.boolean(), code: z.string(), couponId: z.string().nullable(), reason: z.string().nullable(), eligibleSubtotal: z.number(), discountAmount: z.number() });

/** Shared validation: is the coupon usable on these lines, and what is it worth. */
export function evaluate(ctx: ActionContext, code: string, lines: Array<{ productId: string | null; quantity: number; unitPrice: number }>, ignoreOrderId?: string) {
  const c = couponsOf(ctx).all().find((x) => x.code === code.trim().toUpperCase());
  const fail = (reason: string) => ({ valid: false, code: code.toUpperCase(), couponId: c?.id ?? null, reason, eligibleSubtotal: 0, discountAmount: 0 });
  if (!c) return fail('No such coupon code');
  const at = now(ctx);
  if (!c.active) return fail('This coupon has been deactivated');
  if (c.startsAt && at < c.startsAt) return fail(`Not valid until ${c.startsAt.slice(0, 10)}`);
  if (c.endsAt && at > c.endsAt) return fail(`Expired on ${c.endsAt.slice(0, 10)}`);
  const used = ctx.store.collection<{ id: string; couponId: string | null; status: string }>('orders').all().filter((o) => o.id !== ignoreOrderId && o.couponId === c.id && (o.status === 'submitted' || o.status === 'fulfilled')).length;
  if (c.maxRedemptions !== null && used >= c.maxRedemptions) return fail(`Redemption limit of ${c.maxRedemptions} reached`);
  const subtotal = lines.reduce((t, l) => t + l.quantity * l.unitPrice, 0);
  if (c.minSubtotal && subtotal < c.minSubtotal) return fail(`Order subtotal must be at least ${c.minSubtotal.toFixed(2)}`);
  const eligible = round2(lines.filter((l) => !c.productIds.length || (l.productId && c.productIds.includes(l.productId))).reduce((t, l) => t + l.quantity * l.unitPrice, 0));
  if (eligible <= 0) return fail('None of the items are eligible for this coupon');
  const discountAmount = round2(Math.min(eligible, c.type === 'percent' ? (eligible * c.value) / 100 : c.value));
  return { valid: true, code: c.code, couponId: c.id, reason: null, eligibleSubtotal: eligible, discountAmount };
}

export const validateCoupon = defineAction({
  id: 'coupons.validate',
  ref: 'M31.A09',
  title: 'Validate coupon for order',
  description: 'Check whether a code can be used on an order (by orderId) or on a set of lines, and how much it takes off. Does not apply it (orders.applyCoupon does).',
  kind: 'read',
  input: z.object({
    code: z.string().trim().min(1),
    orderId: z.string().optional(),
    lines: z.array(z.object({ productId: z.string().nullable().default(null), quantity: z.number().int().min(1).default(1), unitPrice: z.number().nonnegative() })).optional(),
  }),
  output: validationSchema,
  example: { code: 'WELCOME10', orderId: 'ord_0001' },
  handler({ code, orderId, lines }, ctx) {
    let items = lines;
    if (orderId) {
      const o = ctx.store.collection<{ id: string; lineItems: Array<{ productId: string | null; quantity: number; unitPrice: number }> }>('orders').get(orderId);
      check(o, `No order ${orderId}`);
      items = o.lineItems;
    }
    check(items?.length, 'Give an orderId or lines');
    const r = evaluate(ctx, code, items, orderId);
    return ok(r, r.valid ? `${r.code} is valid: ${r.discountAmount.toFixed(2)} off` : `${r.code} cannot be used: ${r.reason}`);
  },
});

export const deactivateCoupon = updateAction({
  ...base,
  id: 'coupons.deactivate',
  ref: 'M31.A10',
  title: 'Deactivate coupon',
  description: 'Stop a coupon from being used on new orders. Past orders keep their discount.',
  kind: 'transition',
  risk: { destructive: true },
  fields: {},
  example: { couponId: 'cpn_0003' },
  apply: (c) => (c.active ? { active: false } : null),
  summary: (c) => `${c.code} deactivated`,
});
