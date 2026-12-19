import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';

/** The stored shape of a company (an account). Output schemas build on this. */
export const companySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Primary web domain, normalised ("acme.io"). The strongest duplicate key. */
  domain: z.string().nullable(),
  industry: z.string().nullable(),
  phone: z.string().nullable(),
  city: z.string().nullable(),
  country: z.string().nullable(),
  /** India's Corporate Identification Number, when known. */
  cin: z.string().nullable(),
  /** User who owns the account (set by companies.assignAccountManager, M02.A08). */
  accountManagerId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  archivedAt: z.iso.datetime().nullable(),
});
export type Company = z.infer<typeof companySchema>;

/**
 * Contact ↔ company link. Its own collection because it is many-to-many:
 * a person can belong to several companies, and a company has many people.
 */
export const contactCompanySchema = z.object({
  id: z.string(),
  contactId: z.string(),
  companyId: z.string(),
  jobTitle: z.string().nullable(),
  /** At most one primary company per contact. */
  isPrimary: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type ContactCompany = z.infer<typeof contactCompanySchema>;

export const COMPANY_ID_PREFIX = 'cmp';
export const LINK_ID_PREFIX = 'ccl';

/** Indian CIN: L/U + 5-digit industry + 2-letter state + year + 3-letter type + 6-digit number. */
export const CIN_PATTERN = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;

/** Typed access to this module's collections. Collection names are plural, like table names. */
export const companiesOf = (ctx: ActionContext) => ctx.store.collection<Company>('companies');
export const contactCompaniesOf = (ctx: ActionContext) => ctx.store.collection<ContactCompany>('contact_companies');

/** "https://www.Acme.io/about" → "acme.io" */
export const normalizeDomain = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#]/)[0] ?? '';
