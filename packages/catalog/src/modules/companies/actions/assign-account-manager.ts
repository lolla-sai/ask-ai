import { z } from 'zod';
import { updateAction } from '../../../shared/actions';
import { activeUser } from '../../../shared/refs';
import { companiesOf, companySchema } from '../entity';

export const assignAccountManager = updateAction({
  id: 'companies.assignAccountManager',
  ref: 'M02.A08',
  title: 'Assign account manager',
  description: 'Make an active user the account manager of a company. Not for contact owners (contacts.assignOwner).',
  noun: 'company',
  rows: companiesOf,
  schema: companySchema,
  label: (c) => c.name,
  idKey: 'companyId',
  fields: { userId: z.string().describe('User id, e.g. usr_0002') },
  example: { companyId: 'cmp_0001', userId: 'usr_0002' },
  async apply(company, { userId }, ctx) {
    if (company.accountManagerId === userId) return null;
    await activeUser(ctx, userId);
    return { accountManagerId: userId };
  },
  summary: (c) => `${c.name} account manager is now ${c.accountManagerId}`,
});
