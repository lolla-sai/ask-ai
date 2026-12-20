import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, dateInput, inRange, money, now, round2 } from '../../shared/kit';
import { money2 } from '../../shared/lines';
import { lookup } from '../../shared/refs';
import { refundSchema, refundsOf, type Refund } from './entity';

const base = { noun: 'refund request', rows: refundsOf, schema: refundSchema, label: (r: Refund) => `${r.id} (${money2(r.currency, r.amount)})`, idKey: 'refundId' };
type Payment = { id: string; contactId: string; amount: number; currency: string; status: string; method: string };
const PENDING = ['requested', 'approved'];

async function balance(ctx: ActionContext, paymentId: string, ignoreRefundId?: string) {
  const p = (await lookup(ctx, 'payments.get', { paymentId })) as unknown as Payment;
  const rows = refundsOf(ctx).all().filter((r) => r.paymentId === paymentId && r.id !== ignoreRefundId);
  const refunded = round2(rows.filter((r) => r.status === 'succeeded').reduce((t, r) => t + r.amount, 0));
  const pending = round2(rows.filter((r) => PENDING.includes(r.status)).reduce((t, r) => t + r.amount, 0));
  const refundable = p.status === 'succeeded' ? round2(Math.max(0, p.amount - refunded - pending)) : 0;
  return { payment: p, refunded, pending, refundable };
}

export const createRefundRequest = defineAction({
  id: 'refunds.create',
  ref: 'M33.A01',
  title: 'Create refund request',
  description: 'Request a refund on a successful payment (full refundable balance by default, or a partial amount). It needs approval before it is executed.',
  kind: 'create',
  input: z.object({ paymentId: z.string(), amount: money.optional(), reason: z.string().trim().optional() }),
  output: refundSchema,
  example: { paymentId: 'pay_0004', amount: 100, reason: 'Duplicate charge' },
  async handler({ paymentId, amount, reason }, ctx) {
    const b = await balance(ctx, paymentId);
    check(b.payment.status === 'succeeded', `Payment ${paymentId} failed; nothing to refund`);
    const value = amount ?? b.refundable;
    check(value > 0 && value <= b.refundable, `Only ${money2(b.payment.currency, b.refundable)} of ${paymentId} can be refunded (refunded ${b.refunded}, pending ${b.pending})`);
    const at = now(ctx);
    const r = refundsOf(ctx).insert({
      id: ctx.ids.next('rfd'), paymentId, contactId: b.payment.contactId, amount: value, currency: b.payment.currency, reason: reason ?? null, status: 'requested',
      decidedBy: null, rejectionReason: null, executedAt: null, providerRef: null, failureReason: null, createdAt: at, updatedAt: at,
    });
    return ok(r, `Refund request ${r.id}: ${money2(r.currency, r.amount)} on ${paymentId}, awaiting approval`, [{ type: 'refund', id: r.id, op: 'create' }]);
  },
});

export const getRefundRequest = getAction({ ...base, id: 'refunds.get', ref: 'M33.A02', title: 'Get refund request', description: 'Fetch a refund request: payment, amount, reason, approval and execution status.', example: 'rfd_0001' });

export const searchRefundRequests = searchAction({
  ...base,
  nounPlural: 'refund requests',
  id: 'refunds.search',
  ref: 'M33.A03',
  title: 'Search refund requests',
  description: 'Find refund requests by contact, payment, status or date (e.g. all requests awaiting approval).',
  text: (r) => [r.reason, r.id],
  filters: { contactId: z.string().optional(), paymentId: z.string().optional(), status: refundSchema.shape.status.optional(), createdAfter: dateInput.optional(), createdBefore: dateInput.optional() },
  match: (r, f) => (!f.contactId || r.contactId === f.contactId) && (!f.paymentId || r.paymentId === f.paymentId) && (!f.status || r.status === f.status) && inRange(r.createdAt, f.createdAfter, f.createdBefore),
  example: { status: 'requested' },
});

const pending = (r: Refund) => check(r.status === 'requested', `${r.id} is ${r.status}; only requested refunds can be edited`);

export const setRefundReason = updateAction({
  ...base,
  id: 'refunds.setReason',
  ref: 'M33.A04',
  title: 'Set refund reason',
  description: 'Record or change why a refund is being given.',
  fields: { reason: z.string().trim().min(1) },
  example: { refundId: 'rfd_0001', reason: 'Product arrived damaged' },
  apply: (r, { reason }) => (r.reason === reason ? null : { reason }),
  summary: (r) => `${r.id} reason: ${r.reason}`,
});

export const setPartialRefundAmount = updateAction({
  ...base,
  id: 'refunds.setAmount',
  ref: 'M33.A05',
  title: 'Set partial refund amount',
  description: 'Change the amount of a pending refund request, up to the payment\'s refundable balance.',
  fields: { amount: money },
  example: { refundId: 'rfd_0001', amount: 25 },
  async apply(r, { amount }, ctx) {
    pending(r);
    const b = await balance(ctx, r.paymentId, r.id);
    check(amount > 0 && amount <= b.refundable, `At most ${money2(r.currency, b.refundable)} can be refunded on ${r.paymentId}`);
    return r.amount === amount ? null : { amount };
  },
  summary: (r) => `${r.id} is now ${money2(r.currency, r.amount)}`,
});

