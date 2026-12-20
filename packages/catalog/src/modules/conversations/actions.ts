import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { searchAction, transitionAction, updateAction } from '../../shared/actions';
import { dateInput, inRange, limitInput, mustGet, now } from '../../shared/kit';
import { activeUser } from '../../shared/refs';
import { channelSchema, commentSchema, commentsOf, conversationSchema, conversationsOf, directionSchema, type Conversation } from './entity';

const base = { noun: 'conversation', rows: conversationsOf, schema: conversationSchema, label: (c: Conversation) => `with ${c.contactId}`, idKey: 'conversationId' };

const messageSchema = z.object({ id: z.string(), channel: channelSchema, direction: directionSchema, at: z.string(), status: z.string(), text: z.string() });
type Message = z.infer<typeof messageSchema>;
type Loose = { id: string; conversationId: string | null; direction: 'inbound' | 'outbound'; status: string; body: string; subject?: string; sentAt: string | null; createdAt: string };

/** Read-only join: the thread's SMS and email messages, oldest first. Drafts are not part of the thread. */
function messagesOf(ctx: ActionContext, conversationId: string): Message[] {
  const pick = (collection: string, channel: 'sms' | 'email') =>
    ctx.store
      .collection<Loose>(collection)
      .all()
      .filter((m) => m.conversationId === conversationId && !['draft', 'scheduled', 'cancelled'].includes(m.status))
      .map((m) => ({ id: m.id, channel, direction: m.direction, at: m.sentAt ?? m.createdAt, status: m.status, text: m.subject ? `${m.subject} — ${m.body}` : m.body }));
  return [...pick('sms_messages', 'sms'), ...pick('emails', 'email')].sort((a, b) => a.at.localeCompare(b.at));
}

export const getConversation = defineAction({
  id: 'conversations.get',
  ref: 'M11.A01',
  title: 'Get conversation',
  description: 'Fetch a conversation thread with its latest messages (SMS and email) and internal comments. Use conversations.search with contactId to find the thread for a person.',
  kind: 'read',
  input: z.object({ conversationId: z.string(), messageLimit: z.number().int().min(1).max(100).default(20) }),
  output: conversationSchema.extend({ messages: z.array(messageSchema), comments: z.array(commentSchema) }),
  example: { conversationId: 'cnv_0001' },
  handler({ conversationId, messageLimit }, ctx) {
    const conv = mustGet(conversationsOf(ctx), conversationId, 'conversation');
    const messages = messagesOf(ctx, conversationId).slice(-messageLimit);
    const comments = commentsOf(ctx).all().filter((c) => c.conversationId === conversationId);
    return ok({ ...conv, messages, comments }, `Conversation with ${conv.contactId}: ${messages.length} messages, last ${conv.lastDirection ?? 'none'} ${conv.lastMessageAt?.slice(0, 10) ?? ''}`);
  },
});

export const searchConversations = searchAction({
  ...base,
  id: 'conversations.search',
  ref: 'M11.A02',
  title: 'Search conversations',
  description:
    'Find conversation threads by contact(s), status, owner, unread, last channel, who spoke last (lastDirection), and when the ' +
    'customer last wrote (lastInboundAfter/Before). E.g. leads who have not replied since we reached out: contactIds=[…], lastDirection="outbound". ' +
    'Contacts with no thread at all have never been messaged.',
  text: (c) => [c.lastMessagePreview],
  filters: {
    contactId: z.string().optional(),
    contactIds: z.array(z.string()).optional().describe('Any of these contacts'),
    status: z.enum(['open', 'closed']).optional(),
    ownerId: z.string().optional(),
    unread: z.boolean().optional(),
    lastChannel: channelSchema.optional(),
    lastDirection: directionSchema.optional().describe('outbound = waiting on the customer, inbound = waiting on us'),
    lastInboundAfter: dateInput.optional(),
    lastInboundBefore: dateInput.optional(),
    lastMessageBefore: dateInput.optional(),
  },
  match: (c, f) =>
    (!f.contactId || c.contactId === f.contactId) &&
    (!f.contactIds || f.contactIds.includes(c.contactId)) &&
    (!f.status || c.status === f.status) &&
    (!f.ownerId || c.ownerId === f.ownerId) &&
    (f.unread === undefined || c.unread === f.unread) &&
    (!f.lastChannel || c.lastChannel === f.lastChannel) &&
    (!f.lastDirection || c.lastDirection === f.lastDirection) &&
    inRange(c.lastInboundAt, f.lastInboundAfter, undefined) &&
    (!f.lastInboundBefore || !c.lastInboundAt || c.lastInboundAt <= f.lastInboundBefore) &&
    inRange(c.lastMessageAt, undefined, f.lastMessageBefore),
  sort: (a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''),
  example: { contactIds: ['con_0004', 'con_0005', 'con_0006'], lastDirection: 'outbound' },
});

export const assignConversationOwner = updateAction({
  ...base,
  id: 'conversations.assignOwner',
  ref: 'M11.A03',
  title: 'Assign conversation owner',
  description: 'Assign a conversation thread to an active user to handle.',
  fields: { ownerId: z.string() },
  example: { conversationId: 'cnv_0003', ownerId: 'usr_0004' },
  async apply(c, { ownerId }, ctx) {
    if (c.ownerId === ownerId) return null;
    await activeUser(ctx, ownerId);
    return { ownerId };
  },
  summary: (c) => `Conversation ${c.id} assigned to ${c.ownerId}`,
});

