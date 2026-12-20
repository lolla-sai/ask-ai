import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { allocationsOf, paymentRequestsOf, paymentsOf, type Payment } from './entity';

/**
 * pay_0001 Sarah Chen 149 → inv_0005 (paid) · pay_0002 Marcus 300 → inv_0003 (partial)
 * pay_0003 Ben Carter 1,490 card declined · pay_0004 Sarah Patel 500 unallocated
 * prq_0001 open link for inv_0002 · prq_0002 paid by pay_0001
 */
export function seedPayments(ctx: ActionContext) {
  const rows: Array<[string, number, Payment['method'], string | null, boolean, number]> = [
    ['con_0001', 149, 'card', '4242', true, -10],
    ['con_0003', 300, 'bank_transfer', null, true, -4],
    ['con_0010', 1490, 'card', '0002', false, -3],
    ['con_0002', 500, 'bank_transfer', null, true, -1],
  ];
  let receipt = 0;
  for (const [contactId, amount, method, cardLast4, okay, day] of rows) {
    const at = daysFromNow(ctx, day);
    paymentsOf(ctx).insert({
      id: ctx.ids.next('pay'), contactId, amount, currency: 'USD', method, cardLast4, status: okay ? 'succeeded' : 'failed',
      failureCode: okay ? null : 'card_declined', failureMessage: okay ? null : 'The card was declined by the issuer.',
      paymentRequestId: null, receiptNumber: okay ? `RCPT-${String(++receipt).padStart(4, '0')}` : null, paidAt: at, createdAt: at, updatedAt: at,
    });
  }
  allocationsOf(ctx).insert({ id: ctx.ids.next('pal'), paymentId: 'pay_0001', invoiceId: 'inv_0005', amount: 149, createdAt: daysFromNow(ctx, -10) });
  allocationsOf(ctx).insert({ id: ctx.ids.next('pal'), paymentId: 'pay_0002', invoiceId: 'inv_0003', amount: 300, createdAt: daysFromNow(ctx, -4) });
  const at = daysFromNow(ctx, -12);
  paymentRequestsOf(ctx).insert({ id: ctx.ids.next('prq'), contactId: 'con_0002', invoiceId: 'inv_0002', amount: 2400, currency: 'USD', description: 'Payment for INV-0002', status: 'open', url: 'https://pay.ourco.com/r/prq_0001', paymentId: null, createdAt: at, updatedAt: at });
  paymentRequestsOf(ctx).insert({ id: ctx.ids.next('prq'), contactId: 'con_0001', invoiceId: 'inv_0005', amount: 149, currency: 'USD', description: 'Payment for INV-0005', status: 'paid', url: 'https://pay.ourco.com/r/prq_0002', paymentId: 'pay_0001', createdAt: at, updatedAt: at });
}
