import { defineModule } from '@ask-ai/action-kit';
import { createCompany } from './actions/create-company';
import { getCompany } from './actions/get-company';
import { searchCompanies } from './actions/search-companies';
import { updateCompany } from './actions/update-company';
import { archiveCompany } from './actions/archive-company';
import { linkContact } from './actions/link-contact';
import { unlinkContact } from './actions/unlink-contact';
import { assignAccountManager } from './actions/assign-account-manager';
import { mergeCompanies } from './actions/merge-companies';
import { listCompanyContacts } from './actions/list-contacts';
import { seedCompanies } from './seed';

/** M02 Companies. */
export default defineModule({
  id: 'companies',
  ref: 'M02',
  name: 'Companies',
  description: 'Manage business accounts and linked contacts.',
  synonyms: ['company', 'organization', 'organisation', 'account', 'business', 'employer', 'account manager'],
  actions: [
    createCompany,
    getCompany,
    searchCompanies,
    updateCompany,
    archiveCompany,
    linkContact,
    unlinkContact,
    assignAccountManager,
    mergeCompanies,
    listCompanyContacts,
  ],
  seed: seedCompanies,
});
