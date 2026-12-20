import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction } from '../../shared/actions';
import { check, currency, mustGet, now } from '../../shared/kit';
import { buildLine, discountSchema, editLine, lineEditInput, lineInput, money2, totals } from '../../shared/lines';
import { activeContact, lookup, perform } from '../../shared/refs';
import { quoteSchema, quotesOf, type Quote } from './entity';

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const idInput = { quoteId: z.string().describe('Quote id, e.g. quo_0001') };
const today = (ctx: ActionContext) => ctx.clock.now().toISOString().slice(0, 10);
const plusDays = (ctx: ActionContext, d: number) => new Date(ctx.clock.now().getTime() + d * 864e5).toISOString().slice(0, 10);
const expired = (ctx: ActionContext, q: Quote) => q.status === 'sent' && q.expiresOn < today(ctx);
const view = (ctx: ActionContext, q: Quote) => ({ ...q, expired: expired(ctx, q) });
const viewSchema = quoteSchema.extend({ expired: z.boolean() });

function load(ctx: ActionContext, quoteId: string) {
  return mustGet(quotesOf(ctx), quoteId, 'quote');
}
/** Edits are allowed on drafts and on sent quotes (which go back to draft so they are re-sent). */
function save(ctx: ActionContext, q: Quote, patch: Partial<Quote>) {
  check(q.status === 'draft' || q.status === 'sent', `${q.number} is ${q.status} and can no longer change`);
  const next = { ...q, ...patch };
  return quotesOf(ctx).update(q.id, { ...patch, ...totals(next.lineItems, next.discount), status: 'draft', updatedAt: now(ctx) });
}
const changed = (ctx: ActionContext, q: Quote, text: string) =>
  ok(view(ctx, q), `${q.number}: ${text}; total ${money2(q.currency, q.total)}`, [{ type: 'quote', id: q.id, op: 'update' as const }]);

export const createQuote = defineAction({
  id: 'quotes.create',
  ref: 'M27.A01',
  title: 'Create quote',
  description: 'Draft a quote (proposal) for a contact, optionally tied to an opportunity, with line items. Expires in 30 days by default.',
  kind: 'create',
  input: z.object({
    contactId: z.string(),
    opportunityId: z.string().optional(),
    currency,
    lineItems: z.array(z.object(lineInput)).default([]),
    expiresOn: ymd.optional(),
  }),
  output: viewSchema,
  example: { contactId: 'con_0003', opportunityId: 'opp_0002', lineItems: [{ productId: 'prd_0002', quantity: 5 }] },
  async handler(input, ctx) {
    const contact = await activeContact(ctx, input.contactId);
    if (input.opportunityId) await lookup(ctx, 'opportunities.get', { opportunityId: input.opportunityId });
    const lineItems = [];
    for (const l of input.lineItems) lineItems.push(await buildLine(ctx, input.currency, l));
    const at = now(ctx);
    const q = quotesOf(ctx).insert({
      id: ctx.ids.next('quo'), number: `Q-${String(quotesOf(ctx).all().length + 1).padStart(4, '0')}`, contactId: contact.id, opportunityId: input.opportunityId ?? null,
      currency: input.currency, lineItems, discount: null, ...totals(lineItems, null), status: 'draft', expiresOn: input.expiresOn ?? plusDays(ctx, 30),
      sentAt: null, acceptedAt: null, acceptedBy: null, invoiceId: null, createdAt: at, updatedAt: at,
    });
    return ok(view(ctx, q), `Draft quote ${q.number} for ${contact.name}: ${money2(q.currency, q.total)}`, [{ type: 'quote', id: q.id, op: 'create' }]);
  },
});

export const getQuote = getAction({
  noun: 'quote', rows: quotesOf, schema: quoteSchema, label: (q) => `${q.number} (${q.status}, ${money2(q.currency, q.total)}, expires ${q.expiresOn})`, idKey: 'quoteId',
  id: 'quotes.get', ref: 'M27.A02', title: 'Get quote details', description: 'Fetch a quote with line items, discount, totals, status and expiry.', example: 'quo_0001',
});

