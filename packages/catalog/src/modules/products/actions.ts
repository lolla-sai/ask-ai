import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { archiveAction, getAction, searchAction, updateAction } from '../../shared/actions';
import { check, conflict, mustGet, now } from '../../shared/kit';
import { productSchema, productsOf, productTypeSchema, taxCategorySchema, variantSchema, type Product } from './entity';

const base = { noun: 'product', rows: productsOf, schema: productSchema, label: (p: Product) => p.name, idKey: 'productId' };
const skuSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,32}$/, 'SKU: 3–32 letters, digits or dashes');

function skuTaken(ctx: ActionContext, sku: string, except?: string) {
  return productsOf(ctx).all().some((p) => (p.sku === sku && p.id !== except) || p.variants.some((v) => v.sku === sku && v.id !== except));
}
const variantOf = (p: Product, variantId: string) => {
  const v = p.variants.find((x) => x.id === variantId);
  check(v, `${p.name} has no variant ${variantId}`, { variants: p.variants.map((x) => `${x.id} ${x.name}`) });
  return v;
};

/** Read-only join: quantities held by submitted (not yet fulfilled) orders, per product or variant. */
function reserved(ctx: ActionContext, productId: string) {
  const held: Record<string, number> = {};
  for (const o of ctx.store.collection<{ id: string; status: string; lineItems: Array<{ productId: string | null; variantId: string | null; quantity: number }> }>('orders').all()) {
    if (o.status !== 'submitted') continue;
    for (const l of o.lineItems) if (l.productId === productId) held[l.variantId ?? productId] = (held[l.variantId ?? productId] ?? 0) + l.quantity;
  }
  return held;
}

export const createProduct = defineAction({
  id: 'products.create',
  ref: 'M25.A01',
  title: 'Create product',
  description: 'Add something you sell: a physical item (stock tracked), a digital product or a service. Set prices with prices.create.',
  kind: 'create',
  input: z.object({
    name: z.string().trim().min(1),
    type: productTypeSchema,
    description: z.string().trim().optional(),
    sku: skuSchema.optional(),
    inventory: z.number().int().min(0).optional().describe('Starting stock (physical only)'),
    taxCategory: taxCategorySchema.default('standard'),
  }),
  output: productSchema,
  example: { name: 'Branded mug', type: 'physical', sku: 'MUG-01', inventory: 40 },
  handler(input, ctx) {
    if (input.sku && skuTaken(ctx, input.sku)) conflict(`SKU ${input.sku} is already used`);
    check(input.inventory === undefined || input.type === 'physical', 'Only physical products track inventory');
    const at = now(ctx);
    const p = productsOf(ctx).insert({
      id: ctx.ids.next('prd'), name: input.name, description: input.description ?? null, type: input.type, sku: input.sku ?? null, taxCategory: input.taxCategory,
      inventory: input.type === 'physical' ? (input.inventory ?? 0) : null, variants: [], createdAt: at, updatedAt: at, archivedAt: null,
    });
    return ok(p, `Created ${p.type} product ${p.name}`, [{ type: 'product', id: p.id, op: 'create' }]);
  },
});

export const getProduct = getAction({ ...base, id: 'products.get', ref: 'M25.A02', title: 'Get product details', description: 'Fetch a product with its variants, SKU, tax category and on-hand stock. Prices: prices.list.', example: 'prd_0001' });

export const searchProducts = searchAction({
  ...base,
  id: 'products.search',
  ref: 'M25.A03',
  title: 'Search products',
  description: 'Find products by name, description or SKU, optionally by type.',
  archivable: true,
  text: (p) => [p.name, p.description, p.sku, ...p.variants.map((v) => v.sku)],
  filters: { type: productTypeSchema.optional() },
  match: (p, f) => !f.type || p.type === f.type,
  example: { query: 'shirt' },
});

export const updateProductDetails = updateAction({
  ...base,
  id: 'products.updateDetails',
  ref: 'M25.A04',
  title: 'Update product details',
  description: "Change a product's name, description or tax category.",
  fields: { name: z.string().trim().min(1).optional(), description: z.string().trim().optional(), taxCategory: taxCategorySchema.optional() },
  example: { productId: 'prd_0001', description: 'Everything a small team needs' },
  apply(_p, input) {
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return Object.keys(patch).length ? patch : null;
  },
  summary: (p) => `Updated product ${p.name}`,
});

export const archiveProduct = archiveAction({
  ...base,
  id: 'products.archive',
  ref: 'M25.A05',
  title: 'Archive product',
  description: 'Stop selling a product. Existing orders, invoices and subscriptions keep it; new ones cannot use it.',
  example: { productId: 'prd_0004' },
});

export const addProductVariant = updateAction({
  ...base,
  id: 'products.addVariant',
  ref: 'M25.A06',
  title: 'Add product variant',
  description: 'Add a variant (e.g. size M, colour blue) with its own SKU and stock.',
  fields: { name: z.string().trim().min(1), options: z.record(z.string(), z.string()).default({}), sku: skuSchema.optional(), inventory: z.number().int().min(0).optional() },
  example: { productId: 'prd_0003', name: 'XL', options: { size: 'XL' }, sku: 'TEE-XL', inventory: 8 },
  apply(p, input, ctx) {
    check(!p.archivedAt, `${p.name} is archived`);
    if (input.sku && skuTaken(ctx, input.sku)) conflict(`SKU ${input.sku} is already used`);
    if (p.variants.some((v) => v.name.toLowerCase() === input.name.toLowerCase())) conflict(`${p.name} already has a variant ${input.name}`);
    const variant = { id: ctx.ids.next('pvr'), name: input.name, options: input.options, sku: input.sku ?? null, inventory: p.type === 'physical' ? (input.inventory ?? 0) : null };
    return { variants: [...p.variants, variant] };
  },
  summary: (p) => `${p.name} variants: ${p.variants.map((v) => v.name).join(', ')}`,
});

