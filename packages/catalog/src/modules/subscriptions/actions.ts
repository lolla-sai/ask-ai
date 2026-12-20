import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, dateInput, inRange, now, round2 } from '../../shared/kit';
import { money2 } from '../../shared/lines';
import { activeContact, lookup } from '../../shared/refs';
import { addInterval, subscriptionSchema, subscriptionsOf, type Subscription } from './entity';

type Price = { id: string; productId: string; label: string; amount: number; currency: string; type: string; interval: string | null; intervalCount: number; trialDays: number; archivedAt: string | null };
const base = { noun: 'subscription', rows: subscriptionsOf, schema: subscriptionSchema, label: (s: Subscription) => s.id, idKey: 'subscriptionId' };

async function recurringPrice(ctx: ActionContext, priceId: string) {
  const p = (await lookup(ctx, 'prices.get', { priceId })) as unknown as Price;
  check(!p.archivedAt, `Price ${p.label} is archived`);
  check(p.type === 'recurring' && p.interval, `Price ${p.label} is one-time; pick a recurring price`);
  return p;
}
const live = (s: Subscription) => check(s.status !== 'cancelled', `Subscription ${s.id} is cancelled`);

export const createSubscription = defineAction({
  id: 'subscriptions.create',
  ref: 'M30.A01',
  title: 'Create subscription',
  description: "Start recurring billing for a contact on a recurring price. The price's trial applies unless skipTrial.",
  kind: 'create',
  input: z.object({ contactId: z.string(), priceId: z.string(), quantity: z.number().int().min(1).default(1), skipTrial: z.boolean().default(false) }),
  output: subscriptionSchema,
  example: { contactId: 'con_0008', priceId: 'prc_0001', quantity: 3 },
  async handler(input, ctx) {
    const contact = await activeContact(ctx, input.contactId);
    const price = await recurringPrice(ctx, input.priceId);
    const at = now(ctx);
    const trialEndsAt = price.trialDays && !input.skipTrial ? addInterval(at, 'day', price.trialDays) : null;
    const s = subscriptionsOf(ctx).insert({
      id: ctx.ids.next('sub'), contactId: contact.id, productId: price.productId, priceId: price.id, quantity: input.quantity, status: trialEndsAt ? 'trialing' : 'active',
      trialEndsAt, currentPeriodStart: at, currentPeriodEnd: trialEndsAt ?? addInterval(at, price.interval!, price.intervalCount),
      pausedAt: null, resumesAt: null, cancelAtPeriodEnd: false, cancelledAt: null, cancelReason: null, createdAt: at, updatedAt: at,
    });
    return ok(s, `Subscribed ${contact.name} to ${price.label} ×${s.quantity}${trialEndsAt ? ` (trial until ${trialEndsAt.slice(0, 10)})` : ''}`, [{ type: 'subscription', id: s.id, op: 'create' }]);
  },
});

export const getSubscription = getAction({ ...base, id: 'subscriptions.get', ref: 'M30.A02', title: 'Get subscription details', description: 'Fetch a subscription: plan (price), quantity, status, trial and current billing period.', example: 'sub_0001' });

export const searchSubscriptions = searchAction({
  ...base,
  id: 'subscriptions.search',
  ref: 'M30.A03',
  title: 'Search subscriptions',
  description: 'Find subscriptions by contact, status, product, price, or renewing within a date range.',
  text: (s) => [s.id],
  filters: {
    contactId: z.string().optional(),
    status: subscriptionSchema.shape.status.optional(),
    productId: z.string().optional(),
    priceId: z.string().optional(),
    renewsAfter: dateInput.optional(),
    renewsBefore: dateInput.optional(),
  },
  match: (s, f) =>
    (!f.contactId || s.contactId === f.contactId) && (!f.status || s.status === f.status) && (!f.productId || s.productId === f.productId) &&
    (!f.priceId || s.priceId === f.priceId) && ((!f.renewsAfter && !f.renewsBefore) || (s.status !== 'cancelled' && inRange(s.currentPeriodEnd, f.renewsAfter, f.renewsBefore))),
  sort: (a, b) => a.currentPeriodEnd.localeCompare(b.currentPeriodEnd),
  example: { status: 'active' },
});

export const changeSubscriptionPlan = updateAction({
  ...base,
  id: 'subscriptions.changePlan',
  ref: 'M30.A04',
  title: 'Change subscription plan',
  description: 'Move a subscription to another recurring price (upgrade/downgrade, monthly↔yearly). Takes effect from the next invoice; no proration.',
  fields: { priceId: z.string() },
  example: { subscriptionId: 'sub_0002', priceId: 'prc_0003' },
  async apply(s, { priceId }, ctx) {
    live(s);
    if (s.priceId === priceId) return null;
    const [next, cur] = [await recurringPrice(ctx, priceId), (await lookup(ctx, 'prices.get', { priceId: s.priceId })) as unknown as Price];
    check(next.currency === cur.currency, `The new price is in ${next.currency}, the subscription in ${cur.currency}`);
    return { priceId, productId: next.productId };
  },
  summary: (s) => `${s.id} is now on ${s.priceId}`,
});

export const updateSubscriptionQuantity = updateAction({
  ...base,
  id: 'subscriptions.updateQuantity',
  ref: 'M30.A05',
  title: 'Update subscription quantity',
  description: 'Change the number of seats/units billed from the next invoice.',
  fields: { quantity: z.number().int().min(1).max(10000) },
  example: { subscriptionId: 'sub_0001', quantity: 12 },
  apply(s, { quantity }) {
    live(s);
    return s.quantity === quantity ? null : { quantity };
  },
  summary: (s) => `${s.id} quantity ${s.quantity}`,
});

