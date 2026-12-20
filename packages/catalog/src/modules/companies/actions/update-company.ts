import { z } from 'zod';
import { conflict } from '../../../shared/kit';
import { updateAction } from '../../../shared/actions';
import { companiesOf, companySchema, normalizeDomain } from '../entity';

export const updateCompany = updateAction({
  id: 'companies.update',
  ref: 'M02.A04',
  title: 'Update company details',
  description: "Change a company's name, domain, industry, phone or location. Only the fields given change. Fails if the domain belongs to another active company.",
  noun: 'company',
  rows: companiesOf,
  schema: companySchema,
  label: (c) => c.name,
  idKey: 'companyId',
  fields: {
    name: z.string().trim().min(1).optional(),
    domain: z.string().transform(normalizeDomain).optional(),
    industry: z.string().trim().min(1).optional(),
    phone: z.string().trim().min(5).optional(),
    city: z.string().trim().min(1).optional(),
    country: z.string().trim().min(2).optional(),
  },
  example: { companyId: 'cmp_0001', industry: 'SaaS' },
  apply(company, input, ctx) {
    if (input.domain && companiesOf(ctx).all().some((c) => c.id !== company.id && !c.archivedAt && c.domain === input.domain)) {
      conflict(`Another company already uses ${input.domain}`);
    }
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return Object.keys(patch).length ? patch : null;
  },
  summary: (c) => `Updated company ${c.name}`,
});