export const searchQuotes = searchAction({
  noun: 'quote', rows: quotesOf, schema: quoteSchema, label: (q) => q.number,
  id: 'quotes.search',
  ref: 'M27.A03',
  title: 'Search quotes',
  description: 'Find quotes by number, contact, opportunity or status; expiredOnly finds sent quotes past their expiry.',
  text: (q) => [q.number, ...q.lineItems.map((l) => l.description)],
  filters: { contactId: z.string().optional(), opportunityId: z.string().optional(), status: quoteSchema.shape.status.optional(), expiredOnly: z.boolean().optional() },
  match: (q, f, ctx) => (!f.contactId || q.contactId === f.contactId) && (!f.opportunityId || q.opportunityId === f.opportunityId) && (!f.status || q.status === f.status) && (!f.expiredOnly || expired(ctx, q)),
  example: { status: 'sent' },
});

export const addQuoteLineItem = defineAction({
  id: 'quotes.addLineItem',
  ref: 'M27.A04',
  title: 'Add quote line item',
  description: 'Add a product (default price) or custom line to a draft or sent quote. A sent quote goes back to draft.',
  kind: 'update',
  input: z.object({ ...idInput, ...lineInput }),
  output: viewSchema,
  example: { quoteId: 'quo_0001', productId: 'prd_0004' },
  async handler({ quoteId, ...line }, ctx) {
    const q = load(ctx, quoteId);
    const next = save(ctx, q, { lineItems: [...q.lineItems, await buildLine(ctx, q.currency, line)] });
    return changed(ctx, next, `added ${next.lineItems.at(-1)!.description}`);
  },
});

export const updateQuoteLineItem = defineAction({
  id: 'quotes.updateLineItem',
  ref: 'M27.A05',
  title: 'Update quote line item',
  description: 'Change the quantity, unit price or description of a quote line (quantity 0 removes it).',
  kind: 'update',
  input: z.object({ ...idInput, ...lineEditInput }),
  output: viewSchema,
  example: { quoteId: 'quo_0001', lineItemId: 'lin_q001', quantity: 12 },
  handler({ quoteId, ...edit }, ctx) {
    const q = load(ctx, quoteId);
    return changed(ctx, save(ctx, q, { lineItems: editLine(q.lineItems, edit) }), `updated line ${edit.lineItemId}`);
  },
});

export const setQuoteExpiry = defineAction({
  id: 'quotes.setExpiry',
  ref: 'M27.A06',
  title: 'Set quote expiry',
  description: 'Change the date a quote stops being acceptable (e.g. extend an expired quote). Does not reset a sent quote to draft.',
  kind: 'update',
  input: z.object({ ...idInput, expiresOn: ymd }),
  output: viewSchema,
  example: { quoteId: 'quo_0002', expiresOn: '2027-01-15' },
  handler({ quoteId, expiresOn }, ctx) {
    const q = load(ctx, quoteId);
    check(q.status === 'draft' || q.status === 'sent', `${q.number} is ${q.status}`);
    check(expiresOn >= today(ctx), 'The expiry date must not be in the past');
    return changed(ctx, quotesOf(ctx).update(q.id, { expiresOn, updatedAt: now(ctx) }), `expires ${expiresOn}`);
  },
});

export const applyQuoteDiscount = defineAction({
  id: 'quotes.applyDiscount',
  ref: 'M27.A07',
  title: 'Apply quote discount',
  description: 'Apply a percent or fixed-amount discount to the whole quote (null removes it).',
  kind: 'update',
  input: z.object({ ...idInput, discount: discountSchema.nullable() }),
  output: viewSchema,
  example: { quoteId: 'quo_0001', discount: { type: 'percent', value: 10 } },
  handler({ quoteId, discount }, ctx) {
    check(!discount || discount.type !== 'percent' || discount.value <= 100, 'A percent discount cannot exceed 100');
    const next = save(ctx, load(ctx, quoteId), { discount });
    return changed(ctx, next, discount ? `discount ${discount.type === 'percent' ? `${discount.value}%` : money2(next.currency, discount.value)}` : 'discount removed');
  },
});

