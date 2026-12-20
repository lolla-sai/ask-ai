import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { totals, type LineItem } from '../../shared/lines';
import { quotesOf, type Quote } from './entity';

/**
 * quo_0001 Acme (Sarah Chen, opp_0001) draft: Growth ×10 (line lin_q001) · quo_0002 Globex (Sarah Patel, opp_0002) sent
 * quo_0003 Marcus accepted (ready to invoice) · quo_0004 Lena sent but expired.
 */
export function seedQuotes(ctx: ActionContext) {
  const rows: Array<[string, string | null, Quote['status'], number, Array<[string, string, number, number]>]> = [
    ['con_0001', 'opp_0001', 'draft', 30, [['prd_0002', 'Growth monthly', 10, 149], ['prd_0004', 'Onboarding workshop', 1, 1200]]],
    ['con_0002', 'opp_0002', 'sent', 20, [['prd_0001', 'Starter yearly', 5, 490]]],
    ['con_0003', null, 'accepted', 25, [['prd_0004', 'Onboarding workshop', 1, 1200]]],
    ['con_0007', null, 'sent', -3, [['prd_0005', 'Video course', 2, 199]]],
  ];
  let n = 0;
  rows.forEach(([contactId, opportunityId, status, expiry, lines], i) => {
    const lineItems: LineItem[] = lines.map(([productId, description, quantity, unitPrice]) => ({ id: `lin_q${String(++n).padStart(3, '0')}`, productId, variantId: null, priceId: null, description, quantity, unitPrice, taxCategory: 'standard' }));
    const at = daysFromNow(ctx, -7);
    quotesOf(ctx).insert({
      id: ctx.ids.next('quo'), number: `Q-${String(i + 1).padStart(4, '0')}`, contactId, opportunityId, currency: 'USD', lineItems, discount: null, ...totals(lineItems, null), status,
      expiresOn: daysFromNow(ctx, expiry).slice(0, 10), sentAt: status === 'draft' ? null : at, acceptedAt: status === 'accepted' ? daysFromNow(ctx, -2) : null,
      acceptedBy: status === 'accepted' ? 'Marcus Webb' : null, invoiceId: null, createdAt: at, updatedAt: at,
    });
  });
}
