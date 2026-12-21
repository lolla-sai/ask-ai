import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { check, currency, dateInput, inRange, limitInput, listOf, mustGet, now, plural } from '../../shared/kit';
import { buildLine, discountSchema, editLine, lineEditInput, lineInput, money2 } from '../../shared/lines';
import { activeContact, perform } from '../../shared/refs';
import { invoiceSchema, invoicesOf, invoiceViewSchema, view, withTotals, type Invoice } from './entity';

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const idInput = { invoiceId: z.string().describe('Invoice id, e.g. inv_0002') };
const plusDays = (ctx: ActionContext, days: number) => new Date(ctx.clock.now().getTime() + days * 864e5).toISOString().slice(0, 10);
const label = (i: Invoice) => i.number;

function load(ctx: ActionContext, invoiceId: string) {
  return mustGet(invoicesOf(ctx), invoiceId, 'invoice');
}
function draft(i: Invoice) {
  check(i.status === 'draft', `${i.number} is ${i.status}; only draft invoices can be edited (void it and create a new one)`);
}
/** Save line/discount/tax changes and recompute stored totals. */
function save(ctx: ActionContext, i: Invoice, patch: Partial<Invoice>) {
  const next = { ...i, ...patch };
  return invoicesOf(ctx).update(i.id, { ...patch, ...withTotals(next), updatedAt: now(ctx) });
}

export const createInvoice = defineAction({
  id: 'invoices.create',
  ref: 'M28.A01',
  title: 'Create invoice',
  description: 'Create a draft invoice for a contact with line items (catalog products or custom lines). Due date defaults to 30 days. Issue it with invoices.issue.',
  kind: 'create',
  input: z.object({
    contactId: z.string(),
    currency,
    lineItems: z.array(z.object(lineInput)).min(1),
    dueDate: ymd.optional(),
    discount: discountSchema.optional(),
    taxRate: z.number().min(0).max(50).default(0).describe('Percent applied to taxable lines'),
    notes: z.string().trim().optional(),
    sourceQuoteId: z.string().optional(),
    subscriptionId: z.string().optional(),
  }),
  output: invoiceViewSchema,
  example: { contactId: 'con_0002', lineItems: [{ productId: 'prd_0004' }, { description: 'Travel', unitPrice: 150 }] },
  async handler(input, ctx) {
    const contact = await activeContact(ctx, input.contactId);
    const lineItems = [];
    for (const l of input.lineItems) lineItems.push(await buildLine(ctx, input.currency, l));
    const at = now(ctx);
    const seq = invoicesOf(ctx).all().length + 1;
    const base = { lineItems, discount: input.discount ?? null, taxRate: input.taxRate };
    const inv = invoicesOf(ctx).insert({
      id: ctx.ids.next('inv'), number: `INV-${String(seq).padStart(4, '0')}`, contactId: contact.id, currency: input.currency, ...base, ...withTotals(base),
      status: 'draft', issuedAt: null, dueDate: input.dueDate ?? plusDays(ctx, 30), notes: input.notes ?? null,
      sourceQuoteId: input.sourceQuoteId ?? null, subscriptionId: input.subscriptionId ?? null, voidReason: null, createdAt: at, updatedAt: at,
    });
    return ok(view(ctx, inv), `Draft ${inv.number} for ${contact.name}: ${money2(inv.currency, inv.total)}, due ${inv.dueDate}`, [{ type: 'invoice', id: inv.id, op: 'create' }]);
  },
});

export const getInvoice = defineAction({
  id: 'invoices.get',
  ref: 'M28.A02',
  title: 'Get invoice details',
  description: 'Fetch an invoice with line items, totals, amount paid, balance due, overdue days and last reminder.',
  kind: 'read',
  input: z.object(idInput),
  output: invoiceViewSchema,
  example: { invoiceId: 'inv_0003' },
  handler({ invoiceId }, ctx) {
    const v = view(ctx, load(ctx, invoiceId));
    return ok(v, `${v.number} (${v.contactName}): ${v.status}, ${v.paymentStatus}, balance ${money2(v.currency, v.balanceDue)}${v.overdue ? `, ${v.daysOverdue} days overdue` : ''}`);
  },
});

