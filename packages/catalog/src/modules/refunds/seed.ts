import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { refundsOf, type Refund } from './entity';

/** rfd_0001 Sarah Chen 49 requested · rfd_0002 Sarah Patel 100 approved · rfd_0003 Marcus 50 succeeded. */
export function seedRefunds(ctx: ActionContext) {
  const rows: Array<[string, string, number, string, Refund['status']]> = [
    ['pay_0001', 'con_0001', 49, 'Billed for unused seats', 'requested'],
    ['pay_0004', 'con_0002', 100, 'Goodwill credit', 'approved'],
    ['pay_0002', 'con_0003', 50, 'Overpayment', 'succeeded'],
  ];
  for (const [paymentId, contactId, amount, reason, status] of rows) {
    const at = daysFromNow(ctx, -1);
    refundsOf(ctx).insert({
      id: ctx.ids.next('rfd'), paymentId, contactId, amount, currency: 'USD', reason, status, decidedBy: status === 'requested' ? null : 'usr_0001', rejectionReason: null,
      executedAt: status === 'succeeded' ? at : null, providerRef: status === 'succeeded' ? 're_0003' : null, failureReason: null, createdAt: at, updatedAt: at,
    });
  }
}
