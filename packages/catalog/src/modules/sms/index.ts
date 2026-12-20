import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedSms } from './seed';

/** M12 SMS. */
export default defineModule({
  id: 'sms',
  ref: 'M12',
  name: 'SMS',
  description: 'Prepare, send, and track text messages.',
  synonyms: ['sms', 'text', 'text message', 'message', 'mobile', 'phone message', 'opt-out', 'stop'],
  actions: [
    a.draftSms, a.previewSmsSegmentation, a.sendSms, a.scheduleSms, a.cancelScheduledSms,
    a.getSms, a.searchSms, a.smsDeliveryStatus, a.receiveInboundSms, a.recordSmsOptOut,
  ],
  seed: seedSms,
});
