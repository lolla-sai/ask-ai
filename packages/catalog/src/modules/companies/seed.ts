import type { ActionContext } from '@ask-ai/action-kit';
import { COMPANY_ID_PREFIX, companiesOf, contactCompaniesOf, LINK_ID_PREFIX, type Company } from './entity';

/** Companies matching the seeded contacts' email domains, so linking has something to work with. */
export function seedCompanies(ctx: ActionContext) {
  const now = ctx.clock.now().toISOString();
  const rows: Array<Pick<Company, 'name' | 'domain' | 'industry' | 'city' | 'country'>> = [
    { name: 'Acme Inc', domain: 'acme.io', industry: 'Software', city: 'San Francisco', country: 'US' },
    { name: 'Globex Corporation', domain: 'globex.com', industry: 'Manufacturing', city: 'New York', country: 'US' },
    { name: 'Initech', domain: 'initech.com', industry: 'IT Services', city: 'Austin', country: 'US' },
  ];

  const companies = companiesOf(ctx);
  for (const row of rows) {
    companies.insert({
      ...row,
      id: ctx.ids.next(COMPANY_ID_PREFIX),
      phone: null,
      cin: null,
      accountManagerId: null,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    });
  }

  // The seeded customers work at these companies (con_0001 → cmp_0001, …).
  const links = contactCompaniesOf(ctx);
  const people: Array<[contactId: string, companyId: string, jobTitle: string]> = [
    ['con_0001', 'cmp_0001', 'Head of Sales'],
    ['con_0002', 'cmp_0002', 'Operations Manager'],
    ['con_0003', 'cmp_0003', 'IT Director'],
  ];
  for (const [contactId, companyId, jobTitle] of people) {
    links.insert({ id: ctx.ids.next(LINK_ID_PREFIX), contactId, companyId, jobTitle, isPrimary: true, createdAt: now, updatedAt: now });
  }
}
