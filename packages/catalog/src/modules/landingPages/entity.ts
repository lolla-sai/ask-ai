import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { seoSchema, statusSchema } from '../../shared/content';

export const sectionTypeSchema = z.enum(['hero', 'features', 'testimonials', 'pricing', 'faq', 'cta', 'video', 'form']);
/** Sections are the ordered body of one page: JSON on the page. */
export const sectionSchema = z.object({ id: z.string(), type: sectionTypeSchema, heading: z.string().nullable(), content: z.string().nullable(), mediaId: z.string().nullable() });

export const landingPageSchema = z.object({
  id: z.string(),
  title: z.string(),
  slug: z.string(),
  headline: z.string(),
  subheadline: z.string().nullable(),
  sections: z.array(sectionSchema),
  formId: z.string().nullable(),
  seo: seoSchema,
  status: statusSchema,
  publishedAt: isoDate.nullable(),
  ...timestamps,
});
export type LandingPage = z.infer<typeof landingPageSchema>;

export const landingPagesOf = table<LandingPage>('landing_pages');
