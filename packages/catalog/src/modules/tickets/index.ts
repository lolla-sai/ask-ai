import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedTickets } from './seed';

/** M47 Support Tickets. */
export default defineModule({
  id: 'tickets',
  ref: 'M47',
  name: 'Support Tickets',
  description: 'Track customer issues and resolution work.',
  synonyms: ['ticket', 'support', 'issue', 'case', 'help desk', 'complaint', 'sla', 'escalation', 'bug report'],
  actions: [
    a.createTicket, a.getTicket, a.searchTickets, a.assignTicketOwner, a.setTicketPriority,
    a.updateTicketStatus, a.addInternalNote, a.replyToRequester, a.linkTicketContact, a.ticketSlaStatus,
  ],
  seed: seedTickets,
});
