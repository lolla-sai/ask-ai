import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction } from '../../shared/actions';
import { check, currency, dateInput, inRange, money, mustGet, now, round2 } from '../../shared/kit';
import { money2 } from '../../shared/lines';
import { activeContact, lookup } from '../../shared/refs';
import { allocationSchema, allocationsOf, CARD_FAILURES, methodSchema, paymentRequestSchema, paymentRequestsOf, paymentSchema, paymentsOf, type Payment } from './entity';

const allocated = (ctx: ActionContext, paymentId: string) => round2(allocationsOf(ctx).all().filter((a) => a.paymentId === paymentId).reduce((t, a) => t + a.amount, 0));
const paymentView = (ctx: ActionContext, p: Payment) => {
  const allocations = allocationsOf(ctx).all().filter((a) => a.paymentId === p.id);
  return { ...p, allocations, unallocated: p.status === 'succeeded' ? round2(p.amount - allocated(ctx, p.id)) : 0 };
};
const paymentViewSchema = paymentSchema.extend({ allocations: z.array(allocationSchema), unallocated: z.number() });

type InvoiceView = { id: string; number: string; contactId: string; currency: string; status: string; balanceDue: number };
const invoice = async (ctx: ActionContext, invoiceId: string) => (await lookup(ctx, 'invoices.get', { invoiceId })) as unknown as InvoiceView;

/** Allocate up to `amount` of a payment to an invoice; returns the allocation. */
async function allocate(ctx: ActionContext, p: Payment, invoiceId: string, amount?: number) {
  check(p.status === 'succeeded', `Payment ${p.id} ${p.status}; only successful payments can be allocated`);
  const inv = await invoice(ctx, invoiceId);
  check(inv.status === 'issued', `${inv.number} is ${inv.status}; only issued invoices take payments`);
  check(inv.contactId === p.contactId, `${inv.number} belongs to another contact`);
  check(inv.currency === p.currency, `${inv.number} is in ${inv.currency}, the payment in ${p.currency}`);
  const free = round2(p.amount - allocated(ctx, p.id));
  const value = round2(amount ?? Math.min(free, inv.balanceDue));
  check(value > 0, free <= 0 ? `Payment ${p.id} is fully allocated` : `${inv.number} has no balance due`);
  check(value <= free, `Only ${money2(p.currency, free)} of payment ${p.id} is unallocated`);
  check(value <= inv.balanceDue, `${inv.number} only has ${money2(inv.currency, inv.balanceDue)} due`);
  return { allocation: allocationsOf(ctx).insert({ id: ctx.ids.next('pal'), paymentId: p.id, invoiceId, amount: value, createdAt: now(ctx) }), inv };
}

export const createPaymentRequest = defineAction({
  id: 'payments.createRequest',
  ref: 'M29.A01',
  title: 'Create payment request',
  description: "Create a payment link for a contact: for an invoice's balance (invoiceId) or an amount with a description. Share the URL by email or SMS.",
  kind: 'create',
  input: z.object({ contactId: z.string().optional(), invoiceId: z.string().optional(), amount: money.optional(), currency, description: z.string().trim().optional() }),
  output: paymentRequestSchema,
  example: { invoiceId: 'inv_0002' },
  async handler(input, ctx) {
    let { contactId, amount, description } = input;
    let cur = input.currency;
    if (input.invoiceId) {
      const inv = await invoice(ctx, input.invoiceId);
      check(inv.status === 'issued' && inv.balanceDue > 0, `${inv.number} has no open balance`);
      check(!contactId || contactId === inv.contactId, `${inv.number} belongs to ${inv.contactId}`);
      contactId = inv.contactId;
      amount ??= inv.balanceDue;
      check(amount <= inv.balanceDue, `${inv.number} only has ${money2(inv.currency, inv.balanceDue)} due`);
      cur = inv.currency;
      description ??= `Payment for ${inv.number}`;
    }
    check(contactId, 'Give a contactId or an invoiceId');
    check(amount && amount > 0, 'Give an amount');
    const contact = await activeContact(ctx, contactId);
    const id = ctx.ids.next('prq');
    const at = now(ctx);
    const r = paymentRequestsOf(ctx).insert({ id, contactId, invoiceId: input.invoiceId ?? null, amount, currency: cur, description: description ?? 'Payment', status: 'open', url: `https://pay.ourco.com/r/${id}`, paymentId: null, createdAt: at, updatedAt: at });
    return ok(r, `Payment request ${money2(cur, amount)} for ${contact.name}: ${r.url}`, [{ type: 'payment_request', id, op: 'create' }]);
  },
});

