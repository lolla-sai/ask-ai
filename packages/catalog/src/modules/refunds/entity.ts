import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

/**
 * A refund request against one payment. A payment's refundable balance is derived:
 * amount − succeeded refunds − refunds still pending (requested/approved/processing).
 * Assumption: refunds do not reopen invoice balances (the invoice stays settled).
 */
export const refundSchema = z.object({
  id: z.string(),
  paymentId: z.string(),
  contactId: z.string(),
  amount: z.number(),
  currency: z.string(),
  reason: z.string().nullable(),
  status: z.enum(['requested', 'approved', 'rejected', 'succeeded', 'failed']),
  decidedBy: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  executedAt: isoDate.nullable(),
  providerRef: z.string().nullable(),
  failureReason: z.string().nullable(),
  ...timestamps,
});
export type Refund = z.infer<typeof refundSchema>;

export const refundsOf = table<Refund>('refunds');
