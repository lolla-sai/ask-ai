import { z } from 'zod';
import { ActionError, defineAction, ok, type ActionContext, type AffectedRecord } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction } from '../../shared/actions';
import { check, dateInput, inRange, mustGet, now } from '../../shared/kit';
import { assertCanSend, composeFor, contentInput, segmentation } from '../../shared/messaging';
import { activeContact, lookup, perform } from '../../shared/refs';
import { recordMessage } from '../conversations/entity';
import { FROM_NUMBER, smsOf, smsSchema, smsStatusSchema, type Sms } from './entity';

const base = { noun: 'SMS', nounPlural: 'SMS messages', rows: smsOf, schema: smsSchema, label: (m: Sms) => m.id, idKey: 'smsId' };

async function draftRow(ctx: ActionContext, input: { contactId: string; body?: string; templateId?: string; data?: Record<string, string | number> }, status: Sms['status'], scheduledAt: string | null = null) {
  const { contact, body, templateId } = await composeFor(ctx, 'sms', input.contactId, input);
  const at = now(ctx);
  return smsOf(ctx).insert({
    id: ctx.ids.next('sms'), contactId: contact.id, conversationId: null, direction: 'outbound', to: contact.phone ?? '',
    body, status, segments: segmentation(body).segments, templateId, scheduledAt, sentAt: null, deliveredAt: null, failureReason: null,
    createdAt: at, updatedAt: at,
  });
}

/** Simulated carrier: numbers ending in 0000 are rejected, everything else is delivered. */
async function deliver(ctx: ActionContext, sms: Sms): Promise<Sms> {
  const contact = await activeContact(ctx, sms.contactId);
  assertCanSend(contact, 'sms');
  const at = now(ctx);
  const failed = contact.phone!.replace(/\D/g, '').endsWith('0000');
  const conversationId = recordMessage(ctx, { contactId: contact.id, channel: 'sms', direction: 'outbound', at, preview: sms.body });
  return smsOf(ctx).update(sms.id, {
    to: contact.phone!, conversationId, sentAt: at, updatedAt: at,
    status: failed ? 'failed' : 'delivered',
    deliveredAt: failed ? null : at,
    failureReason: failed ? 'Carrier rejected the number (simulated)' : null,
  });
}

const sendInput = z.object({ smsId: z.string().optional().describe('A draft to send'), contactId: z.string().optional(), ...contentInput });

export const draftSms = defineAction({
  id: 'sms.draft',
  ref: 'M12.A01',
  title: 'Draft SMS',
  description: 'Prepare a text message to a contact without sending it, from a body or a template. Review it, then sms.send with the smsId.',
  kind: 'draft',
  input: z.object({ contactId: z.string(), ...contentInput }),
  output: smsSchema,
  example: { contactId: 'con_0004', templateId: 'tpl_0002', data: { interest: 'the Starter plan' } },
  async handler(input, ctx) {
    const sms = await draftRow(ctx, input, 'draft');
    return ok(sms, `Drafted SMS ${sms.id} to ${sms.to}: "${sms.body}"`, [{ type: 'sms', id: sms.id, op: 'create' }]);
  },
});

export const previewSmsSegmentation = defineAction({
  id: 'sms.previewSegmentation',
  ref: 'M12.A02',
  title: 'Preview SMS segmentation',
  description: 'How many billable SMS segments a text will use (GSM-7: 160 chars, 153 per part; emoji or accents switch to UCS-2: 70/67).',
  kind: 'read',
  input: z.object({ body: z.string().min(1).optional(), smsId: z.string().optional() }),
  output: z.object({ encoding: z.enum(['GSM-7', 'UCS-2']), characters: z.number().int(), segments: z.number().int(), perSegment: z.number().int() }),
  example: { body: 'Hi James, just checking in about the Starter plan. Any questions? – Priya' },
  handler({ body, smsId }, ctx) {
    const text = body ?? (smsId ? mustGet(smsOf(ctx), smsId, 'SMS').body : undefined);
    check(text, 'Give a body or an smsId');
    const s = segmentation(text);
    return ok(s, `${s.characters} characters, ${s.encoding}, ${s.segments} segment(s)`);
  },
});

