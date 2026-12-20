import { z } from 'zod';
import { ActionError, defineAction, ok } from '@ask-ai/action-kit';
import { activeUser } from '../../../shared/refs';
import { CIN_PATTERN, COMPANY_ID_PREFIX, companiesOf, companySchema, normalizeDomain, type Company } from '../entity';

export const createCompany = defineAction({
  id: 'companies.create',
  ref: 'M02.A01',
  title: 'Create company',
  description:
    'Create a business account (organisation) with a name and optional domain, industry, phone, location, ' +
    'CIN and account manager. Fails if an active company already has the same domain or CIN. ' +
    'Not for people (use contacts.create); to attach a person, use companies.linkContact.',
  kind: 'create',
  input: z.object({
    name: z.string().trim().min(1).describe('Company name'),
    domain: z
      .string()
      .transform(normalizeDomain)
      .pipe(z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Expected a domain like acme.io'))
      .optional()
      .describe('Website or domain, e.g. acme.io'),
    industry: z.string().trim().min(1).optional(),
    phone: z.string().trim().min(5).optional(),
    city: z.string().trim().min(1).optional(),
    country: z.string().trim().min(2).optional(),
    cin: z
      .string()
      .trim()
      .toUpperCase()
      .regex(CIN_PATTERN, 'Expected a 21-character CIN, e.g. U72200KA2015PTC012345')
      .optional()
      .describe('Corporate Identification Number (India)'),
    accountManagerId: z.string().optional().describe('User id of the account manager'),
  }),
  output: companySchema,
  example: { name: 'Umbrella Labs', domain: 'umbrella.co', industry: 'Biotech', country: 'US' },

  async handler(input, ctx) {
    const companies = companiesOf(ctx);
    const active = companies.all().filter((c) => c.archivedAt === null);

    if (input.domain && active.some((c) => c.domain === input.domain)) {
      throw new ActionError('CONFLICT', `A company with domain ${input.domain} already exists`, { domain: input.domain });
    }
    if (input.cin && active.some((c) => c.cin === input.cin)) {
      throw new ActionError('CONFLICT', `A company with CIN ${input.cin} already exists`, { cin: input.cin });
    }

    if (input.accountManagerId) await activeUser(ctx, input.accountManagerId);

    const now = ctx.clock.now().toISOString();
    const company: Company = {
      id: ctx.ids.next(COMPANY_ID_PREFIX),
      name: input.name,
      domain: input.domain ?? null,
      industry: input.industry ?? null,
      phone: input.phone ?? null,
      city: input.city ?? null,
      country: input.country ?? null,
      cin: input.cin ?? null,
      accountManagerId: input.accountManagerId ?? null,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    companies.insert(company);

    return ok(company, `Created company ${company.name} (${company.id})`, [
      { type: 'company', id: company.id, op: 'create' },
    ]);
  },
});
