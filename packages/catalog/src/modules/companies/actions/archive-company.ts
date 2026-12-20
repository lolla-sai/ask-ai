import { archiveAction } from '../../../shared/actions';
import { companiesOf, companySchema } from '../entity';

export const archiveCompany = archiveAction({
  id: 'companies.archive',
  ref: 'M02.A05',
  title: 'Archive company',
  description: 'Archive (soft-delete) a company. Linked contacts are kept; the company stops appearing in searches.',
  noun: 'company',
  rows: companiesOf,
  schema: companySchema,
  label: (c) => c.name,
  idKey: 'companyId',
  example: { companyId: 'cmp_0003' },
});
