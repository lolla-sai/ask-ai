import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedCustomFields } from './seed';

/** M10 Custom Fields. */
export default defineModule({
  id: 'customFields',
  ref: 'M10',
  name: 'Custom Fields',
  description: 'Extend record schemas with typed business data.',
  synonyms: ['custom field', 'field', 'attribute', 'property', 'dropdown', 'picklist', 'form field definition'],
  actions: [
    a.createCustomField, a.getCustomField, a.listCustomFields, a.renameFieldLabel, a.updateFieldHelpText,
    a.setFieldValidation, a.addDropdownOption, a.retireDropdownOption, a.setFieldValue, a.archiveCustomField,
  ],
  seed: seedCustomFields,
});
