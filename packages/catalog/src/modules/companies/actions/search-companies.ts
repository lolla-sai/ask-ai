import { z } from 'zod';
import { searchAction } from '../../../shared/actions';
import { companiesOf, companySchema } from '../entity';

export const searchCompanies = searchAction({
  id: 'companies.search',
  ref: 'M02.A03',
  title: 'Search companies',
  description: 'Find companies by name, domain, industry or city (case-insensitive), optionally by account manager. Not for people (contacts.search).',
  noun: 'company',
  nounPlural: 'companies',
  rows: companiesOf,
  schema: companySchema,
  label: (c) => c.name,
  archivable: true,
  text: (c) => [c.name, c.domain, c.industry, c.city],
  filters: { accountManagerId: z.string().optional() },
  match: (c, f) => !f.accountManagerId || c.accountManagerId === f.accountManagerId,
  example: { query: 'acme' },
});