export const searchInvoices = defineAction({
  id: 'invoices.search',
  ref: 'M28.A03',
  title: 'Search invoices',
  description: 'Find invoices by number, contact(s), status, payment status, overdue, due dates, balance, or reminder history.',
  kind: 'read',
  input: z.object({
    query: z.string().trim().optional().describe('Invoice number or contact name'),
    contactId: z.string().optional(),
    contactIds: z.array(z.string()).optional(),
    status: z.enum(['draft', 'issued', 'void']).optional(),
    paymentStatus: z.enum(['unpaid', 'partial', 'paid']).optional(),
    overdue: z.boolean().optional(),
    dueAfter: dateInput.optional(),
    dueBefore: dateInput.optional(),
    minBalance: z.number().optional(),
    remindedWithinDays: z.number().int().min(1).optional().describe('Only invoices reminded in the last N days'),
    notRemindedWithinDays: z.number().int().min(1).optional().describe('Exclude invoices reminded in the last N days'),
    limit: limitInput,
  }),
  output: listOf(invoiceViewSchema),
  example: { status: 'issued', paymentStatus: 'partial' },
  handler(f, ctx) {
    const since = (days: number) => new Date(ctx.clock.now().getTime() - days * 864e5).toISOString();
    const q = f.query?.toLowerCase();
    const rows = invoicesOf(ctx)
      .all()
      .map((i) => view(ctx, i))
      .filter(
        (v) =>
          (!q || v.number.toLowerCase().includes(q) || v.contactName.toLowerCase().includes(q)) &&
          (!f.contactId || v.contactId === f.contactId) &&
          (!f.contactIds || f.contactIds.includes(v.contactId)) &&
          (!f.status || v.status === f.status) &&
          (!f.paymentStatus || (v.status === 'issued' && v.paymentStatus === f.paymentStatus)) &&
          (f.overdue === undefined || v.overdue === f.overdue) &&
          inRange(`${v.dueDate}T00:00:00.000Z`, f.dueAfter, f.dueBefore) &&
          (f.minBalance === undefined || v.balanceDue >= f.minBalance) &&
          (!f.remindedWithinDays || (v.lastReminderAt !== null && v.lastReminderAt >= since(f.remindedWithinDays))) &&
          (!f.notRemindedWithinDays || v.lastReminderAt === null || v.lastReminderAt < since(f.notRemindedWithinDays)),
      )
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return ok({ items: rows.slice(0, f.limit), total: rows.length }, `${plural(rows.length, 'invoice')}${rows.length ? `: ${rows.slice(0, 5).map((v) => `${v.number} ${v.contactName} ${money2(v.currency, v.balanceDue)} due`).join('; ')}` : ''}`);
  },
});

export const addInvoiceLineItem = defineAction({
  id: 'invoices.addLineItem',
  ref: 'M28.A04',
  title: 'Add invoice line item',
  description: 'Add a product or custom line to a draft invoice; totals are recalculated.',
  kind: 'update',
  input: z.object({ ...idInput, ...lineInput }),
  output: invoiceViewSchema,
  example: { invoiceId: 'inv_0006', productId: 'prd_0003', variantId: 'pvr_0002', quantity: 3 },
  async handler({ invoiceId, ...line }, ctx) {
    const inv = load(ctx, invoiceId);
    draft(inv);
    const next = save(ctx, inv, { lineItems: [...inv.lineItems, await buildLine(ctx, inv.currency, line)] });
    return ok(view(ctx, next), `${next.number} now ${money2(next.currency, next.total)} (${plural(next.lineItems.length, 'line')})`, [{ type: 'invoice', id: next.id, op: 'update' }]);
  },
});

