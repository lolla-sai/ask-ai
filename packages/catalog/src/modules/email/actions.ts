import { z } from 'zod';
import { ActionError, defineAction, ok, type ActionContext, type AffectedRecord } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction } from '../../shared/actions';
import { check, dateInput, inRange, mustGet, now } from '../../shared/kit';
import { assertCanSend, composeFor, contentInput } from '../../shared/messaging';
import { activeContact, lookup, perform } from '../../shared/refs';
import { recordMessage } from '../conversations/entity';
import { emailSchema, emailsOf, emailStatusSchema, FROM_ADDRESS, type Email } from './entity';

const base = { noun: 'email', rows: emailsOf, schema: emailSchema, label: (e: Email) => `"${e.subject}"`, idKey: 'emailId' };

const draftInput = {
  contactId: z.string(),
  subject: z.string().trim().min(1).optional().describe('Required unless the template has one'),
  ...contentInput,
  category: z.string().trim().optional().describe('What it is about, e.g. invoice_reminder, follow_up'),
  relatedId: z.string().optional().describe('Record it is about, e.g. inv_0001'),
};
type DraftInput = { contactId: string; subject?: string; body?: string; templateId?: string; data?: Record<string, string | number>; category?: string; relatedId?: string };

async function draftRow(ctx: ActionContext, input: DraftInput, status: Email['status'], scheduledAt: string | null = null) {
  const { contact, subject, body, templateId } = await composeFor(ctx, 'email', input.contactId, input);
  check(subject, 'An email needs a subject');
  const at = now(ctx);
  return emailsOf(ctx).insert({
    id: ctx.ids.next('eml'), contactId: contact.id, conversationId: null, direction: 'outbound', to: contact.email ?? '',
    subject, body, status, templateId, category: input.category ?? null, relatedId: input.relatedId ?? null,
    scheduledAt, sentAt: null, deliveredAt: null, openedAt: null, failureReason: null, createdAt: at, updatedAt: at,
  });
}

/** Simulated mail server: addresses on .invalid / .test domains bounce, everything else is delivered. */
async function deliver(ctx: ActionContext, email: Email): Promise<Email> {
  const contact = await activeContact(ctx, email.contactId);
  assertCanSend(contact, 'email');
  const at = now(ctx);
  const bounced = /\.(invalid|test)$/.test(contact.email!);
  const conversationId = recordMessage(ctx, { contactId: contact.id, channel: 'email', direction: 'outbound', at, preview: email.subject });
  return emailsOf(ctx).update(email.id, {
    to: contact.email!, conversationId, sentAt: at, updatedAt: at,
    status: bounced ? 'bounced' : 'delivered',
    deliveredAt: bounced ? null : at,
    failureReason: bounced ? 'Mailbox does not exist (simulated bounce)' : null,
  });
}

const sendInput = z.object({ emailId: z.string().optional().describe('A draft to send'), ...draftInput, contactId: z.string().optional() });

async function resolveForSend(ctx: ActionContext, input: z.infer<typeof sendInput>, status: Email['status'], scheduledAt: string | null = null) {
  if (input.emailId) {
    const e = mustGet(emailsOf(ctx), input.emailId, 'email');
    check(['draft', 'scheduled'].includes(e.status), `Email ${e.id} is already ${e.status}`);
    return { email: e, created: false };
  }
  check(input.contactId, 'Give emailId or contactId');
  return { email: await draftRow(ctx, { ...input, contactId: input.contactId }, status, scheduledAt), created: true };
}

export const draftEmail = defineAction({
  id: 'email.draft',
  ref: 'M13.A01',
  title: 'Draft email',
  description:
    'Prepare an email to a contact without sending it, written directly or rendered from a template (contact.* values are filled automatically). ' +
    'Set category/relatedId (e.g. invoice_reminder, inv_0001) so history can be searched later. Review with email.preview, then email.send.',
  kind: 'draft',
  input: z.object(draftInput),
  output: emailSchema,
  example: { contactId: 'con_0002', templateId: 'tpl_0001', data: { 'invoice.number': 'INV-0002', 'invoice.balanceDue': '2400.00', 'invoice.currency': 'USD', 'invoice.dueDate': '2026-12-05' }, category: 'invoice_reminder', relatedId: 'inv_0002' },
  async handler(input, ctx) {
    const e = await draftRow(ctx, input, 'draft');
    return ok(e, `Drafted email ${e.id} to ${e.to}: "${e.subject}"`, [{ type: 'email', id: e.id, op: 'create' }]);
  },
});