export const getPaymentRequest = getAction({
  noun: 'payment request', rows: paymentRequestsOf, schema: paymentRequestSchema, label: (r) => `${r.id} (${r.status}, ${money2(r.currency, r.amount)})`, idKey: 'paymentRequestId',
  id: 'payments.getRequest', ref: 'M29.A02', title: 'Get payment request', description: 'Fetch a payment request: amount, link, status and the payment that settled it.', example: 'prq_0001',
});

export const cancelPaymentRequest = defineAction({
  id: 'payments.cancelRequest',
  ref: 'M29.A03',
  title: 'Cancel unpaid payment request',
  description: 'Deactivate an open payment link so it can no longer be paid.',
  kind: 'transition',
  risk: { destructive: true },
  input: z.object({ paymentRequestId: z.string() }),
  output: paymentRequestSchema,
  example: { paymentRequestId: 'prq_0001' },
  handler({ paymentRequestId }, ctx) {
    const r = mustGet(paymentRequestsOf(ctx), paymentRequestId, 'payment request');
    if (r.status === 'cancelled') return ok(r, `${r.id} was already cancelled`);
    check(r.status === 'open', `${r.id} is already paid`);
    const next = paymentRequestsOf(ctx).update(r.id, { status: 'cancelled', updatedAt: now(ctx) });
    return ok(next, `Cancelled payment request ${r.id}`, [{ type: 'payment_request', id: r.id, op: 'update' }]);
  },
});

export const recordPayment = defineAction({
  id: 'payments.record',
  ref: 'M29.A04',
  title: 'Record simulated payment',
  description:
    'Record a payment from a contact (simulated processor). With invoiceId it is allocated to that invoice; with paymentRequestId it settles the request. ' +
    'Test cards ending 0002 (declined), 9995 (insufficient funds), 0069 (expired) fail; the failed attempt is recorded.',
  kind: 'create',
  risk: { external: true },
  input: z.object({
    contactId: z.string().optional(),
    amount: money.optional().describe('Defaults to the invoice balance or request amount'),
    currency,
    method: methodSchema.default('card'),
    cardLast4: z.string().regex(/^\d{4}$/).optional(),
    invoiceId: z.string().optional(),
    paymentRequestId: z.string().optional(),
  }),
  output: paymentViewSchema,
  example: { invoiceId: 'inv_0003', method: 'card', cardLast4: '4242' },
  async handler(input, ctx) {
    let { contactId, amount } = input;
    let cur = input.currency;
    const req = input.paymentRequestId ? mustGet(paymentRequestsOf(ctx), input.paymentRequestId, 'payment request') : null;
    if (req) {
      check(req.status === 'open', `Payment request ${req.id} is ${req.status}`);
      contactId ??= req.contactId;
      amount ??= req.amount;
      cur = req.currency;
    }
    const invoiceId = input.invoiceId ?? req?.invoiceId ?? undefined;
    if (invoiceId) {
      const inv = await invoice(ctx, invoiceId);
      contactId ??= inv.contactId;
      amount ??= inv.balanceDue;
      cur = inv.currency;
    }
    check(contactId, 'Give a contactId, invoiceId or paymentRequestId');
    check(amount && amount > 0, 'Give an amount');
    const contact = await activeContact(ctx, contactId);
    const failure = input.method === 'card' && input.cardLast4 ? CARD_FAILURES[input.cardLast4] : undefined;
    const at = now(ctx);
    const seq = paymentsOf(ctx).all().filter((p) => p.receiptNumber).length + 1;
    const p = paymentsOf(ctx).insert({
      id: ctx.ids.next('pay'), contactId, amount, currency: cur, method: input.method, cardLast4: input.cardLast4 ?? null,
      status: failure ? 'failed' : 'succeeded', failureCode: failure?.code ?? null, failureMessage: failure?.message ?? null,
      paymentRequestId: req?.id ?? null, receiptNumber: failure ? null : `RCPT-${String(seq).padStart(4, '0')}`, paidAt: at, createdAt: at, updatedAt: at,
    });
    const affected = [{ type: 'payment', id: p.id, op: 'create' as const }];
    if (failure) return ok(paymentView(ctx, p), `Payment of ${money2(cur, amount)} from ${contact.name} FAILED: ${failure.code}. ${failure.nextStep}`, affected);
    if (req) paymentRequestsOf(ctx).update(req.id, { status: 'paid', paymentId: p.id, updatedAt: at });
    let note = '';
    if (invoiceId) {
      const { allocation, inv } = await allocate(ctx, p, invoiceId);
      note = `, applied ${money2(cur, allocation.amount)} to ${inv.number}`;
      affected.push({ type: 'payment_allocation', id: allocation.id, op: 'create' });
    }
    return ok(paymentView(ctx, p), `Recorded ${money2(cur, amount)} from ${contact.name} (${p.receiptNumber})${note}`, affected);
  },
});