export const checkRefundableBalance = defineAction({
  id: 'refunds.refundableBalance',
  ref: 'M33.A06',
  title: 'Check refundable balance',
  description: 'How much of a payment can still be refunded: amount, already refunded, pending requests, and remaining.',
  kind: 'read',
  input: z.object({ paymentId: z.string() }),
  output: z.object({ paymentId: z.string(), currency: z.string(), amount: z.number(), refunded: z.number(), pending: z.number(), refundable: z.number() }),
  example: { paymentId: 'pay_0002' },
  async handler({ paymentId }, ctx) {
    const b = await balance(ctx, paymentId);
    const out = { paymentId, currency: b.payment.currency, amount: b.payment.amount, refunded: b.refunded, pending: b.pending, refundable: b.refundable };
    return ok(out, `${paymentId}: ${money2(out.currency, out.refundable)} refundable of ${out.amount.toFixed(2)} (refunded ${out.refunded.toFixed(2)}, pending ${out.pending.toFixed(2)})`);
  },
});

export const approveRefund = transitionAction({
  ...base,
  id: 'refunds.approve',
  ref: 'M33.A07',
  title: 'Approve refund request',
  description: 'Approve a requested refund so it can be executed.',
  from: ['requested'],
  to: 'approved',
  example: { refundId: 'rfd_0001' },
  extra: (_r, _i, ctx) => ({ decidedBy: ctx.actor.id }),
  summary: (r) => `Approved ${r.id} (${money2(r.currency, r.amount)})`,
});

export const rejectRefund = transitionAction({
  ...base,
  id: 'refunds.reject',
  ref: 'M33.A08',
  title: 'Reject refund request',
  description: 'Decline a requested refund, with a reason.',
  from: ['requested'],
  to: 'rejected',
  fields: { reason: z.string().trim().min(1) },
  example: { refundId: 'rfd_0001', reason: 'Outside the 30-day refund window' },
  extra: (_r, { reason }, ctx) => ({ decidedBy: ctx.actor.id, rejectionReason: reason }),
  summary: (r) => `Rejected ${r.id}: ${r.rejectionReason}`,
});

export const executeRefund = defineAction({
  id: 'refunds.execute',
  ref: 'M33.A09',
  title: 'Execute simulated refund',
  description: 'Send an approved refund back to the customer (simulated processor). Cash payments cannot be refunded electronically and fail.',
  kind: 'external',
  risk: { external: true, destructive: true },
  input: z.object({ refundId: z.string() }),
  output: refundSchema,
  example: { refundId: 'rfd_0002' },
  async handler({ refundId }, ctx) {
    const r = refundsOf(ctx).get(refundId);
    check(r, `No refund request ${refundId}`);
    if (r.status === 'succeeded') return ok(r, `${r.id} was already refunded`);
    check(r.status === 'approved', `${r.id} is ${r.status}; approve it first`);
    const b = await balance(ctx, r.paymentId, r.id);
    const at = now(ctx);
    const failure = b.payment.method === 'cash' ? 'Cash payments must be refunded in person' : r.amount > b.refundable ? 'Exceeds refundable balance' : null;
    const next = refundsOf(ctx).update(r.id, failure ? { status: 'failed', failureReason: failure, executedAt: at, updatedAt: at } : { status: 'succeeded', providerRef: `re_${r.id.slice(4)}${r.paymentId.slice(4)}`, executedAt: at, updatedAt: at });
    return ok(next, failure ? `Refund ${r.id} FAILED: ${failure}` : `Refunded ${money2(r.currency, r.amount)} to the customer (${next.providerRef})`, [{ type: 'refund', id: r.id, op: 'update' }]);
  },
});

export const refundExecutionStatus = defineAction({
  id: 'refunds.executionStatus',
  ref: 'M33.A10',
  title: 'Get refund execution status',
  description: 'Where a refund stands: awaiting approval, approved, refunded (with processor reference) or failed (with reason).',
  kind: 'read',
  input: z.object({ refundId: z.string() }),
  output: z.object({ refundId: z.string(), status: refundSchema.shape.status, executedAt: z.string().nullable(), providerRef: z.string().nullable(), failureReason: z.string().nullable(), nextStep: z.string().nullable() }),
  example: { refundId: 'rfd_0003' },
  handler({ refundId }, ctx) {
    const r = refundsOf(ctx).get(refundId);
    check(r, `No refund request ${refundId}`);
    const nextStep = { requested: 'Approve or reject it', approved: 'Execute it with refunds.execute', rejected: null, succeeded: null, failed: 'Refund the customer another way, or create a new request' }[r.status];
    return ok({ refundId, status: r.status, executedAt: r.executedAt, providerRef: r.providerRef, failureReason: r.failureReason, nextStep }, `${r.id} is ${r.status}${r.providerRef ? ` (${r.providerRef})` : ''}${r.failureReason ? `: ${r.failureReason}` : ''}`);
  },
});
