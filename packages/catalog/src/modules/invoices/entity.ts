import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';
import { isoDate, round2, table, timestamps } from '../../shared/kit';
import { discountSchema, lineItemSchema, priced, totalsSchema } from '../../shared/lines';

/**
 * Invoices store what was billed. What was paid is NOT stored here: it is derived from
 * payment_allocations (Payments module), and the last reminder from the emails table,
 * so there is a single source of truth for each fact.
 */
export const invoiceSchema = z.object({
  id: z.string(),
  number: z.string(),
  contactId: z.string(),
  currency: z.string(),
  lineItems: z.array(lineItemSchema),
  discount: discountSchema.nullable(),
  taxRate: z.number(),
  ...totalsSchema,
  status: z.enum(['draft', 'issued', 'void']),
  issuedAt: isoDate.nullable(),
  dueDate: z.string().describe('YYYY-MM-DD'),
  notes: z.string().nullable(),
  sourceQuoteId: z.string().nullable(),
  subscriptionId: z.string().nullable(),
  voidReason: z.string().nullable(),
  ...timestamps,
});
export type Invoice = z.infer<typeof invoiceSchema>;

export const invoicesOf = table<Invoice>('invoices');

export const invoiceViewSchema = invoiceSchema.extend({
  contactName: z.string(),
  amountPaid: z.number(),
  balanceDue: z.number(),
  paymentStatus: z.enum(['unpaid', 'partial', 'paid']),
  overdue: z.boolean(),
  daysOverdue: z.number().int(),
  lastReminderAt: isoDate.nullable(),
  reminderCount: z.number().int(),
});
export type InvoiceView = z.infer<typeof invoiceViewSchema>;

type Allocation = { invoiceId: string; amount: number };
type EmailRow = { relatedId: string | null; category: string | null; status: string; sentAt: string | null };
type ContactRow = { id: string; firstName: string; lastName: string | null };

/** Read-only joins: payments allocated, reminders sent, contact name. */
export function view(ctx: Pick<ActionContext, 'store' | 'clock'>, inv: Invoice): InvoiceView {
  const amountPaid = round2(ctx.store.collection<Allocation & { id: string }>('payment_allocations').all().filter((a) => a.invoiceId === inv.id).reduce((t, a) => t + a.amount, 0));
  const balanceDue = inv.status === 'void' ? 0 : round2(Math.max(0, inv.total - amountPaid));
  const today = ctx.clock.now().toISOString().slice(0, 10);
  const overdue = inv.status === 'issued' && balanceDue > 0 && inv.dueDate < today;
  const reminders = ctx.store
    .collection<EmailRow & { id: string }>('emails')
    .all()
    .filter((e) => e.relatedId === inv.id && e.category === 'invoice_reminder' && e.sentAt && ['sent', 'delivered', 'opened'].includes(e.status))
    .map((e) => e.sentAt!)
    .sort();
  const c = ctx.store.collection<ContactRow>('contacts').get(inv.contactId);
  return {
    ...inv,
    contactName: c ? [c.firstName, c.lastName].filter(Boolean).join(' ') : inv.contactId,
    amountPaid,
    balanceDue,
    paymentStatus: amountPaid <= 0 ? 'unpaid' : balanceDue > 0 ? 'partial' : 'paid',
    overdue,
    daysOverdue: overdue ? Math.floor((Date.parse(today) - Date.parse(inv.dueDate)) / 864e5) : 0,
    lastReminderAt: reminders.at(-1) ?? null,
    reminderCount: reminders.length,
  };
}

export const withTotals = (inv: Pick<Invoice, 'lineItems' | 'discount' | 'taxRate'>) => priced(inv.lineItems, inv.discount, inv.taxRate);
