import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedLeads } from './seed';

/** M03 Leads. */
export default defineModule({
  id: 'leads',
  ref: 'M03',
  name: 'Leads',
  description: 'Capture, qualify, and route prospective customers.',
  synonyms: ['lead', 'prospect', 'inquiry', 'enquiry', 'sign-up', 'qualify', 'lead score', 'lead source', 'gone quiet', 'interested', 'showed interest', 'warm lead'],
  actions: [
    a.createLead, a.getLead, a.searchLeads, a.updateLead, a.assignLeadOwner,
    a.setLeadSource, a.recordQualification, a.updateLeadScore, a.disqualifyLead, a.convertLead,
  ],
  seed: seedLeads,
});
