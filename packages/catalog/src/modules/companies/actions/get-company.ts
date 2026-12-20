import { getAction } from '../../../shared/actions';
import { companiesOf, companySchema } from '../entity';

export const getCompany = getAction({
  id: 'companies.get',
  ref: 'M02.A02',
  title: 'Get company details',
  description: 'Fetch one company by id, including archived ones. Use companies.search when you only have a name or domain.',
  noun: 'company',
  rows: companiesOf,
  schema: companySchema,
  label: (c) => c.name,
  idKey: 'companyId',
  example: 'cmp_0001',
});
