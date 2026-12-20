import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { productsOf, type Product } from './entity';

/**
 * prd_0001 Starter plan, prd_0002 Growth plan (services), prd_0003 Logo T-shirt (variants pvr_0001 S / 0002 M / 0003 L),
 * prd_0004 Onboarding workshop, prd_0005 Video course (digital).
 */
export function seedProducts(ctx: ActionContext) {
  const at = daysFromNow(ctx, -180);
  const rows: Array<Pick<Product, 'name' | 'type' | 'sku' | 'taxCategory' | 'inventory' | 'description'> & { variants?: Array<[string, string, number]> }> = [
    { name: 'Starter plan', type: 'service', sku: 'PLAN-START', taxCategory: 'digital', inventory: null, description: 'For small teams' },
    { name: 'Growth plan', type: 'service', sku: 'PLAN-GROW', taxCategory: 'digital', inventory: null, description: 'For growing teams' },
    { name: 'Logo T-shirt', type: 'physical', sku: 'TEE', taxCategory: 'standard', inventory: null, description: 'Cotton tee', variants: [['S', 'TEE-S', 10], ['M', 'TEE-M', 5], ['L', 'TEE-L', 0]] },
    { name: 'Onboarding workshop', type: 'service', sku: 'WORKSHOP', taxCategory: 'standard', inventory: null, description: 'Half-day setup session' },
    { name: 'Video course', type: 'digital', sku: 'COURSE-VID', taxCategory: 'digital', inventory: null, description: 'Self-paced' },
  ];
  for (const { variants = [], ...p } of rows) {
    productsOf(ctx).insert({
      ...p, id: ctx.ids.next('prd'),
      variants: variants.map(([name, sku, inventory]) => ({ id: ctx.ids.next('pvr'), name, sku, options: { size: name }, inventory })),
      createdAt: at, updatedAt: at, archivedAt: null,
    });
  }
}
