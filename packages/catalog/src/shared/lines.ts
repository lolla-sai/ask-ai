import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';
import { check, round2 } from './kit';
import { lookup } from './refs';

/**
 * Line items and totals shared by quotes, invoices and orders. Line items belong to
 * one document and are always read with it, so they are a JSON array on the parent.
 */
export const lineItemSchema = z.object({
  id: z.string(),
  productId: z.string().nullable(),
  variantId: z.string().nullable(),
  priceId: z.string().nullable(),
  description: z.string(),
  quantity: z.number().int().min(1),
  unitPrice: z.number().nonnegative(),
  /** Product tax category at the time it was added (standard, reduced, digital, exempt). */
  taxCategory: z.string(),
});
export type LineItem = z.infer<typeof lineItemSchema>;

export const discountSchema = z.object({ type: z.enum(['percent', 'amount']), value: z.number().nonnegative() });
export type Discount = z.infer<typeof discountSchema>;

export const totalsSchema = { subtotal: z.number(), discountTotal: z.number(), taxTotal: z.number(), total: z.number() };

export const lineInput = {
  productId: z.string().optional().describe('Catalog product; its default price is used unless unitPrice is given'),
  priceId: z.string().optional(),
  variantId: z.string().optional(),
  description: z.string().trim().optional().describe('Required when there is no product'),
  quantity: z.number().int().min(1).default(1),
  unitPrice: z.number().nonnegative().optional(),
};

export function totals(lines: LineItem[], discount: Discount | null, taxTotal = 0) {
  const subtotal = round2(lines.reduce((t, l) => t + l.quantity * l.unitPrice, 0));
  const discountTotal = !discount ? 0 : round2(Math.min(subtotal, discount.type === 'percent' ? (subtotal * discount.value) / 100 : discount.value));
  return { subtotal, discountTotal, taxTotal: round2(taxTotal), total: round2(subtotal - discountTotal + taxTotal) };
}

/** Build a line from a product (default price) or free text, through the Products and Prices modules. */
export async function buildLine(
  ctx: ActionContext,
  currency: string,
  input: { productId?: string; priceId?: string; variantId?: string; description?: string; quantity: number; unitPrice?: number },
): Promise<LineItem> {
  let description = input.description;
  let unitPrice = input.unitPrice;
  let priceId = input.priceId ?? null;
  let taxCategory = 'standard';
  if (input.productId) {
    const product = await lookup(ctx, 'products.get', { productId: input.productId });
    check(!product.archivedAt, `Product ${String(product.name)} is archived`);
    taxCategory = String(product.taxCategory);
    description ??= String(product.name);
    if (input.variantId) {
      const variant = (product.variants as Array<{ id: string; name: string }>).find((v) => v.id === input.variantId);
      check(variant, `${String(product.name)} has no variant ${input.variantId}`);
      description = `${description} — ${variant.name}`;
    }
    if (unitPrice === undefined) {
      const prices = (await lookup(ctx, 'prices.list', { productId: input.productId })).items as Array<{ id: string; amount: number; currency: string; isDefault: boolean }>;
      const price = (priceId ? prices.find((p) => p.id === priceId) : prices.find((p) => p.isDefault) ?? prices[0]);
      check(price, `${String(product.name)} has no active price; give unitPrice`);
      check(price.currency === currency, `${String(product.name)} is priced in ${price.currency}, not ${currency}`);
      unitPrice = price.amount;
      priceId = price.id;
    }
  }
  check(description, 'Give a productId or a description');
  check(unitPrice !== undefined, 'Give a unitPrice for a custom line');
  return { id: ctx.ids.next('lin'), productId: input.productId ?? null, variantId: input.variantId ?? null, priceId, description, quantity: input.quantity, unitPrice: round2(unitPrice), taxCategory };
}

/** Totals with a flat tax rate (percent) applied to non-exempt lines after the discount. */
export function priced(lines: LineItem[], discount: Discount | null, taxRate: number) {
  const base = totals(lines, discount);
  const taxable = lines.filter((l) => l.taxCategory !== 'exempt').reduce((t, l) => t + l.quantity * l.unitPrice, 0);
  const share = base.subtotal ? taxable / base.subtotal : 0;
  return totals(lines, discount, ((base.subtotal - base.discountTotal) * share * taxRate) / 100);
}

/** Apply edits to a line list: change quantity/price/description, quantity 0 removes the line. */
export const lineEditInput = {
  lineItemId: z.string(),
  quantity: z.number().int().min(0).optional().describe('0 removes the line'),
  unitPrice: z.number().nonnegative().optional(),
  description: z.string().trim().min(1).optional(),
};
export function editLine(lines: LineItem[], edit: { lineItemId: string; quantity?: number; unitPrice?: number; description?: string }) {
  const line = lines.find((l) => l.id === edit.lineItemId);
  check(line, `No line item ${edit.lineItemId}`, { lineItems: lines.map((l) => `${l.id} ${l.description}`) });
  if (edit.quantity === 0) return lines.filter((l) => l !== line);
  return lines.map((l) => (l === line ? { ...l, ...(edit.quantity !== undefined && { quantity: edit.quantity }), ...(edit.unitPrice !== undefined && { unitPrice: round2(edit.unitPrice) }), ...(edit.description && { description: edit.description }) } : l));
}

export const money2 = (currency: string, n: number) => `${currency} ${n.toFixed(2)}`;
