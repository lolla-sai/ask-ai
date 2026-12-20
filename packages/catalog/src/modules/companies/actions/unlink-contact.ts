import { z } from 'zod';
import { defineAction, fail, ok } from '@ask-ai/action-kit';
import { companiesOf, contactCompaniesOf } from '../entity';

export const unlinkContact = defineAction({
  id: 'companies.unlinkContact',
  ref: 'M02.A07',
  title: 'Unlink contact from company',
  description:
    'Remove the link between a contact and a company. Both records stay. If it was the primary company, the ' +
    "contact's oldest remaining link becomes primary.",
  kind: 'link',
  risk: { destructive: true },
  input: z.object({ contactId: z.string(), companyId: z.string() }),
  output: z.object({ removed: z.boolean(), newPrimaryCompanyId: z.string().nullable() }),
  example: { contactId: 'con_0001', companyId: 'cmp_0001' },

  handler({ contactId, companyId }, ctx) {
    const company = companiesOf(ctx).get(companyId);
    if (!company) return fail('NOT_FOUND', `No company with id ${companyId}`);
    const links = contactCompaniesOf(ctx);
    const link = links.all().find((l) => l.contactId === contactId && l.companyId === companyId);
    if (!link) return ok({ removed: false, newPrimaryCompanyId: null }, `${contactId} was not linked to ${company.name}`);

    links.remove(link.id);
    let newPrimary: string | null = null;
    if (link.isPrimary) {
      const next = links.all().filter((l) => l.contactId === contactId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
      if (next) {
        links.update(next.id, { isPrimary: true, updatedAt: ctx.clock.now().toISOString() });
        newPrimary = next.companyId;
      }
    }
    return ok({ removed: true, newPrimaryCompanyId: newPrimary }, `Unlinked ${contactId} from ${company.name}`, [
      { type: 'contact_company', id: link.id, op: 'unlink' },
    ]);
  },
});
