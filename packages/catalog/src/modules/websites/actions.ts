import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { EMPTY_SEO, mergeSeo, seoInput } from '../../shared/content';
import { check, conflict, now, slugify } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { navItemSchema, websiteSchema, websitesOf, type Website } from './entity';

const base = { noun: 'website', rows: websitesOf, schema: websiteSchema, label: (w: Website) => w.name, idKey: 'websiteId' };
const domainSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'A domain like example.com');

export const createWebsite = defineAction({
  id: 'websites.create',
  ref: 'M35.A01',
  title: 'Create website',
  description: 'Create a draft website on a domain, starting with a Home page.',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), domain: domainSchema.optional() }),
  output: websiteSchema,
  example: { name: 'Spring launch microsite', domain: 'spring.ourco.com' },
  handler({ name, domain }, ctx) {
    const d = domain ?? `${slugify(name)}.ourco.site`;
    if (websitesOf(ctx).all().some((w) => w.domain === d)) conflict(`${d} is already used by another website`);
    const at = now(ctx);
    const home = { id: ctx.ids.next('wpg'), title: 'Home', path: '/', landingPageId: null };
    const w = websitesOf(ctx).insert({ id: ctx.ids.next('web'), name, domain: d, pages: [home], homePageId: home.id, navigation: [{ label: 'Home', pageId: home.id, url: null }], seo: EMPTY_SEO, status: 'draft', publishedAt: null, createdAt: at, updatedAt: at });
    return ok(w, `Created website ${w.name} at ${w.domain}`, [{ type: 'website', id: w.id, op: 'create' }]);
  },
});

export const getWebsite = getAction({ ...base, id: 'websites.get', ref: 'M35.A02', title: 'Get website settings', description: 'Fetch a website: domain, pages, home page, navigation, SEO defaults and status.', example: 'web_0001' });

export const listWebsites = searchAction({
  ...base,
  id: 'websites.list',
  ref: 'M35.A03',
  title: 'List websites',
  description: 'List websites by name or domain, optionally by status.',
  text: (w) => [w.name, w.domain],
  filters: { status: z.enum(['draft', 'published']).optional() },
  match: (w, f) => !f.status || w.status === f.status,
});

export const renameWebsite = updateAction({
  ...base,
  id: 'websites.rename',
  ref: 'M35.A04',
  title: 'Rename website',
  description: 'Change the name of a website (not its domain).',
  fields: { name: z.string().trim().min(1) },
  example: { websiteId: 'web_0001', name: 'OurCo main site' },
  apply: (w, { name }) => (w.name === name ? null : { name }),
  summary: (w) => `Website renamed to ${w.name}`,
});

export const addWebsitePage = updateAction({
  ...base,
  id: 'websites.addPage',
  ref: 'M35.A05',
  title: 'Add website page',
  description: 'Add a page to a website at a path, optionally showing an existing landing page.',
  fields: { title: z.string().trim().min(1), path: z.string().trim().optional(), landingPageId: z.string().optional() },
  example: { websiteId: 'web_0001', title: 'Features', path: '/features' },
  async apply(w, { title, path, landingPageId }, ctx) {
    const p = path ? `/${path.replace(/^\/+/, '')}` : `/${slugify(title)}`;
    if (w.pages.some((x) => x.path === p)) conflict(`${w.name} already has a page at ${p}`);
    if (landingPageId) await lookup(ctx, 'landingPages.get', { landingPageId });
    return { pages: [...w.pages, { id: ctx.ids.next('wpg'), title, path: p, landingPageId: landingPageId ?? null }] };
  },
  summary: (w) => `${w.name} pages: ${w.pages.map((p) => p.path).join(', ')}`,
});

export const setWebsiteHomePage = updateAction({
  ...base,
  id: 'websites.setHomePage',
  ref: 'M35.A06',
  title: 'Set website home page',
  description: 'Choose which page of the site is the home page.',
  fields: { pageId: z.string() },
  example: { websiteId: 'web_0001', pageId: 'wpg_0002' },
  apply(w, { pageId }) {
    check(w.pages.some((p) => p.id === pageId), `${w.name} has no page ${pageId}`, { pages: w.pages.map((p) => `${p.id} ${p.path}`) });
    return w.homePageId === pageId ? null : { homePageId: pageId };
  },
  summary: (w) => `${w.name} home page is ${w.pages.find((p) => p.id === w.homePageId)?.title}`,
});

export const updateSiteNavigation = updateAction({
  ...base,
  id: 'websites.updateNavigation',
  ref: 'M35.A07',
  title: 'Update site navigation',
  description: 'Replace the menu: an ordered list of items linking to a site page (pageId) or an external URL.',
  fields: { items: z.array(navItemSchema.partial({ pageId: true, url: true })).max(12) },
  example: { websiteId: 'web_0001', items: [{ label: 'Home', pageId: 'wpg_0001' }, { label: 'Pricing', pageId: 'wpg_0002' }, { label: 'Blog', url: 'https://blog.ourco.com' }] },
  apply(w, { items }) {
    const navigation = items.map((i) => {
      check(!!i.pageId !== !!i.url, `Menu item "${i.label}" needs exactly one of pageId or url`);
      check(!i.pageId || w.pages.some((p) => p.id === i.pageId), `${w.name} has no page ${i.pageId}`);
      return { label: i.label, pageId: i.pageId ?? null, url: i.url ?? null };
    });
    return { navigation };
  },
  summary: (w) => `${w.name} menu: ${w.navigation.map((n) => n.label).join(' · ')}`,
});

export const setSiteSeoDefaults = updateAction({
  ...base,
  id: 'websites.setSeoDefaults',
  ref: 'M35.A08',
  title: 'Set site SEO defaults',
  description: 'Default title, meta description and share image used by pages without their own.',
  fields: seoInput,
  example: { websiteId: 'web_0001', title: 'OurCo — CRM for small teams', description: 'Sales, marketing and support in one place.' },
  async apply(w, input, ctx) {
    if (input.imageId) await lookup(ctx, 'media.get', { assetId: input.imageId });
    return { seo: mergeSeo(w.seo, input) };
  },
  summary: (w) => `${w.name} SEO title: ${w.seo.title ?? '(none)'}`,
});

export const publishWebsite = transitionAction({
  ...base,
  id: 'websites.publish',
  ref: 'M35.A09',
  title: 'Publish website',
  description: 'Make a website live on its domain. It needs a home page.',
  risk: { external: true },
  from: ['draft'],
  to: 'published',
  example: { websiteId: 'web_0002' },
  guard: (w) => check(w.homePageId && w.pages.length, `${w.name} needs a home page`),
  extra: (_w, _i, ctx) => ({ publishedAt: now(ctx) }),
  summary: (w) => `${w.name} is live at https://${w.domain}`,
});

export const unpublishWebsite = transitionAction({
  ...base,
  id: 'websites.unpublish',
  ref: 'M35.A10',
  title: 'Unpublish website',
  description: 'Take a website offline. Its pages are kept.',
  risk: { external: true, destructive: true },
  from: ['published'],
  to: 'draft',
  example: { websiteId: 'web_0001' },
  extra: () => ({ publishedAt: null }),
  summary: (w) => `${w.name} is offline`,
});