export const sendSms = defineAction({
  id: 'sms.send',
  ref: 'M12.A03',
  title: 'Send SMS',
  description: 'Send a text message now: a draft (smsId) or a new message (contactId + body/template). Refuses contacts without a phone or who opted out. Visible to the customer.',
  kind: 'external',
  risk: { external: true },
  input: sendInput,
  output: smsSchema,
  example: { contactId: 'con_0006', body: 'Hi Tom, here is our pricing: example.com/pricing' },
  async handler(input, ctx) {
    let sms: Sms;
    if (input.smsId) {
      sms = mustGet(smsOf(ctx), input.smsId, 'SMS');
      check(['draft', 'scheduled'].includes(sms.status), `SMS ${sms.id} is already ${sms.status}`);
    } else {
      check(input.contactId, 'Give smsId or contactId');
      sms = await draftRow(ctx, { ...input, contactId: input.contactId }, 'draft');
    }
    const sent = await deliver(ctx, sms);
    if (sent.status === 'failed') throw new ActionError('EXTERNAL_FAILURE', `SMS to ${sent.to} failed: ${sent.failureReason}`, { smsId: sent.id });
    return ok(sent, `Sent SMS to ${sent.to} (${sent.status})`, [{ type: 'sms', id: sent.id, op: input.smsId ? 'update' : 'create' }]);
  },
});

export const scheduleSms = defineAction({
  id: 'sms.schedule',
  ref: 'M12.A04',
  title: 'Schedule SMS',
  description: 'Schedule a text to go out at a future time (a draft by smsId, or a new message). It is sent automatically then and is visible to the customer.',
  kind: 'external',
  risk: { external: true },
  input: sendInput.extend({ sendAt: dateInput.describe('Future date/time, ISO') }),
  output: smsSchema,
  example: { contactId: 'con_0007', templateId: 'tpl_0002', sendAt: '2026-12-22T15:00:00Z' },
  async handler(input, ctx) {
    check(input.sendAt > now(ctx), 'sendAt must be in the future');
    let sms: Sms;
    if (input.smsId) {
      const draft = mustGet(smsOf(ctx), input.smsId, 'SMS');
      check(draft.status === 'draft' || draft.status === 'scheduled', `SMS ${draft.id} is already ${draft.status}`);
      sms = smsOf(ctx).update(draft.id, { status: 'scheduled', scheduledAt: input.sendAt, updatedAt: now(ctx) });
    } else {
      check(input.contactId, 'Give smsId or contactId');
      sms = await draftRow(ctx, { ...input, contactId: input.contactId }, 'scheduled', input.sendAt);
    }
    assertCanSend(await activeContact(ctx, sms.contactId), 'sms');
    return ok(sms, `Scheduled SMS ${sms.id} to ${sms.to} for ${sms.scheduledAt}`, [{ type: 'sms', id: sms.id, op: input.smsId ? 'update' : 'create' }]);
  },
});

export const cancelScheduledSms = transitionAction({
  ...base,
  id: 'sms.cancelScheduled',
  ref: 'M12.A05',
  title: 'Cancel scheduled SMS',
  description: 'Cancel a scheduled (not yet sent) text message.',
  risk: { destructive: true },
  from: ['scheduled', 'draft'],
  to: 'cancelled',
  example: { smsId: 'sms_0006' },
  summary: (m) => `Cancelled SMS ${m.id}`,
});

export const getSms = getAction({ ...base, id: 'sms.get', ref: 'M12.A06', title: 'Get SMS details', description: 'Fetch one text message by id: body, direction, status and timestamps.', example: 'sms_0001' });

export const searchSms = searchAction({
  ...base,
  id: 'sms.search',
  ref: 'M12.A07',
  title: 'Search SMS messages',
  description: 'Find text messages by body text, contact, direction, status or sent window.',
  text: (m) => [m.body, m.to],
  filters: {
    contactId: z.string().optional(),
    direction: z.enum(['outbound', 'inbound']).optional(),
    status: smsStatusSchema.optional(),
    sentAfter: dateInput.optional(),
    sentBefore: dateInput.optional(),
  },
  match: (m, f) =>
    (!f.contactId || m.contactId === f.contactId) &&
    (!f.direction || m.direction === f.direction) &&
    (!f.status || m.status === f.status) &&
    inRange(m.sentAt, f.sentAfter, f.sentBefore),
  sort: (a, b) => (b.sentAt ?? b.createdAt).localeCompare(a.sentAt ?? a.createdAt),
  example: { contactId: 'con_0004' },
});

