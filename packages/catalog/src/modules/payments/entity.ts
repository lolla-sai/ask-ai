import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

/** A request for money (a payment link), optionally for an invoice balance. */
export const paymentRequestSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  invoiceId: z.string().nullable(),
  amount: z.number(),
  currency: z.string(),
  description: z.string(),
  status: z.enum(['open', 'paid', 'cancelled']),
  url: z.string(),
  paymentId: z.string().nullable(),
  ...timestamps,
});
export type PaymentRequest = z.infer<typeof paymentRequestSchema>;

export const methodSchema = z.enum(['card', 'bank_transfer', 'cash', 'check']);

/** One payment attempt. Failed attempts are kept for diagnosis. */
export const paymentSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  amount: z.number(),
  currency: z.string(),
  method: methodSchema,
  cardLast4: z.string().nullable(),
  status: z.enum(['succeeded', 'failed']),
  failureCode: z.string().nullable(),
  failureMessage: z.string().nullable(),
  paymentRequestId: z.string().nullable(),
  receiptNumber: z.string().nullable(),
  paidAt: isoDate,
  ...timestamps,
});
export type Payment = z.infer<typeof paymentSchema>;

/**
 * Payment ↔ invoice: one payment can settle several invoices and an invoice can be paid
 * in parts, so allocations are their own collection. Invoice balances are derived from it.
 */
export const allocationSchema = z.object({ id: z.string(), paymentId: z.string(), invoiceId: z.string(), amount: z.number(), createdAt: isoDate });
export type Allocation = z.infer<typeof allocationSchema>;

export const paymentRequestsOf = table<PaymentRequest>('payment_requests');
export const paymentsOf = table<Payment>('payments');
export const allocationsOf = table<Allocation>('payment_allocations');

/** Simulated card network: these test card endings fail with a known reason. */
export const CARD_FAILURES: Record<string, { code: string; message: string; nextStep: string }> = {
  '0002': { code: 'card_declined', message: 'The card was declined by the issuer.', nextStep: 'Ask the customer for another card or to contact their bank.' },
  '9995': { code: 'insufficient_funds', message: 'The card has insufficient funds.', nextStep: 'Retry later or request a smaller partial payment.' },
  '0069': { code: 'expired_card', message: 'The card has expired.', nextStep: 'Ask the customer to update their card details.' },
};
