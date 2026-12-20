import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const intervalSchema = z.enum(['day', 'week', 'month', 'year']);

/** A product has many prices (monthly, yearly, per currency): its own collection, keyed by productId. */
export const priceSchema = z.object({
  id: z.string(),
  productId: z.string(),
  label: z.string(),
  amount: z.number(),
  currency: z.string(),
  type: z.enum(['one_time', 'recurring']),
  interval: intervalSchema.nullable(),
  intervalCount: z.number().int(),
  trialDays: z.number().int(),
  isDefault: z.boolean(),
  ...timestamps,
  archivedAt: isoDate.nullable(),
});
export type Price = z.infer<typeof priceSchema>;

export const pricesOf = table<Price>('prices');
