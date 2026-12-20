import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedEmails } from './seed';

/** M13 Email. */
export default defineModule({
  id: 'email',
  ref: 'M13',
  name: 'Email',
  description: 'Prepare, send, and track email messages.',
  synonyms: ['email', 'e-mail', 'mail', 'reminder email', 'inbox', 'unsubscribe', 'bounce', 'newsletter'],
  actions: [
    a.draftEmail, a.previewEmail, a.sendEmail, a.scheduleEmail, a.cancelScheduledEmail,
    a.getEmail, a.searchEmails, a.emailDeliveryStatus, a.receiveInboundEmail, a.recordEmailUnsubscribe,
  ],
  seed: seedEmails,
});
