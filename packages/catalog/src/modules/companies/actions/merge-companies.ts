import { z } from 'zod';
import { defineAction, ok, type AffectedRecord } from '@ask-ai/action-kit';
import { check, mustGet } from '../../../shared/kit';
import { companiesOf, companySchema, contactCompaniesOf } from '../entity';

export const mergeCompanies = defineAction({
  id: 'companies.merge',
  ref: 'M02.A09',
  title: 'Merge duplicate companies',
  description:
    'Merge a duplicate company into the one to keep: empty fields are filled from the duplicate, its contact links ' +
    'move to the kept company, and the duplicate is archived. Irreversible.',
  kind: 'update',
  risk: { destructive: true },
  input: z.object({ keepCompanyId: z.string(), duplicateCompanyId: z.string() }),
  output: companySchema,
  example: { keepCompanyId: 'cmp_0001', duplicateCompanyId: 'cmp_0003' },

  handler({ keepCompanyId, duplicateCompanyId }, ctx) {
    check(keepCompanyId !== duplicateCompanyId, 'Pick two different companies');
    const companies = companiesOf(ctx);
    const keep = mustGet(companies, keepCompanyId, 'company');
    const dupe = mustGet(companies, duplicateCompanyId, 'company');
    check(!keep.archivedAt, `${keep.name} is archived; keep an active company`);
    const now = ctx.clock.now().toISOString();
    const affected: AffectedRecord[] = [];

    const links = contactCompaniesOf(ctx);
    const keptContacts = new Set(links.all().filter((l) => l.companyId === keep.id).map((l) => l.contactId));
    for (const link of links.all().filter((l) => l.companyId === dupe.id)) {
      if (keptContacts.has(link.contactId)) {
        links.remove(link.id);
        affected.push({ type: 'contact_company', id: link.id, op: 'unlink' });
      } else {
        links.update(link.id, { companyId: keep.id, updatedAt: now });
        affected.push({ type: 'contact_company', id: link.id, op: 'update' });
      }
    }

    const kept = companies.update(keep.id, {
      domain: keep.domain ?? dupe.domain,
      industry: keep.industry ?? dupe.industry,
      phone: keep.phone ?? dupe.phone,
      city: keep.city ?? dupe.city,
      country: keep.country ?? dupe.country,
      cin: keep.cin ?? dupe.cin,
      accountManagerId: keep.accountManagerId ?? dupe.accountManagerId,
      updatedAt: now,
    });
    companies.update(dupe.id, { archivedAt: now, updatedAt: now });
    affected.push({ type: 'company', id: kept.id, op: 'update' }, { type: 'company', id: dupe.id, op: 'archive' });
    return ok(kept, `Merged ${dupe.name} into ${kept.name}`, affected);
  },
});