const readFlag = (id: string, ref: string, title: string, unread: boolean) =>
  updateAction({
    ...base,
    id,
    ref,
    title,
    description: unread ? 'Mark a conversation as unread so it shows up for follow-up.' : 'Mark a conversation as read.',
    fields: {},
    example: { conversationId: unread ? 'cnv_0001' : 'cnv_0003' },
    apply: (c) => (c.unread === unread ? null : { unread }),
    summary: (c) => `Conversation ${c.id} marked ${unread ? 'unread' : 'read'}`,
  });
export const markConversationRead = readFlag('conversations.markRead', 'M11.A04', 'Mark conversation read', false);
export const markConversationUnread = readFlag('conversations.markUnread', 'M11.A05', 'Mark conversation unread', true);

export const closeConversation = transitionAction({
  ...base,
  id: 'conversations.close',
  ref: 'M11.A06',
  title: 'Close conversation',
  description: 'Close a resolved conversation. A new inbound message reopens it automatically.',
  from: ['open'],
  to: 'closed',
  example: { conversationId: 'cnv_0002' },
  extra: () => ({ unread: false }),
  summary: (c) => `Closed conversation ${c.id}`,
});

export const reopenConversation = transitionAction({
  ...base,
  id: 'conversations.reopen',
  ref: 'M11.A07',
  title: 'Reopen conversation',
  description: 'Reopen a closed conversation.',
  from: ['closed'],
  to: 'open',
  example: { conversationId: 'cnv_0007' },
  summary: (c) => `Reopened conversation ${c.id}`,
});

export const addInternalComment = defineAction({
  id: 'conversations.addComment',
  ref: 'M11.A08',
  title: 'Add internal comment',
  description: 'Add a comment to a conversation that only teammates see (never sent to the customer). To reply to the customer use sms.send or email.send.',
  kind: 'create',
  input: z.object({ conversationId: z.string(), body: z.string().trim().min(1) }),
  output: commentSchema,
  example: { conversationId: 'cnv_0003', body: 'Pricing sheet attached in the deal.' },
  handler({ conversationId, body }, ctx) {
    mustGet(conversationsOf(ctx), conversationId, 'conversation');
    const c = commentsOf(ctx).insert({ id: ctx.ids.next('cmt'), conversationId, authorId: ctx.actor.id, body, createdAt: now(ctx) });
    return ok(c, `Added internal comment to ${conversationId}`, [{ type: 'conversation_comment', id: c.id, op: 'create' }]);
  },
});

export const summarizeConversation = defineAction({
  id: 'conversations.summarize',
  ref: 'M11.A09',
  title: 'Summarize conversation history',
  description: 'Structured summary of a thread: message counts by direction and channel, first/last contact, who is waiting on whom, questions the customer asked, and the latest messages.',
  kind: 'read',
  input: z.object({ conversationId: z.string() }),
  output: z.object({
    conversationId: z.string(),
    contactId: z.string(),
    inbound: z.number().int(),
    outbound: z.number().int(),
    channels: z.array(z.string()),
    firstMessageAt: z.string().nullable(),
    lastMessageAt: z.string().nullable(),
    waitingOn: z.enum(['us', 'customer', 'nobody']),
    customerQuestions: z.array(z.string()),
    recent: z.array(messageSchema),
    comments: z.number().int(),
  }),
  example: { conversationId: 'cnv_0003' },
  handler({ conversationId }, ctx) {
    const conv = mustGet(conversationsOf(ctx), conversationId, 'conversation');
    const msgs = messagesOf(ctx, conversationId);
    const inbound = msgs.filter((m) => m.direction === 'inbound');
    const waitingOn = conv.status === 'closed' || !conv.lastDirection ? 'nobody' : conv.lastDirection === 'inbound' ? 'us' : 'customer';
    const questions = inbound.filter((m) => m.text.includes('?')).map((m) => m.text.slice(0, 160));
    const data = {
      conversationId,
      contactId: conv.contactId,
      inbound: inbound.length,
      outbound: msgs.length - inbound.length,
      channels: [...new Set(msgs.map((m) => m.channel))],
      firstMessageAt: msgs[0]?.at ?? null,
      lastMessageAt: conv.lastMessageAt,
      waitingOn: waitingOn as 'us' | 'customer' | 'nobody',
      customerQuestions: questions,
      recent: msgs.slice(-3),
      comments: commentsOf(ctx).all().filter((c) => c.conversationId === conversationId).length,
    };
    return ok(data, `${msgs.length} messages (${data.inbound} in, ${data.outbound} out); waiting on ${waitingOn}${questions.length ? `; ${questions.length} open questions` : ''}`);
  },
});

export const listUnansweredConversations = defineAction({
  id: 'conversations.listUnanswered',
  ref: 'M11.A10',
  title: 'List unanswered conversations',
  description: 'Open threads where the customer wrote last and nobody has replied yet, longest-waiting first, with hours waiting. Optionally by owner or minimum wait.',
  kind: 'read',
  input: z.object({ ownerId: z.string().optional(), olderThanHours: z.number().min(0).default(0), limit: limitInput }),
  output: z.object({ items: z.array(conversationSchema.extend({ waitingHours: z.number() })), total: z.number().int() }),
  example: { olderThanHours: 1 },
  handler({ ownerId, olderThanHours, limit }, ctx) {
    const nowMs = ctx.clock.now().getTime();
    const items = conversationsOf(ctx)
      .all()
      .filter((c) => c.status === 'open' && c.lastDirection === 'inbound' && (!ownerId || c.ownerId === ownerId))
      .map((c) => ({ ...c, waitingHours: Math.round((nowMs - new Date(c.lastInboundAt!).getTime()) / 36e5) }))
      .filter((c) => c.waitingHours >= olderThanHours)
      .sort((a, b) => b.waitingHours - a.waitingHours);
    return ok({ items: items.slice(0, limit), total: items.length }, `${items.length} unanswered conversations`);
  },
});
