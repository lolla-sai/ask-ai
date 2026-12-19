import { z } from 'zod';
import { defineAction, fail, ok, type AffectedRecord } from '@ask-ai/action-kit';
import {
  companiesOf,
  contactCompaniesOf,
  contactCompanySchema,
  LINK_ID_PREFIX,
  type ContactCompany,
} from '../entity';

/**
 * The fields we rely on from contacts.get's output. Depending on another module's
 * public contract (not its code) keeps the modules independent.
 */
const contactRef = z.object({
  id: z.string(),
  firstName: z.string(),
  lastName: z.string().nullable(),
  archivedAt: z.string().nullable(),
});

export const linkContact = defineAction({
  id: 'companies.linkContact',
  ref: 'M02.A06',
  title: 'Link contact to company',
  description:
    "Attach an existing contact to an existing company, optionally with a job title. The first company linked " +
    "becomes the contact's primary company; isPrimary: true moves the primary flag to this company. " +
    'Running it again for the same pair only updates the job title or primary flag. ' +
    'Not for creating either record (use contacts.create / companies.create) or removing a link (companies.unlinkContact).',
  kind: 'link',
  input: z.object({
    contactId: z.string().describe('Contact id, e.g. con_0001'),
    companyId: z.string().describe('Company id, e.g. cmp_0001'),
    jobTitle: z.string().trim().min(1).optional().describe("The contact's role at this company"),
    isPrimary: z.boolean().optional().describe("Make this the contact's primary company"),
  }),
  output: contactCompanySchema,
  example: { contactId: 'con_0001', companyId: 'cmp_0001', jobTitle: 'Head of Sales' },

  async handler(input, ctx) {
    // 1. The company must exist and be active (same module: direct access).
    const company = companiesOf(ctx).get(input.companyId);
    if (!company) return fail('NOT_FOUND', `No company with id ${input.companyId}`);
    if (company.archivedAt) {
      return fail('PRECONDITION_FAILED', `${company.name} is archived; restore it before linking contacts`);
    }

    // 2. The contact must exist and be active (other module: through its public action).
    const found = await ctx.call('contacts.get', { contactId: input.contactId });
    if (!found.ok) return found;
    const contact = contactRef.parse(found.data);
    const contactName = [contact.firstName, contact.lastName].filter(Boolean).join(' ');
    if (contact.archivedAt) {
      return fail('PRECONDITION_FAILED', `${contactName} is archived; restore the contact before linking`);
    }

    // 3. Create or update the link.
    const links = contactCompaniesOf(ctx);
    const contactLinks = links.all().filter((l) => l.contactId === contact.id);
    const existing = contactLinks.find((l) => l.companyId === company.id);
    const makePrimary = input.isPrimary ?? (existing ? existing.isPrimary : contactLinks.length === 0);

    if (
      existing &&
      (input.jobTitle === undefined || input.jobTitle === existing.jobTitle) &&
      makePrimary === existing.isPrimary
    ) {
      // Idempotent: a retry or a repeated request changes nothing and still succeeds.
      return ok(existing, `${contactName} is already linked to ${company.name}`);
    }

    const now = ctx.clock.now().toISOString();
    const affected: AffectedRecord[] = [];

    // Only one primary company per contact.
    if (makePrimary) {
      for (const other of contactLinks) {
        if (other.isPrimary && other.companyId !== company.id) {
          links.update(other.id, { isPrimary: false, updatedAt: now });
          affected.push({ type: 'contact_company', id: other.id, op: 'update' });
        }
      }
    }

    let link: ContactCompany;
    if (existing) {
      link = links.update(existing.id, {
        jobTitle: input.jobTitle ?? existing.jobTitle,
        isPrimary: makePrimary,
        updatedAt: now,
      });
      affected.push({ type: 'contact_company', id: link.id, op: 'update' });
    } else {
      link = links.insert({
        id: ctx.ids.next(LINK_ID_PREFIX),
        contactId: contact.id,
        companyId: company.id,
        jobTitle: input.jobTitle ?? null,
        isPrimary: makePrimary,
        createdAt: now,
        updatedAt: now,
      });
      affected.push({ type: 'contact_company', id: link.id, op: 'link' });
    }

    const role = link.jobTitle ? ` as ${link.jobTitle}` : '';
    const primary = link.isPrimary ? ' (primary company)' : '';
    return ok(link, `Linked ${contactName} to ${company.name}${role}${primary}`, affected);
  },
});