export const getPayment = defineAction({
  id: 'payments.get',
  ref: 'M29.A05',
  title: 'Get payment details',
  description: 'Fetch a payment with its status, method, invoice allocations and unallocated amount.',
  kind: 'read',
  input: z.object({ paymentId: z.string() }),
  output: paymentViewSchema,
  example: { paymentId: 'pay_0002' },
  handler({ paymentId }, ctx) {
    const v = paymentView(ctx, mustGet(paymentsOf(ctx), paymentId, 'payment'));
    return ok(v, `${v.id}: ${money2(v.currency, v.amount)} ${v.status} via ${v.method}; allocated to ${v.allocations.map((a) => a.invoiceId).join(', ') || 'nothing'}${v.unallocated ? `, ${v.unallocated.toFixed(2)} unallocated` : ''}`);
  },
});

export const searchPayments = searchAction({
  noun: 'payment', rows: paymentsOf, schema: paymentSchema, label: (p) => `${p.id} ${money2(p.currency, p.amount)} ${p.status}`,
  id: 'payments.search',
  ref: 'M29.A06',
  title: 'Search payments',
  description: 'Find payments by contact, status (succeeded/failed), method, invoice, amount or date.',
  text: (p) => [p.receiptNumber, p.failureCode],
  filters: {
    contactId: z.string().optional(),
    status: z.enum(['succeeded', 'failed']).optional(),
    method: methodSchema.optional(),
    invoiceId: z.string().optional(),
    minAmount: z.number().optional(),
    paidAfter: dateInput.optional(),
    paidBefore: dateInput.optional(),
  },
  match: (p, f, ctx) =>
    (!f.contactId || p.contactId === f.contactId) && (!f.status || p.status === f.status) && (!f.method || p.method === f.method) &&
    (f.minAmount === undefined || p.amount >= f.minAmount) && inRange(p.paidAt, f.paidAfter, f.paidBefore) &&
    (!f.invoiceId || allocationsOf(ctx).all().some((a) => a.paymentId === p.id && a.invoiceId === f.invoiceId)),
  sort: (a, b) => b.paidAt.localeCompare(a.paidAt),
  example: { status: 'failed' },
});