export const updateDraftInvoice = defineAction({
  id: 'invoices.updateDraft',
  ref: 'M28.A05',
  title: 'Update draft invoice',
  description: 'Edit a draft invoice: change or remove a line (quantity 0), set a discount (null clears), tax rate or notes.',
  kind: 'update',
  input: z.object({
    ...idInput,
    line: z.object(lineEditInput).optional(),
    discount: discountSchema.nullable().optional(),
    taxRate: z.number().min(0).max(50).optional(),
    notes: z.string().trim().optional(),
  }),
  output: invoiceViewSchema,
  example: { invoiceId: 'inv_0006', discount: { type: 'percent', value: 10 }, notes: 'Thanks for your business' },
  handler({ invoiceId, line, ...rest }, ctx) {
    const inv = load(ctx, invoiceId);
    draft(inv);
    const patch: Partial<Invoice> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    if (line) patch.lineItems = editLine(inv.lineItems, line);
    check(Object.keys(patch).length, 'Nothing to change');
    const next = save(ctx, inv, patch);
    return ok(view(ctx, next), `Updated ${next.number}: total ${money2(next.currency, next.total)}`, [{ type: 'invoice', id: next.id, op: 'update' }]);
  },
});

export const setInvoiceDueDate = defineAction({
  id: 'invoices.setDueDate',
  ref: 'M28.A06',
  title: 'Set invoice due date',
  description: 'Change when a draft or issued (not fully paid) invoice is due, e.g. to grant an extension.',
  kind: 'update',
  input: z.object({ ...idInput, dueDate: ymd }),
  output: invoiceViewSchema,
  example: { invoiceId: 'inv_0002', dueDate: '2027-01-05' },
  handler({ invoiceId, dueDate }, ctx) {
    const inv = load(ctx, invoiceId);
    check(inv.status !== 'void', `${inv.number} is void`);
    check(view(ctx, inv).paymentStatus !== 'paid' || inv.status === 'draft', `${inv.number} is already paid`);
    const next = invoicesOf(ctx).update(inv.id, { dueDate, updatedAt: now(ctx) });
    return ok(view(ctx, next), `${next.number} is now due ${dueDate}`, [{ type: 'invoice', id: next.id, op: 'update' }]);
  },
});

export const issueInvoice = defineAction({
  id: 'invoices.issue',
  ref: 'M28.A07',
  title: 'Issue invoice',
  description: 'Finalize a draft invoice so it can be paid; it is locked against edits. Does not email it (use email.send).',
  kind: 'transition',
  input: z.object(idInput),
  output: invoiceViewSchema,
  example: { invoiceId: 'inv_0006' },
  handler({ invoiceId }, ctx) {
    const inv = load(ctx, invoiceId);
    if (inv.status === 'issued') return ok(view(ctx, inv), `${inv.number} was already issued`);
    draft(inv);
    check(inv.lineItems.length && inv.total > 0, `${inv.number} has no billable lines`);
    const today = ctx.clock.now().toISOString().slice(0, 10);
    const next = invoicesOf(ctx).update(inv.id, { status: 'issued', issuedAt: now(ctx), dueDate: inv.dueDate < today ? plusDays(ctx, 30) : inv.dueDate, updatedAt: now(ctx) });
    return ok(view(ctx, next), `Issued ${next.number} for ${money2(next.currency, next.total)}, due ${next.dueDate}`, [{ type: 'invoice', id: next.id, op: 'update' }]);
  },
});

