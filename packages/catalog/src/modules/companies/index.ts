import { defineModule } from '@ask-ai/action-kit';
import { createCompany } from './actions/create-company';
import { linkContact } from './actions/link-contact';
import { seedCompanies } from './seed';

/** M02 Companies. Two of its ten actions are implemented so far. */
export default defineModule({
  id: 'companies',
  ref: 'M02',
  name: 'Companies',
  description: 'Manage business accounts and linked contacts.',
  synonyms: ['company', 'organization', 'organisation', 'account', 'business', 'employer'],
  actions: [createCompany, linkContact],
  seed: seedCompanies,
});
