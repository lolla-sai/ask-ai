import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { seoSchema, statusSchema } from '../../shared/content';

/** Pages and navigation are a bounded, ordered part of the site: JSON on the website. */
export const sitePageSchema = z.object({ id: z.string(), title: z.string(), path: z.string(), landingPageId: z.string().nullable() });
export const navItemSchema = z.object({ label: z.string(), pageId: z.string().nullable(), url: z.string().nullable() });

export const websiteSchema = z.object({
  id: z.string(),
  name: z.string(),
  domain: z.string(),
  pages: z.array(sitePageSchema),
  homePageId: z.string().nullable(),
  navigation: z.array(navItemSchema),
  seo: seoSchema,
  status: statusSchema,
  publishedAt: isoDate.nullable(),
  ...timestamps,
});
export type Website = z.infer<typeof websiteSchema>;

export const websitesOf = table<Website>('websites');
