import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedForms } from './seed';

/** M18 Forms. */
export default defineModule({
  id: 'forms',
  ref: 'M18',
  name: 'Forms',
  description: 'Capture structured input through reusable forms.',
  synonyms: ['form', 'sign-up form', 'opt-in form', 'contact form', 'submission', 'web form', 'registration form'],
  actions: [
    a.createForm, a.getForm, a.listForms, a.addFormField, a.updateFormField,
    a.reorderFormFields, a.setFormValidation, a.publishForm, a.submitForm, a.listFormSubmissions,
  ],
  seed: seedForms,
});
