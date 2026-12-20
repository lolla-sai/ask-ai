import { z } from 'zod';

/** SEO metadata shared by websites, landing pages and blog posts. */
export const seoSchema = z.object({
  title: z.string().nullable(),
  description: z.string().nullable(),
  imageId: z.string().nullable().describe('Media asset used for social previews'),
  noIndex: z.boolean(),
});
export type Seo = z.infer<typeof seoSchema>;
export const EMPTY_SEO: Seo = { title: null, description: null, imageId: null, noIndex: false };

export const seoInput = {
  title: z.string().trim().max(70).optional(),
  description: z.string().trim().max(160).optional(),
  imageId: z.string().nullable().optional(),
  noIndex: z.boolean().optional(),
};

/** Merge a partial SEO edit into the current values. */
export function mergeSeo(cur: Seo, input: Partial<Record<keyof Seo, unknown>>): Seo {
  return Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, input[k as keyof Seo] === undefined ? v : input[k as keyof Seo]])) as Seo;
}

export const statusSchema = z.enum(['draft', 'published']);
