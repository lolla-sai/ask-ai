import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { ticketsOf, type Ticket } from './entity';

/**
 * tkt_0001 Sarah Patel import bug (high, new, unassigned, 3h old → first response breached)
 * tkt_0002 Sarah Chen billing question (normal, open, Emma, replied) · tkt_0003 unknown requester (low, new, no contact)
 * tkt_0004 Marcus solved last week.
 */
export function seedTickets(ctx: ActionContext) {
  const hoursAgo = (h: number) => new Date(ctx.clock.now().getTime() - h * 36e5).toISOString();
  const rows: Array<[string, string | null, string | null, Ticket['priority'], Ticket['status'], string | null, number, boolean]> = [
    ['CSV import fails', 'con_0002', 'sarah@globex.com', 'high', 'new', null, 3, false],
    ['Question about my invoice', 'con_0001', 'sarah@acme.io', 'normal', 'open', 'usr_0004', 30, true],
    ['How do I reset my password?', null, 'lena@fischer.de', 'low', 'new', null, 5, false],
    ['Calendar sync not working', 'con_0003', 'marcus@initech.com', 'normal', 'solved', 'usr_0004', 24 * 8, true],
  ];
  rows.forEach(([subject, contactId, requesterEmail, priority, status, ownerId, age, replied], i) => {
    const at = hoursAgo(age);
    const thread: Ticket['thread'] = [{ id: ctx.ids.next('tmsg'), type: 'customer', authorId: contactId, body: `${subject} — please help.`, at, emailId: null }];
    if (replied) thread.push({ id: ctx.ids.next('tmsg'), type: 'reply' as const, authorId: ownerId, body: 'Looking into it!', at: hoursAgo(age - 2), emailId: null });
    ticketsOf(ctx).insert({
      id: ctx.ids.next('tkt'), number: `T-${1001 + i}`, subject, contactId, requesterEmail, channel: 'email', priority, status, ownerId, thread,
      firstResponseAt: replied ? hoursAgo(age - 2) : null, solvedAt: status === 'solved' ? daysFromNow(ctx, -6) : null, createdAt: at, updatedAt: at,
    });
  });
}
