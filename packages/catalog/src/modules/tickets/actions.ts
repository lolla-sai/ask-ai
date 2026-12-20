import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, updateAction } from '../../shared/actions';
import { check, dateInput, inRange, mustGet, now } from '../../shared/kit';
import { activeContact, activeUser, perform } from '../../shared/refs';
import { OPEN_STATUSES, prioritySchema, SLA_HOURS, ticketSchema, ticketsOf, ticketStatusSchema, type Ticket } from './entity';

const base = { noun: 'ticket', rows: ticketsOf, schema: ticketSchema, label: (t: Ticket) => `${t.number} "${t.subject}"`, idKey: 'ticketId' };
const isOpen = (t: Ticket) => (OPEN_STATUSES as readonly string[]).includes(t.status);

function sla(ctx: ActionContext, t: Ticket) {
  const target = SLA_HOURS[t.priority];
  const created = Date.parse(t.createdAt);
  const nowMs = ctx.clock.now().getTime();
  const firstDue = created + target.firstResponse * 36e5;
  const resolveDue = created + target.resolution * 36e5;
  const firstAt = t.firstResponseAt ? Date.parse(t.firstResponseAt) : null;
  const doneAt = t.solvedAt ? Date.parse(t.solvedAt) : null;
  type State = 'met' | 'breached' | 'at_risk' | 'on_track';
  const state = (due: number, at: number | null): State => (at !== null ? (at <= due ? 'met' : 'breached') : nowMs > due ? 'breached' : due - nowMs < 36e5 ? 'at_risk' : 'on_track');
  return {
    firstResponse: { dueAt: new Date(firstDue).toISOString(), status: state(firstDue, firstAt), respondedAt: t.firstResponseAt },
    resolution: { dueAt: new Date(resolveDue).toISOString(), status: state(resolveDue, doneAt), solvedAt: t.solvedAt },
  };
}
const slaPartSchema = z.object({ dueAt: z.string(), status: z.enum(['met', 'breached', 'at_risk', 'on_track']) });
const slaSchema = z.object({ firstResponse: slaPartSchema.extend({ respondedAt: z.string().nullable() }), resolution: slaPartSchema.extend({ solvedAt: z.string().nullable() }) });

export const createTicket = defineAction({
  id: 'tickets.create',
  ref: 'M47.A01',
  title: 'Create support ticket',
  description: "Log a customer issue with the customer's first message. Link a contact now (contactId) or later (tickets.linkContact).",
  kind: 'create',
  input: z.object({
    subject: z.string().trim().min(1),
    message: z.string().trim().min(1),
    contactId: z.string().optional(),
    requesterEmail: z.email().optional(),
    channel: z.enum(['email', 'chat', 'phone', 'web']).default('email'),
    priority: prioritySchema.default('normal'),
    ownerId: z.string().optional(),
  }),
  output: ticketSchema,
  example: { subject: 'Cannot import contacts', message: 'The CSV import fails at row 20.', contactId: 'con_0002', priority: 'high' },
  async handler(input, ctx) {
    const contact = input.contactId ? await activeContact(ctx, input.contactId) : null;
    if (input.ownerId) await activeUser(ctx, input.ownerId);
    const at = now(ctx);
    const t = ticketsOf(ctx).insert({
      id: ctx.ids.next('tkt'), number: `T-${String(ticketsOf(ctx).all().length + 1001)}`, subject: input.subject, contactId: contact?.id ?? null,
      requesterEmail: input.requesterEmail ?? contact?.email ?? null, channel: input.channel, priority: input.priority, status: input.ownerId ? 'open' : 'new', ownerId: input.ownerId ?? null,
      thread: [{ id: ctx.ids.next('tmsg'), type: 'customer', authorId: contact?.id ?? null, body: input.message, at, emailId: null }], firstResponseAt: null, solvedAt: null, createdAt: at, updatedAt: at,
    });
    return ok(t, `Created ${t.number} "${t.subject}" (${t.priority})${contact ? ` for ${contact.name}` : ''}`, [{ type: 'ticket', id: t.id, op: 'create' }]);
  },
});