export const setSubscriptionTrialEnd = updateAction({
  ...base,
  id: 'subscriptions.setTrialEnd',
  ref: 'M30.A06',
  title: 'Set subscription trial end',
  description: 'Extend or shorten a trialing subscription; a date in the past ends the trial now and starts billing.',
  fields: { trialEndsAt: dateInput },
  example: { subscriptionId: 'sub_0002', trialEndsAt: '2027-01-10' },
  async apply(s, { trialEndsAt }, ctx) {
    check(s.status === 'trialing', `${s.id} is ${s.status}; only trialing subscriptions have a trial end`);
    if (trialEndsAt > now(ctx)) return { trialEndsAt, currentPeriodEnd: trialEndsAt };
    const price = (await lookup(ctx, 'prices.get', { priceId: s.priceId })) as unknown as Price;
    const at = now(ctx);
    return { status: 'active' as const, trialEndsAt: at, currentPeriodStart: at, currentPeriodEnd: addInterval(at, price.interval!, price.intervalCount) };
  },
  summary: (s) => (s.status === 'trialing' ? `${s.id} trial ends ${s.trialEndsAt?.slice(0, 10)}` : `${s.id} trial ended; now active`),
});

export const pauseSubscription = transitionAction({
  ...base,
  id: 'subscriptions.pause',
  ref: 'M30.A07',
  title: 'Pause subscription',
  description: 'Stop billing temporarily, optionally until a resume date.',
  from: ['active', 'trialing'],
  to: 'paused',
  fields: { resumesAt: dateInput.optional() },
  example: { subscriptionId: 'sub_0001', resumesAt: '2027-02-01' },
  extra: (_s, { resumesAt }, ctx) => ({ pausedAt: now(ctx), resumesAt: resumesAt ?? null }),
  summary: (s) => `Paused ${s.id}${s.resumesAt ? ` until ${s.resumesAt.slice(0, 10)}` : ''}`,
});

export const resumeSubscription = transitionAction({
  ...base,
  id: 'subscriptions.resume',
  ref: 'M30.A08',
  title: 'Resume subscription',
  description: 'Restart billing on a paused subscription; a new billing period starts today.',
  from: ['paused'],
  to: 'active',
  example: { subscriptionId: 'sub_0003' },
  async extra(s, _i, ctx) {
    const price = (await lookup(ctx, 'prices.get', { priceId: s.priceId })) as unknown as Price;
    const at = now(ctx);
    return { pausedAt: null, resumesAt: null, currentPeriodStart: at, currentPeriodEnd: addInterval(at, price.interval!, price.intervalCount) };
  },
  summary: (s) => `Resumed ${s.id}; next renewal ${s.currentPeriodEnd.slice(0, 10)}`,
});

export const cancelSubscription = updateAction({
  ...base,
  id: 'subscriptions.cancel',
  ref: 'M30.A09',
  title: 'Cancel subscription',
  description: 'Cancel at the end of the current period (default) or immediately.',
  kind: 'transition',
  risk: { destructive: true },
  fields: { immediately: z.boolean().default(false), reason: z.string().trim().optional() },
  example: { subscriptionId: 'sub_0001', reason: 'Switching providers' },
  apply(s, { immediately, reason }, ctx) {
    if (s.status === 'cancelled') return null;
    if (!immediately) return s.cancelAtPeriodEnd ? null : { cancelAtPeriodEnd: true, cancelReason: reason ?? null };
    return { status: 'cancelled' as const, cancelledAt: now(ctx), cancelReason: reason ?? null, cancelAtPeriodEnd: false };
  },
  summary: (s) => (s.status === 'cancelled' ? `Cancelled ${s.id}` : `${s.id} will cancel on ${s.currentPeriodEnd.slice(0, 10)}`),
});

export const previewNextInvoice = defineAction({
  id: 'subscriptions.previewNextInvoice',
  ref: 'M30.A10',
  title: 'Preview next subscription invoice',
  description: 'What the next invoice for a subscription will be: date, plan, quantity and amount (none if cancelled, ending or paused).',
  kind: 'read',
  input: z.object({ subscriptionId: z.string() }),
  output: z.object({ subscriptionId: z.string(), willBill: z.boolean(), date: z.string().nullable(), description: z.string(), quantity: z.number().int(), unitAmount: z.number(), amount: z.number(), currency: z.string() }),
  example: { subscriptionId: 'sub_0001' },
  async handler({ subscriptionId }, ctx) {
    const s = subscriptionsOf(ctx).get(subscriptionId);
    check(s, `No subscription ${subscriptionId}`);
    const price = (await lookup(ctx, 'prices.get', { priceId: s.priceId })) as unknown as Price;
    const willBill = s.status === 'active' || s.status === 'trialing' ? !s.cancelAtPeriodEnd : s.status === 'paused' && !!s.resumesAt;
    const date = !willBill ? null : s.status === 'paused' ? s.resumesAt : s.currentPeriodEnd;
    const amount = round2(price.amount * s.quantity);
    return ok(
      { subscriptionId, willBill, date: date?.slice(0, 10) ?? null, description: price.label, quantity: s.quantity, unitAmount: price.amount, amount, currency: price.currency },
      willBill ? `Next invoice ${date!.slice(0, 10)}: ${price.label} ×${s.quantity} = ${money2(price.currency, amount)}` : `${s.id} will not bill again (${s.status}${s.cancelAtPeriodEnd ? ', cancelling at period end' : ''})`,
    );
  },
});