export const smsDeliveryStatus = defineAction({
  id: 'sms.deliveryStatus',
  ref: 'M12.A08',
  title: 'Get SMS delivery status',
  description: 'Whether a text was delivered, failed (with the reason) or is still scheduled.',
  kind: 'read',
  input: z.object({ smsId: z.string() }),
  output: z.object({ smsId: z.string(), status: smsStatusSchema, to: z.string(), sentAt: z.string().nullable(), deliveredAt: z.string().nullable(), failureReason: z.string().nullable() }),
  example: { smsId: 'sms_0001' },
  handler({ smsId }, ctx) {
    const m = mustGet(smsOf(ctx), smsId, 'SMS');
    return ok({ smsId, status: m.status, to: m.to, sentAt: m.sentAt, deliveredAt: m.deliveredAt, failureReason: m.failureReason }, `SMS ${smsId} is ${m.status}${m.failureReason ? `: ${m.failureReason}` : ''}`);
  },
});

const STOP_WORDS = ['stop', 'unsubscribe', 'cancel', 'end', 'quit', 'stopall'];

export const receiveInboundSms = defineAction({
  id: 'sms.receiveInbound',
  ref: 'M12.A09',
  title: 'Receive simulated inbound SMS',
  description: 'Simulate a customer texting in (for testing flows). Matched to a contact by phone or contactId; lands in their conversation as unread. A STOP message opts them out of SMS.',
  kind: 'create',
  input: z.object({ from: z.string().optional().describe('Sender phone number'), contactId: z.string().optional(), body: z.string().trim().min(1) }),
  output: smsSchema.extend({ optedOut: z.boolean() }),
  example: { from: '+1 646 555 0110', body: 'Sounds good, can we talk tomorrow?' },
  async handler({ from, contactId, body }, ctx) {
    let id = contactId;
    if (!id) {
      check(from, 'Give from (phone) or contactId');
      const digits = from.replace(/\D/g, '');
      id = ctx.store.collection<{ id: string; phone: string | null; archivedAt: string | null }>('contacts').all().find((c) => !c.archivedAt && c.phone?.replace(/\D/g, '') === digits)?.id;
      if (!id) throw new ActionError('NOT_FOUND', `No contact has the number ${from}`);
    }
    const contact = await activeContact(ctx, id);
    const at = now(ctx);
    const conversationId = recordMessage(ctx, { contactId: contact.id, channel: 'sms', direction: 'inbound', at, preview: body });
    const sms = smsOf(ctx).insert({
      id: ctx.ids.next('sms'), contactId: contact.id, conversationId, direction: 'inbound', to: FROM_NUMBER, body, status: 'received',
      segments: segmentation(body).segments, templateId: null, scheduledAt: null, sentAt: at, deliveredAt: at, failureReason: null, createdAt: at, updatedAt: at,
    });
    const affected: AffectedRecord[] = [{ type: 'sms', id: sms.id, op: 'create' }, { type: 'conversation', id: conversationId, op: 'update' }];
    const optedOut = STOP_WORDS.includes(body.toLowerCase());
    if (optedOut) {
      await perform(ctx, 'contacts.setPreferences', { contactId: contact.id, sms: false });
      affected.push({ type: 'contact', id: contact.id, op: 'update' });
    }
    return ok({ ...sms, optedOut }, `Inbound SMS from ${contact.name}: "${body}"${optedOut ? ' (opted out of SMS)' : ''}`, affected);
  },
});

export const recordSmsOptOut = defineAction({
  id: 'sms.recordOptOut',
  ref: 'M12.A10',
  title: 'Record SMS opt-out',
  description: 'Record that a contact no longer wants text messages. Future SMS sends to them are refused. Not for email (email.recordUnsubscribe).',
  kind: 'update',
  input: z.object({ contactId: z.string(), reason: z.string().trim().optional() }),
  output: z.object({ contactId: z.string(), sms: z.boolean(), cancelledScheduled: z.number().int() }),
  example: { contactId: 'con_0009', reason: 'Asked by phone' },
  async handler({ contactId }, ctx) {
    await lookup(ctx, 'contacts.get', { contactId });
    await perform(ctx, 'contacts.setPreferences', { contactId, sms: false });
    const pending = smsOf(ctx).all().filter((m) => m.contactId === contactId && m.status === 'scheduled');
    for (const m of pending) smsOf(ctx).update(m.id, { status: 'cancelled', updatedAt: now(ctx) });
    return ok({ contactId, sms: false, cancelledScheduled: pending.length }, `${contactId} opted out of SMS${pending.length ? `; cancelled ${pending.length} scheduled texts` : ''}`, [
      { type: 'contact', id: contactId, op: 'update' },
      ...pending.map((m) => ({ type: 'sms', id: m.id, op: 'update' as const })),
    ]);
  },
});
