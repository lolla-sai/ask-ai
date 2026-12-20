import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { EMPTY_SEO, mergeSeo, seoInput } from '../../shared/content';
import { check, conflict, dateInput, inRange, now, slugify } from '../../shared/kit';
import { activeUser, lookup } from '../../shared/refs';
import { blogPostSchema, blogPostsOf, type BlogPost } from './entity';

const base = { noun: 'blog post', rows: blogPostsOf, schema: blogPostSchema, label: (p: BlogPost) => `"${p.title}"`, idKey: 'postId' };
const cleanCategories = (c: string[]) => [...new Set(c.map((x) => x.trim()).filter(Boolean))];

export const createBlogPost = defineAction({
  id: 'blogs.create',
  ref: 'M38.A01',
  title: 'Create blog post',
  description: 'Write a draft blog post. Author defaults to you.',
  kind: 'create',
  input: z.object({ title: z.string().trim().min(1), body: z.string().trim().min(1), excerpt: z.string().trim().optional(), authorId: z.string().optional(), categories: z.array(z.string()).default([]) }),
  output: blogPostSchema,
  example: { title: '5 ways to follow up with leads', body: 'Following up is where deals are won…', categories: ['Sales'] },
  async handler(input, ctx) {
    const author = await activeUser(ctx, input.authorId ?? ctx.actor.id);
    const slug = slugify(input.title);
    if (blogPostsOf(ctx).all().some((p) => p.slug === slug)) conflict(`A post already uses /${slug}`);
    const at = now(ctx);
    const p = blogPostsOf(ctx).insert({
      id: ctx.ids.next('pst'), title: input.title, slug, excerpt: input.excerpt ?? null, body: input.body, authorId: author.id, categories: cleanCategories(input.categories),
      coverImageId: null, seo: EMPTY_SEO, status: 'draft', scheduledAt: null, publishedAt: null, createdAt: at, updatedAt: at,
    });
    return ok(p, `Drafted "${p.title}" by ${author.name}`, [{ type: 'blog_post', id: p.id, op: 'create' }]);
  },
});

export const getBlogPost = getAction({ ...base, id: 'blogs.get', ref: 'M38.A02', title: 'Get blog post', description: 'Fetch a blog post with body, author, categories, SEO and publication status.', example: 'pst_0001' });

export const searchBlogPosts = searchAction({
  ...base,
  id: 'blogs.search',
  ref: 'M38.A03',
  title: 'Search blog posts',
  description: 'Find posts by text, status, author, category or publication date.',
  text: (p) => [p.title, p.excerpt, p.body],
  filters: { status: blogPostSchema.shape.status.optional(), authorId: z.string().optional(), category: z.string().optional(), publishedAfter: dateInput.optional(), publishedBefore: dateInput.optional() },
  match: (p, f) =>
    (!f.status || p.status === f.status) && (!f.authorId || p.authorId === f.authorId) && (!f.category || p.categories.some((c) => c.toLowerCase() === f.category!.toLowerCase())) &&
    ((!f.publishedAfter && !f.publishedBefore) || inRange(p.publishedAt, f.publishedAfter, f.publishedBefore)),
});

export const updateBlogPost = updateAction({
  ...base,
  id: 'blogs.update',
  ref: 'M38.A04',
  title: 'Update blog post',
  description: "Edit a post's title, body, excerpt or cover image. Published posts update in place.",
  fields: { title: z.string().trim().min(1).optional(), body: z.string().trim().min(1).optional(), excerpt: z.string().trim().optional(), coverImageId: z.string().nullable().optional() },
  example: { postId: 'pst_0002', excerpt: 'A practical checklist for busy teams.' },
  async apply(_p, input, ctx) {
    if (input.coverImageId) await lookup(ctx, 'media.get', { assetId: input.coverImageId });
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return Object.keys(patch).length ? patch : null;
  },
  summary: (p) => `Updated "${p.title}"`,
});

export const assignPostAuthor = updateAction({
  ...base,
  id: 'blogs.assignAuthor',
  ref: 'M38.A05',
  title: 'Assign post author',
  description: 'Credit a post to another active user.',
  fields: { authorId: z.string() },
  example: { postId: 'pst_0002', authorId: 'usr_0005' },
  async apply(p, { authorId }, ctx) {
    if (p.authorId === authorId) return null;
    await activeUser(ctx, authorId);
    return { authorId };
  },
  summary: (p) => `"${p.title}" is by ${p.authorId}`,
});

export const setPostCategories = updateAction({
  ...base,
  id: 'blogs.setCategories',
  ref: 'M38.A06',
  title: 'Set post categories',
  description: 'Replace the categories a post is filed under.',
  fields: { categories: z.array(z.string()).max(10) },
  example: { postId: 'pst_0001', categories: ['Sales', 'Playbooks'] },
  apply: (_p, { categories }) => ({ categories: cleanCategories(categories) }),
  summary: (p) => `"${p.title}" categories: ${p.categories.join(', ') || 'none'}`,
});

export const setPostSeo = updateAction({
  ...base,
  id: 'blogs.setSeo',
  ref: 'M38.A07',
  title: 'Set post SEO metadata',
  description: 'Set the SEO title, meta description, share image and indexing for a post.',
  fields: seoInput,
  example: { postId: 'pst_0001', title: 'Lead follow-up tips', description: 'Five ways to follow up without being pushy.' },
  async apply(p, input, ctx) {
    if (input.imageId) await lookup(ctx, 'media.get', { assetId: input.imageId });
    return { seo: mergeSeo(p.seo, input) };
  },
  summary: (p) => `"${p.title}" SEO title: ${p.seo.title ?? '(none)'}`,
});

export const schedulePostPublication = transitionAction({
  ...base,
  id: 'blogs.schedule',
  ref: 'M38.A08',
  title: 'Schedule post publication',
  description: 'Publish a draft post automatically at a future time.',
  from: ['draft', 'scheduled'],
  to: 'scheduled',
  fields: { publishAt: dateInput },
  example: { postId: 'pst_0002', publishAt: '2027-01-05T09:00:00Z' },
  guard: (_p, { publishAt }, ctx) => check(publishAt > now(ctx), 'publishAt must be in the future'),
  extra: (_p, { publishAt }) => ({ scheduledAt: publishAt }),
  summary: (p) => `"${p.title}" will publish ${p.scheduledAt}`,
});

export const publishPost = transitionAction({
  ...base,
  id: 'blogs.publish',
  ref: 'M38.A09',
  title: 'Publish post',
  description: 'Publish a draft or scheduled post now.',
  risk: { external: true },
  from: ['draft', 'scheduled'],
  to: 'published',
  example: { postId: 'pst_0002' },
  extra: (_p, _i, ctx) => ({ publishedAt: now(ctx), scheduledAt: null }),
  summary: (p) => `Published "${p.title}" at /blog/${p.slug}`,
});

export const unpublishPost = transitionAction({
  ...base,
  id: 'blogs.unpublish',
  ref: 'M38.A10',
  title: 'Unpublish post',
  description: 'Take a published post (or cancel a scheduled one) back to draft.',
  risk: { external: true, destructive: true },
  from: ['published', 'scheduled'],
  to: 'draft',
  example: { postId: 'pst_0001' },
  extra: () => ({ publishedAt: null, scheduledAt: null }),
  summary: (p) => `"${p.title}" is back to draft`,
});
