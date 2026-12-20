import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, updateAction } from '../../shared/actions';
import { check, mustGet, now, round2 } from '../../shared/kit';
import { activeContact, perform } from '../../shared/refs';
import { exemptionSchema, exemptionsOf, regionSchema, taxRuleSchema, taxRulesOf, type Region, type TaxRule } from './entity';

const base = { noun: 'tax rule', rows: taxRulesOf, schema: taxRuleSchema, label: (r: TaxRule) => `${r.name} (${r.rate}%)`, idKey: 'taxRuleId' };
const categorySchema = z.enum(['standard', 'reduced', 'digital', 'exempt']);
const where = (r: Region) => (r.state ? `${r.country}-${r.state}` : r.country);
const applies = (rule: TaxRule, region: Region, category: string) =>
  rule.active && rule.region.country === region.country && (!rule.region.state || rule.region.state === region.state) &&
  category !== 'exempt' && (rule.categories.length === 0 || rule.categories.includes(category));

export const createTaxRule = defineAction({
  id: 'taxRules.create',
  ref: 'M34.A01',
  title: 'Create tax rule',
  description: 'Add a sales tax / VAT rate for a country or state, optionally only for some product tax categories.',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), rate: z.number().min(0).max(50), region: regionSchema, categories: z.array(categorySchema).default([]), inclusive: z.boolean().default(false) }),
  output: taxRuleSchema,
  example: { name: 'Texas sales tax', rate: 6.25, region: { country: 'US', state: 'TX' } },
  handler(input, ctx) {
    const at = now(ctx);
    const r = taxRulesOf(ctx).insert({ id: ctx.ids.next('txr'), ...input, active: true, createdAt: at, updatedAt: at });
    return ok(r, `Created ${r.name}: ${r.rate}% in ${where(r.region)}`, [{ type: 'tax_rule', id: r.id, op: 'create' }]);
  },
});

export const getTaxRule = getAction({ ...base, id: 'taxRules.get', ref: 'M34.A02', title: 'Get tax rule', description: 'Fetch a tax rule: rate, region, categories, inclusive or not, active.', example: 'txr_0001' });

export const listTaxRules = searchAction({
  ...base,
  id: 'taxRules.list',
  ref: 'M34.A03',
  title: 'List tax rules',
  description: 'List tax rules, optionally by country/state or active only.',
  text: (r) => [r.name],
  filters: { country: z.string().length(2).toUpperCase().optional(), state: z.string().toUpperCase().optional(), activeOnly: z.boolean().default(true) },
  match: (r, f) => (!f.country || r.region.country === f.country) && (!f.state || r.region.state === f.state) && (!f.activeOnly || r.active),
});

export const setTaxRate = updateAction({
  ...base,
  id: 'taxRules.setRate',
  ref: 'M34.A04',
  title: 'Set tax rate',
  description: 'Change the percentage of a tax rule. Applies to new calculations only.',
  fields: { rate: z.number().min(0).max(50) },
  example: { taxRuleId: 'txr_0001', rate: 7.5 },
  apply: (r, { rate }) => (r.rate === rate ? null : { rate }),
  summary: (r) => `${r.name} is now ${r.rate}%`,
});

export const setTaxRegion = updateAction({
  ...base,
  id: 'taxRules.setRegion',
  ref: 'M34.A05',
  title: 'Set applicable region',
  description: 'Change the country (ISO-2) and optional state a tax rule applies to.',
  fields: { region: regionSchema },
  example: { taxRuleId: 'txr_0002', region: { country: 'US', state: 'NJ' } },
  apply: (_r, { region }) => ({ region }),
  summary: (r) => `${r.name} applies in ${where(r.region)}`,
});

export const setProductTaxCategory = defineAction({
  id: 'taxRules.setProductTaxCategory',
  ref: 'M34.A06',
  title: 'Set product tax category',
  description: "Set which tax category a product falls in (standard, reduced, digital, exempt), which decides the rules that apply to it.",
  kind: 'update',
  input: z.object({ productId: z.string(), taxCategory: categorySchema }),
  output: z.object({ productId: z.string(), taxCategory: categorySchema }),
  example: { productId: 'prd_0005', taxCategory: 'digital' },
  async handler({ productId, taxCategory }, ctx) {
    const p = await perform(ctx, 'products.updateDetails', { productId, taxCategory });
    return ok({ productId, taxCategory }, `${String(p.name)} is taxed as ${taxCategory}`, [{ type: 'product', id: productId, op: 'update' }]);
  },
});

export const setTaxInclusive = updateAction({
  ...base,
  id: 'taxRules.setInclusive',
  ref: 'M34.A07',
  title: 'Set tax-inclusive pricing',
  description: 'Whether prices already include this tax (e.g. VAT) or the tax is added on top.',
  fields: { inclusive: z.boolean() },
  example: { taxRuleId: 'txr_0001', inclusive: false },
  apply: (r, { inclusive }) => (r.inclusive === inclusive ? null : { inclusive }),
  summary: (r) => `${r.name} is ${r.inclusive ? 'included in prices' : 'added on top'}`,
});

