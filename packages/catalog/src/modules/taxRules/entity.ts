import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const regionSchema = z.object({ country: z.string().trim().length(2).toUpperCase(), state: z.string().trim().toUpperCase().nullable().default(null) });
export type Region = z.infer<typeof regionSchema>;

/** A tax rate for a region. `categories` limits it to product tax categories (empty = every non-exempt category). */
export const taxRuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  rate: z.number().describe('Percent'),
  region: regionSchema,
  categories: z.array(z.string()),
  inclusive: z.boolean().describe('Prices already include this tax'),
  active: z.boolean(),
  ...timestamps,
});
export type TaxRule = z.infer<typeof taxRuleSchema>;

/** Customer exemptions are queried per contact by every calculation: their own small collection. */
export const exemptionSchema = z.object({ id: z.string(), contactId: z.string(), reason: z.string(), certificateId: z.string().nullable(), region: regionSchema.nullable(), createdAt: isoDate });
export type Exemption = z.infer<typeof exemptionSchema>;

export const taxRulesOf = table<TaxRule>('tax_rules');
export const exemptionsOf = table<Exemption>('tax_exemptions');