export const sendInvoiceReminder = defineAction({
  id: 'invoices.sendReminder',
  ref: 'M28.A08',
  title: 'Send invoice reminder',
  description:
    'Email the contact a payment reminder for an issued invoice with a balance, using the Invoice reminder template (tpl_0001) unless another is given. ' +
    'Logged in email history (category invoice_reminder). To review first, use email.draft with the same template.',
  kind: 'external',
  risk: { external: true },
  input: z.object({ ...idInput, templateId: z.string().default('tpl_0001') }),
  output: z.object({ invoice: invoiceViewSchema, emailId: z.string() }),
  example: { invoiceId: 'inv_0002' },
  async handler({ invoiceId, templateId }, ctx) {
    const v = view(ctx, load(ctx, invoiceId));
    check(v.status === 'issued' && v.balanceDue > 0, `${v.number} has nothing to remind about (${v.status}, ${v.paymentStatus})`);
    const email = await perform(ctx, 'email.send', {
      contactId: v.contactId, templateId, category: 'invoice_reminder', relatedId: v.id,
      data: { 'invoice.number': v.number, 'invoice.balanceDue': v.balanceDue.toFixed(2), 'invoice.currency': v.currency, 'invoice.dueDate': v.dueDate },
    });
    return ok({ invoice: view(ctx, load(ctx, invoiceId)), emailId: String(email.id) }, `Reminded ${v.contactName} about ${v.number} (${money2(v.currency, v.balanceDue)})`, [{ type: 'email', id: String(email.id), op: 'create' }]);
  },
});

export const voidInvoice = defineAction({
  id: 'invoices.void',
  ref: 'M28.A09',
  title: 'Void unpaid invoice',
  description: 'Cancel an invoice that has no payments allocated. It stays on record with status void.',
  kind: 'transition',
  risk: { destructive: true },
  input: z.object({ ...idInput, reason: z.string().trim().optional() }),
  output: invoiceViewSchema,
  example: { invoiceId: 'inv_0007', reason: 'Billed in error' },
  handler({ invoiceId, reason }, ctx) {
    const inv = load(ctx, invoiceId);
    if (inv.status === 'void') return ok(view(ctx, inv), `${inv.number} was already void`);
    const v = view(ctx, inv);
    check(v.amountPaid === 0, `${inv.number} has ${money2(inv.currency, v.amountPaid)} paid; remove the allocations or refund first`);
    const next = invoicesOf(ctx).update(inv.id, { status: 'void', voidReason: reason ?? null, updatedAt: now(ctx) });
    return ok(view(ctx, next), `Voided ${next.number}`, [{ type: 'invoice', id: next.id, op: 'update' }]);
  },
});

export const listOverdueInvoices = defineAction({
  id: 'invoices.listOverdue',
  ref: 'M28.A10',
  title: 'List overdue invoices',
  description:
    'Issued invoices past their due date with a balance, most overdue first, with contact name, balance, days overdue and when they were last reminded. ' +
    'Use notRemindedWithinDays to skip customers reminded recently.',
  kind: 'read',
  input: z.object({ minDaysOverdue: z.number().int().min(0).default(0), notRemindedWithinDays: z.number().int().min(1).optional(), limit: limitInput }),
  output: listOf(invoiceViewSchema).extend({ totalBalance: z.number() }),
  example: { notRemindedWithinDays: 7 },
  handler({ minDaysOverdue, notRemindedWithinDays, limit }, ctx) {
    const cutoff = notRemindedWithinDays ? new Date(ctx.clock.now().getTime() - notRemindedWithinDays * 864e5).toISOString() : null;
    const rows = invoicesOf(ctx)
      .all()
      .map((i) => view(ctx, i))
      .filter((v) => v.overdue && v.daysOverdue >= minDaysOverdue && (!cutoff || !v.lastReminderAt || v.lastReminderAt < cutoff))
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
    const totalBalance = Math.round(rows.reduce((t, v) => t + v.balanceDue, 0) * 100) / 100;
    return ok(
      { items: rows.slice(0, limit), total: rows.length, totalBalance },
      `${plural(rows.length, 'overdue invoice')}${notRemindedWithinDays ? ` not reminded in the last ${notRemindedWithinDays} days (all of these match)` : ''} totalling ${totalBalance.toFixed(2)}${rows.length ? `: ${rows.map((v) => `${v.number} ${v.contactName} ${v.balanceDue.toFixed(2)} (${v.daysOverdue}d overdue, ${v.lastReminderAt ? `last reminded ${Math.floor((ctx.clock.now().getTime() - Date.parse(v.lastReminderAt)) / 864e5)}d ago` : 'never reminded'})`).join('; ')}` : ''}`,
    );
  },
});

export { invoiceSchema };