export const previewEmail = defineAction({
  id: 'email.preview',
  ref: 'M13.A02',
  title: 'Preview email',
  description: 'Show exactly what a draft will look like (to, subject, body) and warn about problems: unfilled {{placeholders}}, unsubscribed or missing address, empty subject.',
  kind: 'read',
  input: z.object({ emailId: z.string() }),
  output: z.object({ emailId: z.string(), to: z.string(), from: z.string(), subject: z.string(), body: z.string(), warnings: z.array(z.string()), canSend: z.boolean() }),
  example: { emailId: 'eml_0008' },
  async handler({ emailId }, ctx) {
    const e = mustGet(emailsOf(ctx), emailId, 'email');
    const contact = await activeContact(ctx, e.contactId);
    const warnings: string[] = [];
    if (/\{\{.*?\}\}/.test(e.subject + e.body)) warnings.push('Contains unfilled {{placeholders}}');
    if (!contact.email) warnings.push(`${contact.name} has no email address`);
    if (!contact.preferences.email) warnings.push(`${contact.name} has unsubscribed from email`);
    if (e.status !== 'draft' && e.status !== 'scheduled') warnings.push(`Already ${e.status}`);
    const canSend = warnings.length === 0;
    return ok({ emailId, to: contact.email ?? '', from: FROM_ADDRESS, subject: e.subject, body: e.body, warnings, canSend }, canSend ? `Ready to send to ${contact.email}` : `Not ready: ${warnings.join('; ')}`);
  },
});

export const sendEmail = defineAction({
  id: 'email.send',
  ref: 'M13.A03',
  title: 'Send email',
  description: 'Send an email now: a draft (emailId) or a new one (contactId + subject/body or template). Refuses unsubscribed contacts. Visible to the customer.',
  kind: 'external',
  risk: { external: true },
  input: sendInput,
  output: emailSchema,
  example: { contactId: 'con_0006', subject: 'Pricing', body: 'Hi Tom, here is our pricing sheet.', category: 'follow_up' },
  async handler(input, ctx) {
    const { email, created } = await resolveForSend(ctx, input, 'draft');
    const sent = await deliver(ctx, email);
    if (sent.status === 'bounced') throw new ActionError('EXTERNAL_FAILURE', `Email to ${sent.to} bounced: ${sent.failureReason}`, { emailId: sent.id });
    return ok(sent, `Sent "${sent.subject}" to ${sent.to}`, [{ type: 'email', id: sent.id, op: created ? 'create' : 'update' }]);
  },
});

export const scheduleEmail = defineAction({
  id: 'email.schedule',
  ref: 'M13.A04',
  title: 'Schedule email',
  description: 'Schedule an email to go out at a future time (a draft by emailId, or a new one). Visible to the customer when it goes out.',
  kind: 'external',
  risk: { external: true },
  input: sendInput.extend({ sendAt: dateInput }),
  output: emailSchema,
  example: { contactId: 'con_0007', templateId: 'tpl_0003', sendAt: '2026-12-22T14:00:00Z' },
  async handler(input, ctx) {
    check(input.sendAt > now(ctx), 'sendAt must be in the future');
    const { email, created } = await resolveForSend(ctx, input, 'scheduled', input.sendAt);
    assertCanSend(await activeContact(ctx, email.contactId), 'email');
    const scheduled = emailsOf(ctx).update(email.id, { status: 'scheduled', scheduledAt: input.sendAt, updatedAt: now(ctx) });
    return ok(scheduled, `Scheduled "${scheduled.subject}" to ${scheduled.to} for ${input.sendAt}`, [{ type: 'email', id: email.id, op: created ? 'create' : 'update' }]);
  },
});

export const cancelScheduledEmail = transitionAction({
  ...base,
  id: 'email.cancelScheduled',
  ref: 'M13.A05',
  title: 'Cancel scheduled email',
  description: 'Cancel a scheduled or drafted email before it goes out.',
  risk: { destructive: true },
  from: ['scheduled', 'draft'],
  to: 'cancelled',
  example: { emailId: 'eml_0008' },
  summary: (e) => `Cancelled email "${e.subject}"`,
});

export const getEmail = getAction({ ...base, id: 'email.get', ref: 'M13.A06', title: 'Get email details', description: 'Fetch one email by id: subject, body, direction, status, category and timestamps.', example: 'eml_0001' });

export const searchEmails = searchAction({
  ...base,
  id: 'email.search',
  ref: 'M13.A07',
  title: 'Search email messages',
  description:
    'Find emails by subject/body text and filters: contact(s), direction, status, category (e.g. invoice_reminder), related record, template, sent window. ' +
    'E.g. reminders sent this week: category="invoice_reminder", sentAfter=<Monday>.',
  text: (e) => [e.subject, e.body, e.to],
  filters: {
    contactId: z.string().optional(),
    contactIds: z.array(z.string()).optional(),
    direction: z.enum(['outbound', 'inbound']).optional(),
    status: emailStatusSchema.optional(),
    category: z.string().optional(),
    relatedId: z.string().optional(),
    templateId: z.string().optional(),
    sentAfter: dateInput.optional(),
    sentBefore: dateInput.optional(),
  },
  match: (e, f) =>
    (!f.contactId || e.contactId === f.contactId) &&
    (!f.contactIds || f.contactIds.includes(e.contactId)) &&
    (!f.direction || e.direction === f.direction) &&
    (!f.status || e.status === f.status) &&
    (!f.category || e.category === f.category) &&
    (!f.relatedId || e.relatedId === f.relatedId) &&
    (!f.templateId || e.templateId === f.templateId) &&
    inRange(e.sentAt, f.sentAfter, f.sentBefore),
  sort: (a, b) => (b.sentAt ?? b.createdAt).localeCompare(a.sentAt ?? a.createdAt),
  example: { category: 'invoice_reminder', sentAfter: '2026-12-14' },
});

