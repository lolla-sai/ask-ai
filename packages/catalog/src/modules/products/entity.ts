import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const productTypeSchema = z.enum(['physical', 'digital', 'service']);
export const taxCategorySchema = z.enum(['standard', 'reduced', 'digital', 'exempt']);

/** Variants (size, colour…) belong to one product and are few: JSON on the row. Prices live in the Prices module. */
export const variantSchema = z.object({ id: z.string(), name: z.string(), sku: z.string().nullable(), options: z.record(z.string(), z.string()), inventory: z.number().int().nullable() });
export type Variant = z.infer<typeof variantSchema>;

export const productSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  type: productTypeSchema,
  sku: z.string().nullable(),
  taxCategory: taxCategorySchema,
  /** On-hand stock for products without variants; null = not tracked. */
  inventory: z.number().int().nullable(),
  variants: z.array(variantSchema),
  ...timestamps,
  archivedAt: isoDate.nullable(),
});
export type Product = z.infer<typeof productSchema>;

export const productsOf = table<Product>('products');
