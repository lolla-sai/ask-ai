import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';
import { isoDate, table, timestamps } from '../../shared/kit';

export const channelSchema = z.enum(['sms', 'email']);
export const directionSchema = z.enum(['inbound', 'outbound']);

/**
 * One thread per contact across channels. The messages themselves stay in the SMS
 * and Email modules (rows with conversationId); the thread keeps the derived
 * "who spoke last, when" fields that inbox queries filter on.
 */
export const conversationSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  status: z.enum(['open', 'closed']),
  ownerId: z.string().nullable(),
  unread: z.boolean(),
  lastChannel: channelSchema.nullable(),
  lastDirection: directionSchema.nullable(),
  lastMessageAt: isoDate.nullable(),
  lastInboundAt: isoDate.nullable(),
  lastOutboundAt: isoDate.nullable(),
  lastMessagePreview: z.string().nullable(),
  ...timestamps,
});
export type Conversation = z.infer<typeof conversationSchema>;

/** Internal comments are unbounded and never shown to the customer: their own collection. */
export const commentSchema = z.object({ id: z.string(), conversationId: z.string(), authorId: z.string(), body: z.string(), createdAt: isoDate });
export type Comment = z.infer<typeof commentSchema>;

export const conversationsOf = table<Conversation>('conversations');
export const commentsOf = table<Comment>('conversation_comments');

/**
 * The service SMS and Email use to put a message on the contact's thread
 * (creating the thread on first contact). Inbound messages reopen a closed
 * thread and mark it unread. Returns the conversation id.
 */
export function recordMessage(
  ctx: Pick<ActionContext, 'store' | 'ids' | 'clock'>,
  m: { contactId: string; channel: 'sms' | 'email'; direction: 'inbound' | 'outbound'; at: string; preview: string },
): string {
  const rows = conversationsOf(ctx);
  const existing = rows.all().find((c) => c.contactId === m.contactId);
  const created = ctx.clock.now().toISOString();
  const conv =
    existing ??
    rows.insert({
      id: ctx.ids.next('cnv'), contactId: m.contactId, status: 'open', ownerId: null, unread: false,
      lastChannel: null, lastDirection: null, lastMessageAt: null, lastInboundAt: null, lastOutboundAt: null, lastMessagePreview: null,
      createdAt: m.at < created ? m.at : created, updatedAt: created,
    });
  const latest = !conv.lastMessageAt || m.at >= conv.lastMessageAt;
  const inbound = m.direction === 'inbound';
  rows.update(conv.id, {
    ...(latest ? { lastChannel: m.channel, lastDirection: m.direction, lastMessageAt: m.at, lastMessagePreview: m.preview.slice(0, 120) } : {}),
    ...(inbound
      ? { lastInboundAt: !conv.lastInboundAt || m.at > conv.lastInboundAt ? m.at : conv.lastInboundAt, unread: latest ? true : conv.unread, status: 'open' }
      : { lastOutboundAt: !conv.lastOutboundAt || m.at > conv.lastOutboundAt ? m.at : conv.lastOutboundAt }),
    updatedAt: created,
  });
  return conv.id;
}