export const allocatePayment = defineAction({
  id: 'payments.allocate',
  ref: 'M29.A07',
  title: 'Allocate payment to invoice',
  description: "Apply (part of) a payment's unallocated amount to an issued invoice of the same contact. Defaults to as much as both allow.",
  kind: 'link',
  input: z.object({ paymentId: z.string(), invoiceId: z.string(), amount: money.optional() }),
  output: allocationSchema,
  example: { paymentId: 'pay_0004', invoiceId: 'inv_0007' },
  async handler({ paymentId, invoiceId, amount }, ctx) {
    const { allocation, inv } = await allocate(ctx, mustGet(paymentsOf(ctx), paymentId, 'payment'), invoiceId, amount);
    return ok(allocation, `Applied ${allocation.amount.toFixed(2)} of ${paymentId} to ${inv.number}`, [{ type: 'payment_allocation', id: allocation.id, op: 'link' }]);
  },
});

export const removeAllocation = defineAction({
  id: 'payments.removeAllocation',
  ref: 'M29.A08',
  title: 'Remove payment allocation',
  description: "Undo an allocation (e.g. applied to the wrong invoice). The invoice's balance goes back up and the amount becomes unallocated.",
  kind: 'link',
  risk: { destructive: true },
  input: z.object({ allocationId: z.string() }),
  output: allocationSchema,
  example: { allocationId: 'pal_0002' },
  handler({ allocationId }, ctx) {
    const a = mustGet(allocationsOf(ctx), allocationId, 'payment allocation');
    allocationsOf(ctx).remove(a.id);
    return ok(a, `Removed ${a.amount.toFixed(2)} of ${a.paymentId} from ${a.invoiceId}`, [{ type: 'payment_allocation', id: a.id, op: 'unlink' }]);
  },
});

export const paymentReceipt = defineAction({
  id: 'payments.receipt',
  ref: 'M29.A09',
  title: 'Generate payment receipt',
  description: 'Produce a receipt (number, payer, amount, method, invoices paid) for a successful payment, as structured data and plain text.',
  kind: 'read',
  input: z.object({ paymentId: z.string() }),
  output: z.object({ receiptNumber: z.string(), text: z.string() }),
  example: { paymentId: 'pay_0001' },
  async handler({ paymentId }, ctx) {
    const p = paymentView(ctx, mustGet(paymentsOf(ctx), paymentId, 'payment'));
    check(p.status === 'succeeded' && p.receiptNumber, `${p.id} failed; there is no receipt`);
    const contact = await activeContact(ctx, p.contactId);
    const lines = [
      `Receipt ${p.receiptNumber}`, `Date: ${p.paidAt.slice(0, 10)}`, `Received from: ${contact.name}`, `Amount: ${money2(p.currency, p.amount)}`,
      `Method: ${p.method}${p.cardLast4 ? ` ending ${p.cardLast4}` : ''}`, ...p.allocations.map((a) => `Applied to ${a.invoiceId}: ${a.amount.toFixed(2)}`),
    ];
    return ok({ receiptNumber: p.receiptNumber, text: lines.join('\n') }, `Receipt ${p.receiptNumber} for ${money2(p.currency, p.amount)}`);
  },
});

export const paymentFailure = defineAction({
  id: 'payments.failureDetails',
  ref: 'M29.A10',
  title: 'Get payment failure details',
  description: 'Why a payment failed (code, message) and the suggested next step.',
  kind: 'read',
  input: z.object({ paymentId: z.string() }),
  output: z.object({ paymentId: z.string(), failed: z.boolean(), code: z.string().nullable(), message: z.string().nullable(), nextStep: z.string().nullable() }),
  example: { paymentId: 'pay_0003' },
  handler({ paymentId }, ctx) {
    const p = mustGet(paymentsOf(ctx), paymentId, 'payment');
    if (p.status !== 'failed') return ok({ paymentId, failed: false, code: null, message: null, nextStep: null }, `${p.id} succeeded`);
    const info = Object.values(CARD_FAILURES).find((f) => f.code === p.failureCode);
    return ok({ paymentId, failed: true, code: p.failureCode, message: p.failureMessage, nextStep: info?.nextStep ?? null }, `${p.id} failed: ${p.failureCode} — ${p.failureMessage} ${info?.nextStep ?? ''}`);
  },
});
