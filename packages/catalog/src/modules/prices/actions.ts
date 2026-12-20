import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { archiveAction, getAction, searchAction, updateAction } from '../../shared/actions';
import { check, currency, money, now } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { intervalSchema, priceSchema, pricesOf, type Price } from './entity';

const base = { noun: 'price', rows: pricesOf, schema: priceSchema, label: (p: Price) => p.label, idKey: 'priceId' };
const live = (p: Price) => check(!p.archivedAt, `Price ${p.label} is archived`);
const activeSubs = (ctx: ActionContext, priceId: string) =>
  ctx.store.collection<{ id: string; priceId: string; status: string }>('subscriptions').all().filter((s) => s.priceId === priceId && s.status !== 'cancelled').length;
const describe = (p: Pick<Price, 'amount' | 'currency' | 'interval' | 'intervalCount'>) =>
  `${p.currency} ${p.amount.toFixed(2)}${p.interval ? ` every ${p.intervalCount > 1 ? `${p.intervalCount} ` : ''}${p.interval}${p.intervalCount > 1 ? 's' : ''}` : ' one-time'}`;

export const createPrice = defineAction({
  id: 'prices.create',
  ref: 'M26.A01',
  title: 'Create product price',
  description: "Add a price to a product: one-time, or recurring with an interval (month, year…). The product's first price becomes its default.",
  kind: 'create',
  input: z.object({
    productId: z.string(),
    amount: money,
    currency,
    interval: intervalSchema.optional().describe('Omit for a one-time price'),
    intervalCount: z.number().int().min(1).max(12).default(1),
    label: z.string().trim().optional(),
    trialDays: z.number().int().min(0).max(365).default(0),
  }),
  output: priceSchema,
  example: { productId: 'prd_0002', amount: 1490, interval: 'year', label: 'Growth yearly' },
  async handler(input, ctx) {
    const product = await lookup(ctx, 'products.get', { productId: input.productId });
    check(!product.archivedAt, `${String(product.name)} is archived`);
    check(!input.trialDays || input.interval, 'Only recurring prices can have a trial');
    const siblings = pricesOf(ctx).all().filter((p) => p.productId === input.productId && !p.archivedAt);
    const at = now(ctx);
    const p = pricesOf(ctx).insert({
      id: ctx.ids.next('prc'), productId: input.productId, label: input.label ?? `${String(product.name)} ${input.interval ? `${input.interval}ly` : 'one-time'}`,
      amount: input.amount, currency: input.currency, type: input.interval ? 'recurring' : 'one_time', interval: input.interval ?? null, intervalCount: input.intervalCount,
      trialDays: input.trialDays, isDefault: siblings.length === 0, createdAt: at, updatedAt: at, archivedAt: null,
    });
    return ok(p, `Created price ${p.label}: ${describe(p)}${p.isDefault ? ' (default)' : ''}`, [{ type: 'price', id: p.id, op: 'create' }]);
  },
});

export const getPrice = getAction({ ...base, id: 'prices.get', ref: 'M26.A02', title: 'Get price details', description: 'Fetch a price: amount, currency, one-time or recurring interval, trial and whether it is the default.', example: 'prc_0001' });

