import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { discountSchema, lineItemSchema, totalsSchema } from '../../shared/lines';

/** A proposed purchase. Line items are JSON on the quote (shared shape with invoices and orders). */
export const quoteSchema = z.object({
  id: z.string(),
  number: z.string(),
  contactId: z.string(),
  opportunityId: z.string().nullable(),
  currency: z.string(),
  lineItems: z.array(lineItemSchema),
  discount: discountSchema.nullable(),
  ...totalsSchema,
  status: z.enum(['draft', 'sent', 'accepted', 'declined', 'converted']),
  expiresOn: z.string().describe('YYYY-MM-DD'),
  sentAt: isoDate.nullable(),
  acceptedAt: isoDate.nullable(),
  acceptedBy: z.string().nullable(),
  invoiceId: z.string().nullable(),
  ...timestamps,
});
export type Quote = z.infer<typeof quoteSchema>;

export const quotesOf = table<Quote>('quotes');