export const sendQuote = defineAction({
  id: 'quotes.send',
  ref: 'M27.A08',
  title: 'Send quote for acceptance',
  description: 'Email the quote to the contact with an acceptance link. It must have lines and not be expired.',
  kind: 'external',
  risk: { external: true },
  input: z.object({ ...idInput, message: z.string().trim().optional() }),
  output: viewSchema,
  example: { quoteId: 'quo_0001' },
  async handler({ quoteId, message }, ctx) {
    const q = load(ctx, quoteId);
    check(q.status === 'draft' || q.status === 'sent', `${q.number} is ${q.status}`);
    check(q.lineItems.length && q.total > 0, `${q.number} has no lines`);
    check(q.expiresOn >= today(ctx), `${q.number} expired on ${q.expiresOn}; extend it with quotes.setExpiry`);
    const lines = q.lineItems.map((l) => `- ${l.description} × ${l.quantity}: ${(l.quantity * l.unitPrice).toFixed(2)}`).join('\n');
    const email = await perform(ctx, 'email.send', {
      contactId: q.contactId, subject: `Quote ${q.number}`, category: 'quote', relatedId: q.id,
      body: `${message ?? 'Here is your quote.'}\n\n${lines}\nTotal: ${money2(q.currency, q.total)}\nValid until ${q.expiresOn}.\nAccept: https://pay.ourco.com/q/${q.id}`,
    });
    const next = quotesOf(ctx).update(q.id, { status: 'sent', sentAt: now(ctx), updatedAt: now(ctx) });
    return ok(view(ctx, next), `Sent ${q.number} (${money2(q.currency, q.total)}) to ${String(email.to)}`, [{ type: 'quote', id: q.id, op: 'update' }, { type: 'email', id: String(email.id), op: 'create' }]);
  },
});

export const recordQuoteAcceptance = defineAction({
  id: 'quotes.recordAcceptance',
  ref: 'M27.A09',
  title: 'Record quote acceptance',
  description: 'Record that the customer accepted a sent quote (or declined it with accepted=false). Expired quotes cannot be accepted.',
  kind: 'transition',
  input: z.object({ ...idInput, accepted: z.boolean().default(true), acceptedBy: z.string().trim().optional().describe('Name of the person who signed') }),
  output: viewSchema,
  example: { quoteId: 'quo_0002', acceptedBy: 'Sarah Patel' },
  handler({ quoteId, accepted, acceptedBy }, ctx) {
    const q = load(ctx, quoteId);
    if (q.status === (accepted ? 'accepted' : 'declined')) return ok(view(ctx, q), `${q.number} was already ${q.status}`);
    check(q.status === 'sent', `${q.number} is ${q.status}; only sent quotes can be accepted or declined`);
    check(!accepted || !expired(ctx, q), `${q.number} expired on ${q.expiresOn}; extend it and send it again`);
    const next = quotesOf(ctx).update(q.id, accepted ? { status: 'accepted', acceptedAt: now(ctx), acceptedBy: acceptedBy ?? null, updatedAt: now(ctx) } : { status: 'declined', updatedAt: now(ctx) });
    return ok(view(ctx, next), `${q.number} ${next.status}`, [{ type: 'quote', id: q.id, op: 'update' }]);
  },
});

export const convertQuoteToInvoice = defineAction({
  id: 'quotes.convertToInvoice',
  ref: 'M27.A10',
  title: 'Convert accepted quote to invoice',
  description: 'Create a draft invoice from an accepted quote (same lines and discount). Issue it with invoices.issue.',
  kind: 'create',
  input: z.object({ ...idInput, dueDate: ymd.optional() }),
  output: z.object({ quote: viewSchema, invoiceId: z.string(), invoiceNumber: z.string() }),
  example: { quoteId: 'quo_0003' },
  async handler({ quoteId, dueDate }, ctx) {
    const q = load(ctx, quoteId);
    if (q.status === 'converted' && q.invoiceId) return ok({ quote: view(ctx, q), invoiceId: q.invoiceId, invoiceNumber: '' }, `${q.number} was already converted to ${q.invoiceId}`);
    check(q.status === 'accepted', `${q.number} is ${q.status}; only accepted quotes can be invoiced`);
    const inv = await perform(ctx, 'invoices.create', {
      contactId: q.contactId, currency: q.currency, dueDate, discount: q.discount ?? undefined, sourceQuoteId: q.id,
      lineItems: q.lineItems.map((l) => ({ productId: l.productId ?? undefined, variantId: l.variantId ?? undefined, priceId: l.priceId ?? undefined, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice })),
    });
    const next = quotesOf(ctx).update(q.id, { status: 'converted', invoiceId: String(inv.id), updatedAt: now(ctx) });
    return ok({ quote: view(ctx, next), invoiceId: String(inv.id), invoiceNumber: String(inv.number) }, `Converted ${q.number} into draft invoice ${String(inv.number)}`, [{ type: 'quote', id: q.id, op: 'update' }, { type: 'invoice', id: String(inv.id), op: 'create' }]);
  },
});