export const recordTaxExemption = defineAction({
  id: 'taxRules.recordExemption',
  ref: 'M34.A08',
  title: 'Record customer tax exemption',
  description: 'Mark a contact as tax-exempt (everywhere, or in one region), e.g. a non-profit with a certificate.',
  kind: 'create',
  input: z.object({ contactId: z.string(), reason: z.string().trim().min(1), certificateId: z.string().trim().optional(), region: regionSchema.optional() }),
  output: exemptionSchema,
  example: { contactId: 'con_0007', reason: 'Registered charity', certificateId: 'EX-4471' },
  async handler(input, ctx) {
    const contact = await activeContact(ctx, input.contactId);
    const e = exemptionsOf(ctx).insert({ id: ctx.ids.next('txe'), contactId: contact.id, reason: input.reason, certificateId: input.certificateId ?? null, region: input.region ?? null, createdAt: now(ctx) });
    return ok(e, `${contact.name} is tax-exempt${e.region ? ` in ${where(e.region)}` : ''}`, [{ type: 'tax_exemption', id: e.id, op: 'create' }]);
  },
});

/** Shared by the action and by Orders (through the action). */
export function calculate(ctx: ActionContext, region: Region, lines: Array<{ amount: number; taxCategory: string }>, contactId?: string) {
  const exemption = contactId
    ? exemptionsOf(ctx).all().find((e) => e.contactId === contactId && (!e.region || (e.region.country === region.country && (!e.region.state || e.region.state === region.state))))
    : undefined;
  const rules = taxRulesOf(ctx).all();
  const byRule = new Map<string, { ruleId: string; name: string; rate: number; inclusive: boolean; tax: number }>();
  for (const line of exemption ? [] : lines) {
    for (const r of rules.filter((x) => applies(x, region, line.taxCategory))) {
      const tax = r.inclusive ? line.amount - line.amount / (1 + r.rate / 100) : (line.amount * r.rate) / 100;
      const entry = byRule.get(r.id) ?? { ruleId: r.id, name: r.name, rate: r.rate, inclusive: r.inclusive, tax: 0 };
      entry.tax += tax;
      byRule.set(r.id, entry);
    }
  }
  const breakdown = [...byRule.values()].map((b) => ({ ...b, tax: round2(b.tax) }));
  return {
    exempt: !!exemption,
    exemptionReason: exemption?.reason ?? null,
    taxTotal: round2(breakdown.reduce((t, b) => t + b.tax, 0)),
    addedTax: round2(breakdown.filter((b) => !b.inclusive).reduce((t, b) => t + b.tax, 0)),
    breakdown,
  };
}

export const calculateTax = defineAction({
  id: 'taxRules.calculate',
  ref: 'M34.A09',
  title: 'Calculate tax for order',
  description:
    'Tax for a set of lines shipped to a region (or for a draft order by orderId), applying active rules, product categories and customer exemptions. ' +
    'addedTax is what goes on top of the prices; inclusive taxes are already in them.',
  kind: 'read',
  input: z.object({
    orderId: z.string().optional(),
    region: regionSchema.optional(),
    contactId: z.string().optional(),
    lines: z.array(z.object({ amount: z.number(), taxCategory: z.string().default('standard') })).optional(),
  }),
  output: z.object({
    region: regionSchema,
    exempt: z.boolean(),
    exemptionReason: z.string().nullable(),
    taxTotal: z.number(),
    addedTax: z.number(),
    breakdown: z.array(z.object({ ruleId: z.string(), name: z.string(), rate: z.number(), inclusive: z.boolean(), tax: z.number() })),
  }),
  example: { region: { country: 'US', state: 'CA' }, lines: [{ amount: 100, taxCategory: 'standard' }, { amount: 50, taxCategory: 'digital' }] },
  handler(input, ctx) {
    let { region, contactId, lines } = input;
    if (input.orderId) {
      type Order = { contactId: string; shippingAddress: { country: string; state: string | null } | null; lineItems: Array<{ quantity: number; unitPrice: number; taxCategory: string }>; subtotal: number; discountTotal: number };
      const o = mustGet(ctx.store.collection<Order & { id: string }>('orders'), input.orderId, 'order');
      const share = o.subtotal ? (o.subtotal - o.discountTotal) / o.subtotal : 1;
      region ??= o.shippingAddress ? { country: o.shippingAddress.country, state: o.shippingAddress.state } : undefined;
      contactId ??= o.contactId;
      lines = o.lineItems.map((l) => ({ amount: l.quantity * l.unitPrice * share, taxCategory: l.taxCategory }));
    }
    check(lines?.length, 'Give lines or an orderId');
    const r = region ?? { country: 'US', state: null };
    const result = calculate(ctx, r, lines, contactId);
    return ok({ region: r, ...result }, result.exempt ? `No tax: customer exempt (${result.exemptionReason})` : `Tax in ${where(r)}: ${result.taxTotal.toFixed(2)}${result.breakdown.length ? ` (${result.breakdown.map((b) => `${b.name} ${b.tax.toFixed(2)}${b.inclusive ? ' incl.' : ''}`).join(', ')})` : ' (no rules apply)'}`);
  },
});

export const deactivateTaxRule = updateAction({
  ...base,
  id: 'taxRules.deactivate',
  ref: 'M34.A10',
  title: 'Deactivate tax rule',
  description: 'Stop applying a tax rule to new calculations. Existing orders keep their tax.',
  kind: 'transition',
  risk: { destructive: true },
  fields: {},
  example: { taxRuleId: 'txr_0002' },
  apply: (r) => (r.active ? { active: false } : null),
  summary: (r) => `${r.name} is inactive`,
});