export const emailDeliveryStatus = defineAction({
  id: 'email.deliveryStatus',
  ref: 'M13.A08',
  title: 'Get email delivery status',
  description: 'Whether an email was delivered, opened, bounced (with reason) or is still scheduled.',
  kind: 'read',
  input: z.object({ emailId: z.string() }),
  output: z.object({ emailId: z.string(), status: emailStatusSchema, to: z.string(), sentAt: z.string().nullable(), deliveredAt: z.string().nullable(), openedAt: z.string().nullable(), failureReason: z.string().nullable() }),
  example: { emailId: 'eml_0001' },
  handler({ emailId }, ctx) {
    const e = mustGet(emailsOf(ctx), emailId, 'email');
    return ok({ emailId, status: e.status, to: e.to, sentAt: e.sentAt, deliveredAt: e.deliveredAt, openedAt: e.openedAt, failureReason: e.failureReason }, `Email ${emailId} is ${e.status}`);
  },
});

export const receiveInboundEmail = defineAction({
  id: 'email.receiveInbound',
  ref: 'M13.A09',
  title: 'Receive simulated inbound email',
  description: "Simulate a customer emailing in (for testing). Matched to a contact by address; lands in their conversation as unread.",
  kind: 'create',
  input: z.object({ from: z.email().toLowerCase(), subject: z.string().trim().min(1), body: z.string().trim().min(1) }),
  output: emailSchema,
  example: { from: 'james.miller@example.com', subject: 'Re: Starter plan', body: 'Can we talk on Tuesday?' },
  async handler({ from, subject, body }, ctx) {
    const found = (await lookup(ctx, 'contacts.search', { query: from })).items as Array<{ id: string; email: string | null }>;
    const contactId = found.find((c) => c.email === from)?.id;
    if (!contactId) throw new ActionError('NOT_FOUND', `No contact has the address ${from}`);
    const at = now(ctx);
    const conversationId = recordMessage(ctx, { contactId, channel: 'email', direction: 'inbound', at, preview: subject });
    const e = emailsOf(ctx).insert({
      id: ctx.ids.next('eml'), contactId, conversationId, direction: 'inbound', to: FROM_ADDRESS, subject, body, status: 'received',
      templateId: null, category: null, relatedId: null, scheduledAt: null, sentAt: at, deliveredAt: at, openedAt: null, failureReason: null, createdAt: at, updatedAt: at,
    });
    return ok(e, `Inbound email from ${from}: "${subject}"`, [{ type: 'email', id: e.id, op: 'create' }, { type: 'conversation', id: conversationId, op: 'update' }]);
  },
});

export const recordEmailUnsubscribe = defineAction({
  id: 'email.recordUnsubscribe',
  ref: 'M13.A10',
  title: 'Record email unsubscribe',
  description: 'Record that a contact unsubscribed from email (by contactId or address). Future sends are refused and their scheduled emails are cancelled. Not for SMS (sms.recordOptOut).',
  kind: 'update',
  input: z.object({ contactId: z.string().optional(), email: z.email().toLowerCase().optional() }),
  output: z.object({ contactId: z.string(), email: z.boolean(), cancelledScheduled: z.number().int() }),
  example: { email: 'maria.garcia@example.com' },
  async handler(input, ctx) {
    let contactId = input.contactId;
    if (!contactId) {
      check(input.email, 'Give contactId or email');
      const found = (await lookup(ctx, 'contacts.search', { query: input.email })).items as Array<{ id: string; email: string | null }>;
      contactId = found.find((c) => c.email === input.email)?.id;
      if (!contactId) throw new ActionError('NOT_FOUND', `No contact has the address ${input.email}`);
    }
    await perform(ctx, 'contacts.setPreferences', { contactId, email: false });
    const pending = emailsOf(ctx).all().filter((e) => e.contactId === contactId && e.status === 'scheduled');
    for (const e of pending) emailsOf(ctx).update(e.id, { status: 'cancelled', updatedAt: now(ctx) });
    const affected: AffectedRecord[] = [{ type: 'contact', id: contactId, op: 'update' }, ...pending.map((e) => ({ type: 'email', id: e.id, op: 'update' as const }))];
    return ok({ contactId, email: false, cancelledScheduled: pending.length }, `${contactId} unsubscribed from email`, affected);
  },
});