export const updateProductVariant = updateAction({
  ...base,
  id: 'products.updateVariant',
  ref: 'M25.A07',
  title: 'Update product variant',
  description: "Rename a variant or change its options. SKU and stock have their own actions.",
  fields: { variantId: z.string(), name: z.string().trim().min(1).optional(), options: z.record(z.string(), z.string()).optional() },
  example: { productId: 'prd_0003', variantId: 'pvr_0001', name: 'Small' },
  apply(p, { variantId, ...patch }) {
    const v = variantOf(p, variantId);
    const set = Object.fromEntries(Object.entries(patch).filter(([, x]) => x !== undefined));
    return { variants: p.variants.map((x) => (x === v ? { ...x, ...set } : x)) };
  },
  summary: (p) => `${p.name} variants: ${p.variants.map((v) => v.name).join(', ')}`,
});

export const setProductSku = updateAction({
  ...base,
  id: 'products.setSku',
  ref: 'M25.A08',
  title: 'Set product SKU',
  description: 'Set the SKU of a product, or of one of its variants. SKUs are unique across the catalog.',
  fields: { sku: skuSchema, variantId: z.string().optional() },
  example: { productId: 'prd_0001', sku: 'PLAN-STARTER' },
  apply(p, { sku, variantId }, ctx) {
    if (skuTaken(ctx, sku, variantId ?? p.id)) conflict(`SKU ${sku} is already used`);
    if (!variantId) return p.sku === sku ? null : { sku };
    const v = variantOf(p, variantId);
    return { variants: p.variants.map((x) => (x === v ? { ...x, sku } : x)) };
  },
  summary: (p, { variantId }) => (variantId ? `Set SKU on ${p.name} variant ${variantId}` : `${p.name} SKU is ${p.sku}`),
});

export const setInventoryQuantity = updateAction({
  ...base,
  id: 'products.setInventory',
  ref: 'M25.A09',
  title: 'Set inventory quantity',
  description: 'Set on-hand stock for a physical product or one of its variants (absolute quantity, or a delta like -2 after a sale).',
  fields: { quantity: z.number().int().min(0).optional(), delta: z.number().int().optional(), variantId: z.string().optional() },
  example: { productId: 'prd_0003', variantId: 'pvr_0003', quantity: 12 },
  apply(p, { quantity, delta, variantId }) {
    check(p.type === 'physical', `${p.name} is ${p.type}; only physical products have stock`);
    check(quantity !== undefined || delta !== undefined, 'Give quantity or delta');
    const next = (cur: number | null) => {
      const n = quantity ?? (cur ?? 0) + (delta ?? 0);
      check(n >= 0, `Stock cannot go below zero (would be ${n})`);
      return n;
    };
    if (!variantId) {
      check(p.variants.length === 0, `${p.name} has variants; give a variantId`);
      return { inventory: next(p.inventory) };
    }
    const v = variantOf(p, variantId);
    return { variants: p.variants.map((x) => (x === v ? { ...x, inventory: next(x.inventory) } : x)) };
  },
  summary: (p) => `${p.name} stock: ${p.variants.length ? p.variants.map((v) => `${v.name} ${v.inventory}`).join(', ') : p.inventory}`,
});

export const inventoryAvailability = defineAction({
  id: 'products.inventory',
  ref: 'M25.A10',
  title: 'Get inventory availability',
  description: 'Stock for a product and each variant: on hand, reserved by submitted orders not yet fulfilled, and available to sell.',
  kind: 'read',
  input: z.object({ productId: z.string() }),
  output: z.object({ productId: z.string(), tracked: z.boolean(), items: z.array(z.object({ id: z.string(), name: z.string(), onHand: z.number().int(), reserved: z.number().int(), available: z.number().int() })) }),
  example: { productId: 'prd_0003' },
  handler({ productId }, ctx) {
    const p = mustGet(productsOf(ctx), productId, 'product');
    if (p.type !== 'physical') return ok({ productId, tracked: false, items: [] }, `${p.name} is ${p.type}; stock is not tracked`);
    const held = reserved(ctx, productId);
    const rows = p.variants.length ? p.variants.map((v) => ({ id: v.id, name: v.name, onHand: v.inventory ?? 0 })) : [{ id: p.id, name: p.name, onHand: p.inventory ?? 0 }];
    const items = rows.map((r) => ({ ...r, reserved: held[r.id] ?? 0, available: Math.max(0, r.onHand - (held[r.id] ?? 0)) }));
    return ok({ productId, tracked: true, items }, `${p.name}: ${items.map((i) => `${i.name} ${i.available} available (${i.onHand} on hand, ${i.reserved} reserved)`).join('; ')}`);
  },
});

export { variantSchema };
