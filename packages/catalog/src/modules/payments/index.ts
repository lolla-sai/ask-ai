import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedPayments } from './seed';

/** M29 Payments. */
export default defineModule({
  id: 'payments',
  ref: 'M29',
  name: 'Payments',
  description: 'Track payment attempts and invoice settlement.',
  synonyms: ['payment', 'paid', 'charge', 'transaction', 'payment link', 'receipt', 'declined', 'failed payment', 'allocation', 'settle'],
  actions: [
    a.createPaymentRequest, a.getPaymentRequest, a.cancelPaymentRequest, a.recordPayment, a.getPayment,
    a.searchPayments, a.allocatePayment, a.removeAllocation, a.paymentReceipt, a.paymentFailure,
  ],
  seed: seedPayments,
});
