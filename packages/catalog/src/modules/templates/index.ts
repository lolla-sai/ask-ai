import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedTemplates } from './seed';

/** M14 Message Templates. */
export default defineModule({
  id: 'templates',
  ref: 'M14',
  name: 'Message Templates',
  description: 'Manage reusable email and SMS content.',
  synonyms: ['template', 'message template', 'canned response', 'snippet', 'merge field', 'placeholder', 'render'],
  actions: [
    a.createTemplate, a.getTemplate, a.searchTemplates, a.updateTemplateContent, a.archiveTemplate,
    a.duplicateTemplate, a.defineTemplateVariables, a.validateTemplateVariables, a.renderTemplate, a.restoreTemplateVersion,
  ],
  seed: seedTemplates,
});