export const listPrices = searchAction({
  ...base,
  id: 'prices.list',
  ref: 'M26.A03',
  title: 'List product prices',
  description: "List a product's prices (default first), optionally only one-time or recurring.",
  archivable: true,
  text: (p) => [p.label],
  filters: { productId: z.string().optional(), type: z.enum(['one_time', 'recurring']).optional() },
  match: (p, f) => (!f.productId || p.productId === f.productId) && (!f.type || p.type === f.type),
  sort: (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.amount - b.amount,
  example: { productId: 'prd_0001' },
});

export const updatePriceLabel = updateAction({
  ...base,
  id: 'prices.updateLabel',
  ref: 'M26.A04',
  title: 'Update price label',
  description: 'Rename a price (what customers see on quotes and invoices).',
  fields: { label: z.string().trim().min(1) },
  example: { priceId: 'prc_0001', label: 'Starter — monthly' },
  apply: (p, { label }) => (p.label === label ? null : { label }),
  summary: (p) => `Price renamed to ${p.label}`,
});

export const setPriceAmount = updateAction({
  ...base,
  id: 'prices.setAmount',
  ref: 'M26.A05',
  title: 'Set price amount',
  description: 'Change what a price charges. Existing subscriptions on it pay the new amount from their next invoice.',
  fields: { amount: money },
  example: { priceId: 'prc_0001', amount: 59 },
  apply(p, { amount }) {
    live(p);
    return p.amount === amount ? null : { amount };
  },
  summary: (p) => `${p.label} is now ${describe(p)}`,
});

export const setPriceCurrency = updateAction({
  ...base,
  id: 'prices.setCurrency',
  ref: 'M26.A06',
  title: 'Set price currency',
  description: 'Change the currency of a price that no active subscription uses (amount is not converted).',
  fields: { currency: z.string().trim().length(3).toUpperCase() },
  example: { priceId: 'prc_0005', currency: 'EUR' },
  apply(p, { currency: cur }, ctx) {
    live(p);
    if (p.currency === cur) return null;
    check(activeSubs(ctx, p.id) === 0, `${p.label} has active subscriptions; create a new price instead`);
    return { currency: cur };
  },
  summary: (p) => `${p.label} is now ${describe(p)}`,
});

export const setBillingInterval = updateAction({
  ...base,
  id: 'prices.setBillingInterval',
  ref: 'M26.A07',
  title: 'Set billing interval',
  description: 'Make a price recurring every N days/weeks/months/years, or one-time (interval null). Not allowed while subscriptions use it.',
  fields: { interval: intervalSchema.nullable(), intervalCount: z.number().int().min(1).max(12).default(1) },
  example: { priceId: 'prc_0002', interval: 'year', intervalCount: 1 },
  apply(p, { interval, intervalCount }, ctx) {
    live(p);
    if (p.interval === interval && p.intervalCount === intervalCount) return null;
    check(activeSubs(ctx, p.id) === 0, `${p.label} has active subscriptions; create a new price instead`);
    return { interval, intervalCount, type: interval ? ('recurring' as const) : ('one_time' as const), trialDays: interval ? p.trialDays : 0 };
  },
  summary: (p) => `${p.label} is now ${describe(p)}`,
});

export const setTrialPeriod = updateAction({
  ...base,
  id: 'prices.setTrialPeriod',
  ref: 'M26.A08',
  title: 'Set trial period',
  description: 'Free trial length in days for new subscriptions on a recurring price (0 = none).',
  fields: { trialDays: z.number().int().min(0).max(365) },
  example: { priceId: 'prc_0003', trialDays: 14 },
  apply(p, { trialDays }) {
    live(p);
    check(p.type === 'recurring', `${p.label} is one-time; trials apply to recurring prices`);
    return p.trialDays === trialDays ? null : { trialDays };
  },
  summary: (p) => `${p.label} trial: ${p.trialDays} days`,
});

export const setDefaultPrice = updateAction({
  ...base,
  id: 'prices.setDefault',
  ref: 'M26.A09',
  title: 'Set default product price',
  description: "Make a price its product's default (used when a product is added to a quote or order without a price).",
  fields: {},
  example: { priceId: 'prc_0002' },
  apply(p, _i, ctx) {
    live(p);
    if (p.isDefault) return null;
    for (const other of pricesOf(ctx).all().filter((x) => x.productId === p.productId && x.isDefault)) pricesOf(ctx).update(other.id, { isDefault: false, updatedAt: now(ctx) });
    return { isDefault: true };
  },
  summary: (p) => `${p.label} is the default price of ${p.productId}`,
});

export const archivePrice = archiveAction({
  ...base,
  id: 'prices.archive',
  ref: 'M26.A10',
  title: 'Archive price',
  description: 'Stop offering a price. Fails while active subscriptions use it, or if it is the default and other prices exist (set another default first).',
  example: { priceId: 'prc_0007' },
  guard(p, ctx) {
    const subs = activeSubs(ctx, p.id);
    check(subs === 0, `${p.label} has ${subs} active subscriptions`);
    const others = pricesOf(ctx).all().filter((x) => x.productId === p.productId && x.id !== p.id && !x.archivedAt).length;
    check(!p.isDefault || others === 0, `${p.label} is the default; make another price the default first`);
  },
  extra: () => ({ isDefault: false }),
});
