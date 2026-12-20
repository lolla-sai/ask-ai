import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { EMPTY_SEO } from '../../shared/content';
import { landingPagesOf } from './entity';

/** lpg_0001 Free trial (draft; sections sec_0001 hero, sec_0002 features, sec_0003 cta) · lpg_0002 Webinar signup (published, frm_0001) · lpg_0003 Thank you (published). */
export function seedLandingPages(ctx: ActionContext) {
  const at = daysFromNow(ctx, -40);
  const sec = (type: 'hero' | 'features' | 'cta' | 'form', heading: string) => ({ id: ctx.ids.next('sec'), type, heading, content: null, mediaId: null });
  const rows = [
    { title: 'Free trial', slug: 'free-trial', headline: 'Try OurCo free for 14 days', sections: [sec('hero', 'Try OurCo free'), sec('features', 'Everything in one place'), sec('cta', 'Start now')], formId: null, status: 'draft' as const },
    { title: 'Webinar signup', slug: 'webinar', headline: 'Join our growth webinar', sections: [sec('hero', 'Join the webinar'), sec('form', 'Save your seat')], formId: 'frm_0001', status: 'published' as const },
    { title: 'Thank you', slug: 'thank-you', headline: 'Thanks — check your inbox', sections: [sec('hero', 'Thank you!')], formId: null, status: 'published' as const },
  ];
  for (const r of rows) landingPagesOf(ctx).insert({ ...r, id: ctx.ids.next('lpg'), subheadline: null, seo: EMPTY_SEO, publishedAt: r.status === 'published' ? at : null, createdAt: at, updatedAt: at });
}
