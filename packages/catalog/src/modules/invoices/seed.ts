import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import type { LineItem } from '../../shared/lines';
import { invoicesOf, withTotals, type Invoice } from './entity';

const day = (ctx: ActionContext, d: number) => daysFromNow(ctx, d).slice(0, 10);

/**
 * inv_0001 Sarah Chen 1,200 overdue 15d (reminded 2 days ago, see email seed)
 * inv_0002 Sarah Patel 2,400 overdue 15d (never reminded)
 * inv_0003 Marcus Webb 980 overdue 5d, 300 paid (partial)
 * inv_0004 Ben Carter 1,490 overdue 20d (reminded 10 days ago)
 * inv_0005 Sarah Chen 149 paid · inv_0006 Maria Garcia draft · inv_0007 Sarah Patel 490 issued, due in 10 days
 */
export function seedInvoices(ctx: ActionContext) {
  const line = (productId: string | null, priceId: string | null, description: string, unitPrice: number, quantity = 1, taxCategory = 'standard'): LineItem =>
    ({ id: ctx.ids.next('lin'), productId, variantId: null, priceId, description, quantity, unitPrice, taxCategory });
  const rows: Array<[string, LineItem[], Invoice['status'], number | null, number]> = [
    ['con_0001', [line('prd_0004', 'prc_0005', 'Onboarding workshop', 1200)], 'issued', -45, -15],
    ['con_0002', [line('prd_0004', 'prc_0005', 'Onboarding workshop', 1200, 2)], 'issued', -45, -15],
    ['con_0003', [line(null, null, 'Consulting hours', 140, 7)], 'issued', -35, -5],
    ['con_0010', [line('prd_0002', null, 'Growth plan — annual', 1490, 1, 'digital')], 'issued', -50, -20],
    ['con_0001', [line('prd_0002', 'prc_0003', 'Growth monthly', 149, 1, 'digital')], 'issued', -20, 10],
    ['con_0009', [line('prd_0001', 'prc_0001', 'Starter monthly', 49, 1, 'digital')], 'draft', null, 30],
    ['con_0002', [line('prd_0001', 'prc_0002', 'Starter yearly', 490, 1, 'digital')], 'issued', -5, 10],
  ];
  rows.forEach(([contactId, lineItems, status, issued, due], i) => {
    const base = { lineItems, discount: null, taxRate: 0 };
    const at = daysFromNow(ctx, issued ?? -1);
    invoicesOf(ctx).insert({
      id: ctx.ids.next('inv'), number: `INV-${String(i + 1).padStart(4, '0')}`, contactId, currency: 'USD', ...base, ...withTotals(base), status,
      issuedAt: issued === null ? null : at, dueDate: day(ctx, due), notes: null, sourceQuoteId: null, subscriptionId: null, voidReason: null, createdAt: at, updatedAt: at,
    });
  });
}