export const getTicket = getAction({ ...base, id: 'tickets.get', ref: 'M47.A02', title: 'Get ticket details', description: 'Fetch a ticket with its full thread (customer messages, replies, internal notes), owner, priority and status.', example: 'tkt_0001' });

export const searchTickets = searchAction({
  ...base,
  id: 'tickets.search',
  ref: 'M47.A03',
  title: 'Search tickets',
  description: 'Find tickets by text, status (openOnly for anything unresolved), priority, owner, contact, unassigned, SLA breach, or date.',
  text: (t) => [t.number, t.subject, ...t.thread.map((m) => m.body)],
  filters: {
    status: ticketStatusSchema.optional(),
    openOnly: z.boolean().optional(),
    priority: prioritySchema.optional(),
    ownerId: z.string().optional(),
    unassigned: z.boolean().optional(),
    contactId: z.string().optional(),
    slaBreached: z.boolean().optional(),
    createdAfter: dateInput.optional(),
    createdBefore: dateInput.optional(),
  },
  match: (t, f, ctx) => {
    const s = sla(ctx, t);
    return (
      (!f.status || t.status === f.status) && (!f.openOnly || isOpen(t)) && (!f.priority || t.priority === f.priority) && (!f.ownerId || t.ownerId === f.ownerId) &&
      (!f.unassigned || !t.ownerId) && (!f.contactId || t.contactId === f.contactId) && inRange(t.createdAt, f.createdAfter, f.createdBefore) &&
      (!f.slaBreached || (isOpen(t) && (s.firstResponse.status === 'breached' || s.resolution.status === 'breached')))
    );
  },
  sort: (a, b) => ['urgent', 'high', 'normal', 'low'].indexOf(a.priority) - ['urgent', 'high', 'normal', 'low'].indexOf(b.priority) || a.createdAt.localeCompare(b.createdAt),
  example: { openOnly: true, unassigned: true },
});

export const assignTicketOwner = updateAction({
  ...base,
  id: 'tickets.assignOwner',
  ref: 'M47.A04',
  title: 'Assign ticket owner',
  description: 'Give a ticket to an active user (for balanced assignment, ask teams.getWorkload first). A new ticket becomes open.',
  fields: { ownerId: z.string() },
  example: { ticketId: 'tkt_0001', ownerId: 'usr_0004' },
  async apply(t, { ownerId }, ctx) {
    if (t.ownerId === ownerId) return null;
    check(isOpen(t), `${t.number} is ${t.status}; reopen it first`);
    await activeUser(ctx, ownerId);
    return { ownerId, status: t.status === 'new' ? 'open' : t.status };
  },
  summary: (t) => `${t.number} assigned to ${t.ownerId}`,
});

export const setTicketPriority = updateAction({
  ...base,
  id: 'tickets.setPriority',
  ref: 'M47.A05',
  title: 'Set ticket priority',
  description: 'Change a ticket\'s priority (low, normal, high, urgent); SLA targets follow it.',
  fields: { priority: prioritySchema },
  example: { ticketId: 'tkt_0002', priority: 'urgent' },
  apply: (t, { priority }) => (t.priority === priority ? null : { priority }),
  summary: (t) => `${t.number} is ${t.priority}`,
});

export const updateTicketStatus = updateAction({
  ...base,
  id: 'tickets.updateStatus',
  ref: 'M47.A06',
  title: 'Update ticket status',
  description: 'Move a ticket: open, pending (waiting on customer), on_hold, solved, closed (final). Solving records the resolution time; a solved ticket can be reopened.',
  kind: 'transition',
  fields: { status: ticketStatusSchema.exclude(['new']) },
  example: { ticketId: 'tkt_0002', status: 'solved' },
  apply(t, { status }, ctx) {
    if (t.status === status) return null;
    check(t.status !== 'closed', `${t.number} is closed; create a follow-up ticket instead`);
    check(status !== 'closed' || t.status === 'solved', `Solve ${t.number} before closing it`);
    return { status, solvedAt: status === 'solved' ? now(ctx) : status === 'closed' ? t.solvedAt : null };
  },
  summary: (t) => `${t.number} is ${t.status}`,
});

