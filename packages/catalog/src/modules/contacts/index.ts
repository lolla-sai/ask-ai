import { defineModule } from '@ask-ai/action-kit';
import { createContact } from './actions/create-contact';
import { getContact } from './actions/get-contact';
import { searchContacts } from './actions/search-contacts';
import { seedContacts } from './seed';

/**
 * M01 Contacts. The full module has 10 actions; three are implemented here
 * to show the shape: a create (write + business rule), a get and a search.
 */
export default defineModule({
  id: 'contacts',
  ref: 'M01',
  name: 'Contacts',
  description: 'Manage people and their CRM profiles.',
  synonyms: ['people', 'person', 'customer', 'client'],
  actions: [createContact, getContact, searchContacts],
  seed: seedContacts,
});
