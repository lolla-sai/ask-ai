import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { mustGet } from '../../../shared/kit';
import { companiesOf, contactCompaniesOf } from '../entity';

type ContactRow = { id: string; firstName: string; lastName: string | null; email: string | null; archivedAt: string | null };

export const listCompanyContacts = defineAction({
  id: 'companies.listContacts',
  ref: 'M02.A10',
  title: 'List company contacts',
  description: 'List the people linked to a company, with job title and whether it is their primary company.',
  kind: 'read',
  input: z.object({ companyId: z.string() }),
  output: z.object({
    company: z.string(),
    items: z.array(
      z.object({ contactId: z.string(), name: z.string(), email: z.string().nullable(), jobTitle: z.string().nullable(), isPrimary: z.boolean() }),
    ),
    total: z.number().int(),
  }),
  example: { companyId: 'cmp_0001' },

  handler({ companyId }, ctx) {
    const company = mustGet(companiesOf(ctx), companyId, 'company');
    const contacts = ctx.store.collection<ContactRow>('contacts'); // read-only join
    const items = contactCompaniesOf(ctx)
      .all()
      .filter((l) => l.companyId === companyId)
      .flatMap((l) => {
        const c = contacts.get(l.contactId);
        if (!c || c.archivedAt) return [];
        const name = [c.firstName, c.lastName].filter(Boolean).join(' ');
        return [{ contactId: c.id, name, email: c.email, jobTitle: l.jobTitle, isPrimary: l.isPrimary }];
      });
    return ok({ company: company.name, items, total: items.length }, `${items.length} contacts at ${company.name}`);
  },
});