export const addInternalNote = defineAction({
  id: 'tickets.addInternalNote',
  ref: 'M47.A07',
  title: 'Add internal ticket note',
  description: 'Add a private note to a ticket for the team. The customer does not see it.',
  kind: 'update',
  input: z.object({ ticketId: z.string(), body: z.string().trim().min(1) }),
  output: ticketSchema,
  example: { ticketId: 'tkt_0001', body: 'Reproduced on staging; escalating to engineering.' },
  handler({ ticketId, body }, ctx) {
    const t = mustGet(ticketsOf(ctx), ticketId, 'ticket');
    const next = ticketsOf(ctx).update(t.id, { thread: [...t.thread, { id: ctx.ids.next('tmsg'), type: 'internal_note', authorId: ctx.actor.id, body, at: now(ctx), emailId: null }], updatedAt: now(ctx) });
    return ok(next, `Added an internal note to ${t.number}`, [{ type: 'ticket', id: t.id, op: 'update' }]);
  },
});

export const replyToRequester = defineAction({
  id: 'tickets.reply',
  ref: 'M47.A08',
  title: 'Reply to ticket requester',
  description: 'Email a reply to the customer on the ticket (via the Email module) and add it to the thread. Sets first response time and, by default, status pending.',
  kind: 'external',
  risk: { external: true },
  input: z.object({ ticketId: z.string(), body: z.string().trim().min(1), status: z.enum(['open', 'pending', 'solved']).default('pending') }),
  output: ticketSchema,
  example: { ticketId: 'tkt_0001', body: 'Thanks for the details — we found the issue and a fix is rolling out today.' },
  async handler({ ticketId, body, status }, ctx) {
    const t = mustGet(ticketsOf(ctx), ticketId, 'ticket');
    check(t.status !== 'closed', `${t.number} is closed`);
    check(t.contactId, `${t.number} has no contact to reply to; link one with tickets.linkContact`);
    const email = await perform(ctx, 'email.send', { contactId: t.contactId, subject: `Re: [${t.number}] ${t.subject}`, body, category: 'support', relatedId: t.id });
    const at = now(ctx);
    const next = ticketsOf(ctx).update(t.id, {
      thread: [...t.thread, { id: ctx.ids.next('tmsg'), type: 'reply', authorId: ctx.actor.id, body, at, emailId: String(email.id) }],
      firstResponseAt: t.firstResponseAt ?? at, status, solvedAt: status === 'solved' ? at : null, ownerId: t.ownerId ?? ctx.actor.id, updatedAt: at,
    });
    return ok(next, `Replied on ${t.number} to ${String(email.to)}; status ${status}`, [{ type: 'ticket', id: t.id, op: 'update' }, { type: 'email', id: String(email.id), op: 'create' }]);
  },
});

export const linkTicketContact = updateAction({
  ...base,
  id: 'tickets.linkContact',
  ref: 'M47.A09',
  title: 'Link ticket to contact',
  description: 'Attach the ticket to a CRM contact (e.g. one created from the requester email).',
  kind: 'link',
  fields: { contactId: z.string() },
  example: { ticketId: 'tkt_0003', contactId: 'con_0007' },
  async apply(t, { contactId }, ctx) {
    if (t.contactId === contactId) return null;
    const c = await activeContact(ctx, contactId);
    return { contactId: c.id, requesterEmail: t.requesterEmail ?? c.email };
  },
  summary: (t) => `${t.number} is linked to ${t.contactId}`,
});

export const ticketSlaStatus = defineAction({
  id: 'tickets.slaStatus',
  ref: 'M47.A10',
  title: 'Get ticket SLA status',
  description: 'First-response and resolution deadlines for a ticket by priority, and whether each is met, on track, at risk (<1h left) or breached.',
  kind: 'read',
  input: z.object({ ticketId: z.string() }),
  output: slaSchema.extend({ ticketId: z.string(), priority: prioritySchema }),
  example: { ticketId: 'tkt_0002' },
  handler({ ticketId }, ctx) {
    const t = mustGet(ticketsOf(ctx), ticketId, 'ticket');
    const s = sla(ctx, t);
    return ok({ ticketId, priority: t.priority, ...s }, `${t.number} (${t.priority}): first response ${s.firstResponse.status} (due ${s.firstResponse.dueAt}), resolution ${s.resolution.status} (due ${s.resolution.dueAt})`);
  },
});
