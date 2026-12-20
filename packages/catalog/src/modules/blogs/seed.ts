import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { EMPTY_SEO } from '../../shared/content';
import { blogPostsOf, type BlogPost } from './entity';

/** pst_0001 published (cover med_0001) · pst_0002 draft · pst_0003 scheduled. */
export function seedBlogs(ctx: ActionContext) {
  const rows: Array<[string, string, string, string[], BlogPost['status'], string | null]> = [
    ['How to follow up with quiet leads', 'how-to-follow-up-with-quiet-leads', 'usr_0005', ['Sales'], 'published', 'med_0001'],
    ['Customer onboarding checklist', 'customer-onboarding-checklist', 'usr_0004', ['Support'], 'draft', null],
    ['Our 2027 product roadmap', 'our-2027-product-roadmap', 'usr_0001', ['Product'], 'scheduled', null],
  ];
  for (const [title, slug, authorId, categories, status, coverImageId] of rows) {
    const at = daysFromNow(ctx, -12);
    blogPostsOf(ctx).insert({
      id: ctx.ids.next('pst'), title, slug, excerpt: null, body: `${title}. Lorem ipsum…`, authorId, categories, coverImageId, seo: EMPTY_SEO, status,
      scheduledAt: status === 'scheduled' ? daysFromNow(ctx, 12) : null, publishedAt: status === 'published' ? at : null, createdAt: at, updatedAt: at,
    });
  }
}
