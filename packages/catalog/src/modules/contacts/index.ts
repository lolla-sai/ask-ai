import { defineModule } from '@ask-ai/action-kit';
import { createContact } from './actions/create-contact';
import { getContact } from './actions/get-contact';
import { searchContacts } from './actions/search-contacts';
import { updateContact } from './actions/update-contact';
import { archiveContact } from './actions/archive-contact';
import { mergeContacts } from './actions/merge-contacts';
import { assignContactOwner } from './actions/assign-owner';
import { setContactPreferences } from './actions/set-preferences';
import { addContactRelationship } from './actions/add-relationship';
import { contactTimeline } from './actions/activity-timeline';
import { seedContacts } from './seed';

/** M01 Contacts. */
export default defineModule({
  id: 'contacts',
  ref: 'M01',
  name: 'Contacts',
  description: 'Manage people and their CRM profiles.',
  synonyms: ['people', 'person', 'customer', 'client', 'profile', 'owner', 'opt-in', 'do not contact'],
  actions: [
    createContact,
    getContact,
    searchContacts,
    updateContact,
    archiveContact,
    mergeContacts,
    assignContactOwner,
    setContactPreferences,
    addContactRelationship,
    contactTimeline,
  ],
  seed: seedContacts,
});
