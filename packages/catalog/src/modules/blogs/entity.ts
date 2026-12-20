import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { seoSchema } from '../../shared/content';

/** Categories are a few labels per post, always shown with it: JSON on the post. */
export const blogPostSchema = z.object({
  id: z.string(),
  title: z.string(),
  slug: z.string(),
  excerpt: z.string().nullable(),
  body: z.string(),
  authorId: z.string(),
  categories: z.array(z.string()),
  coverImageId: z.string().nullable(),
  seo: seoSchema,
  status: z.enum(['draft', 'scheduled', 'published']),
  scheduledAt: isoDate.nullable(),
  publishedAt: isoDate.nullable(),
  ...timestamps,
});
export type BlogPost = z.infer<typeof blogPostSchema>;

export const blogPostsOf = table<BlogPost>('blog_posts');
