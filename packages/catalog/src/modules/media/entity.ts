import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';
import { table, timestamps } from '../../shared/kit';

export const assetTypeSchema = z.enum(['image', 'video', 'audio', 'document']);

export const assetSchema = z.object({
  id: z.string(),
  name: z.string(),
  folder: z.string(),
  type: assetTypeSchema,
  mimeType: z.string(),
  sizeBytes: z.number().int(),
  url: z.string(),
  altText: z.string().nullable(),
  version: z.number().int(),
  ...timestamps,
});
export type Asset = z.infer<typeof assetSchema>;

export const assetsOf = table<Asset>('media_assets');

export const referenceSchema = z.object({ type: z.string(), id: z.string(), label: z.string(), field: z.string() });

/**
 * Read-only join: everything that points at an asset (lessons, blog covers, landing page
 * sections and SEO images, website SEO). Kept in one place so delete and "where used" agree.
 */
export function referencesTo(ctx: Pick<ActionContext, 'store'>, assetId: string) {
  const refs: Array<z.infer<typeof referenceSchema>> = [];
  type Lesson = { id: string; title: string; mediaIds: string[] };
  type Post = { id: string; title: string; coverImageId: string | null; seo: { imageId: string | null } };
  type Page = { id: string; title: string; sections: Array<{ mediaId: string | null }>; seo: { imageId: string | null } };
  type Site = { id: string; name: string; seo: { imageId: string | null } };
  for (const l of ctx.store.collection<Lesson>('lessons').all()) if (l.mediaIds.includes(assetId)) refs.push({ type: 'lesson', id: l.id, label: l.title, field: 'media' });
  for (const p of ctx.store.collection<Post>('blog_posts').all()) {
    if (p.coverImageId === assetId) refs.push({ type: 'blog_post', id: p.id, label: p.title, field: 'cover image' });
    if (p.seo.imageId === assetId) refs.push({ type: 'blog_post', id: p.id, label: p.title, field: 'SEO image' });
  }
  for (const p of ctx.store.collection<Page>('landing_pages').all()) {
    if (p.sections.some((s) => s.mediaId === assetId)) refs.push({ type: 'landing_page', id: p.id, label: p.title, field: 'section' });
    if (p.seo.imageId === assetId) refs.push({ type: 'landing_page', id: p.id, label: p.title, field: 'SEO image' });
  }
  for (const w of ctx.store.collection<Site>('websites').all()) if (w.seo.imageId === assetId) refs.push({ type: 'website', id: w.id, label: w.name, field: 'SEO image' });
  return refs;
}
