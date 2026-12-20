import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { EMPTY_SEO } from '../../shared/content';
import { websitesOf } from './entity';

/** web_0001 OurCo main site (published; pages wpg_0001 Home, wpg_0002 Pricing, wpg_0003 Webinar → lpg_0002) · web_0002 Partner portal (draft). */
export function seedWebsites(ctx: ActionContext) {
  const at = daysFromNow(ctx, -200);
  const page = (title: string, path: string, landingPageId: string | null = null) => ({ id: ctx.ids.next('wpg'), title, path, landingPageId });
  const main = [page('Home', '/'), page('Pricing', '/pricing'), page('Webinar', '/webinar', 'lpg_0002')];
  websitesOf(ctx).insert({
    id: ctx.ids.next('web'), name: 'OurCo', domain: 'ourco.com', pages: main, homePageId: main[0]!.id, navigation: main.map((p) => ({ label: p.title, pageId: p.id, url: null })),
    seo: { ...EMPTY_SEO, title: 'OurCo', description: 'CRM for small teams' }, status: 'published', publishedAt: at, createdAt: at, updatedAt: at,
  });
  const portal = [page('Home', '/')];
  websitesOf(ctx).insert({ id: ctx.ids.next('web'), name: 'Partner portal', domain: 'partners.ourco.com', pages: portal, homePageId: portal[0]!.id, navigation: [], seo: EMPTY_SEO, status: 'draft', publishedAt: null, createdAt: at, updatedAt: at });
}
