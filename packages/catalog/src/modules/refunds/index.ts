import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedRefunds } from './seed';

/** M33 Refunds. */
export default defineModule({
  id: 'refunds',
  ref: 'M33',
  name: 'Refunds',
  description: 'Manage refund requests against recorded payments.',
  synonyms: ['refund', 'money back', 'reimburse', 'chargeback', 'credit back', 'return payment'],
  actions: [
    a.createRefundRequest, a.getRefundRequest, a.searchRefundRequests, a.setRefundReason, a.setPartialRefundAmount,
    a.checkRefundableBalance, a.approveRefund, a.rejectRefund, a.executeRefund, a.refundExecutionStatus,
  ],
  seed: seedRefunds,
});
