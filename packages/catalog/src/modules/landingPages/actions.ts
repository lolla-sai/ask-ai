import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { EMPTY_SEO, mergeSeo, seoInput } from '../../shared/content';
import { check, conflict, now, reorder, slugify } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { landingPageSchema, landingPagesOf, sectionTypeSchema, type LandingPage } from './entity';

const base = { noun: 'landing page', rows: landingPagesOf, schema: landingPageSchema, label: (p: LandingPage) => p.title, idKey: 'landingPageId' };

export const createLandingPage = defineAction({
  id: 'landingPages.create',
  ref: 'M37.A01',
  title: 'Create landing page',
  description: 'Create a draft single-purpose conversion page with a headline (and a hero section).',
  kind: 'create',
  input: z.object({ title: z.string().trim().min(1), headline: z.string().trim().min(1), subheadline: z.string().trim().optional(), slug: z.string().trim().optional() }),
  output: landingPageSchema,
  example: { title: 'Spring promo', headline: 'Get 20% off this spring' },
  handler(input, ctx) {
    const slug = slugify(input.slug ?? input.title);
    if (landingPagesOf(ctx).all().some((p) => p.slug === slug)) conflict(`A landing page already uses /${slug}`);
    const at = now(ctx);
    const p = landingPagesOf(ctx).insert({
      id: ctx.ids.next('lpg'), title: input.title, slug, headline: input.headline, subheadline: input.subheadline ?? null,
      sections: [{ id: ctx.ids.next('sec'), type: 'hero', heading: input.headline, content: input.subheadline ?? null, mediaId: null }],
      formId: null, seo: EMPTY_SEO, status: 'draft', publishedAt: null, createdAt: at, updatedAt: at,
    });
    return ok(p, `Created landing page ${p.title} (/${p.slug})`, [{ type: 'landing_page', id: p.id, op: 'create' }]);
  },
});

export const getLandingPage = getAction({ ...base, id: 'landingPages.get', ref: 'M37.A02', title: 'Get landing page', description: 'Fetch a landing page: headline, ordered sections, attached form, SEO and status.', example: 'lpg_0001' });

export const searchLandingPages = searchAction({
  ...base,
  id: 'landingPages.search',
  ref: 'M37.A03',
  title: 'Search landing pages',
  description: 'Find landing pages by title, slug or headline, status, or attached form.',
  text: (p) => [p.title, p.slug, p.headline],
  filters: { status: z.enum(['draft', 'published']).optional(), formId: z.string().optional() },
  match: (p, f) => (!f.status || p.status === f.status) && (!f.formId || p.formId === f.formId),
});

export const updateLandingPageContent = updateAction({
  ...base,
  id: 'landingPages.updateContent',
  ref: 'M37.A04',
  title: 'Update page content',
  description: "Change a landing page's title, headline or subheadline, or one section's heading/content.",
  fields: {
    title: z.string().trim().min(1).optional(),
    headline: z.string().trim().min(1).optional(),
    subheadline: z.string().trim().optional(),
    section: z.object({ sectionId: z.string(), heading: z.string().trim().optional(), content: z.string().trim().optional() }).optional(),
  },
  example: { landingPageId: 'lpg_0001', headline: 'Grow faster with OurCo' },
  apply(p, { section, ...rest }) {
    const patch: Partial<LandingPage> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    if (section) {
      check(p.sections.some((s) => s.id === section.sectionId), `${p.title} has no section ${section.sectionId}`);
      patch.sections = p.sections.map((s) => (s.id === section.sectionId ? { ...s, heading: section.heading ?? s.heading, content: section.content ?? s.content } : s));
    }
    return Object.keys(patch).length ? patch : null;
  },
  summary: (p) => `Updated ${p.title}: "${p.headline}"`,
});

export const addPageSection = updateAction({
  ...base,
  id: 'landingPages.addSection',
  ref: 'M37.A05',
  title: 'Add page section',
  description: 'Add a section (features, testimonials, pricing, FAQ, call to action, video, form) at the end or at a position.',
  fields: { type: sectionTypeSchema, heading: z.string().trim().optional(), content: z.string().trim().optional(), mediaId: z.string().optional(), position: z.number().int().min(0).optional() },
  example: { landingPageId: 'lpg_0001', type: 'testimonials', heading: 'What customers say' },
  async apply(p, { type, heading, content, mediaId, position }, ctx) {
    if (mediaId) await lookup(ctx, 'media.get', { assetId: mediaId });
    const sections = [...p.sections];
    sections.splice(position ?? sections.length, 0, { id: ctx.ids.next('sec'), type, heading: heading ?? null, content: content ?? null, mediaId: mediaId ?? null });
    return { sections };
  },
  summary: (p) => `${p.title} sections: ${p.sections.map((s) => s.type).join(' → ')}`,
});

export const reorderPageSections = updateAction({
  ...base,
  id: 'landingPages.reorderSections',
  ref: 'M37.A06',
  title: 'Reorder page sections',
  description: 'Set the order of a landing page\'s sections (every section id exactly once).',
  fields: { order: z.array(z.string()) },
  example: { landingPageId: 'lpg_0001', order: ['sec_0002', 'sec_0001', 'sec_0003'] },
  apply: (p, { order }) => ({ sections: reorder(p.sections, order, 'section') }),
  summary: (p) => `${p.title} sections: ${p.sections.map((s) => s.type).join(' → ')}`,
});

export const attachFormToPage = updateAction({
  ...base,
  id: 'landingPages.attachForm',
  ref: 'M37.A07',
  title: 'Attach form to page',
  description: 'Embed a form on a landing page so visitors can submit it (null detaches).',
  kind: 'link',
  fields: { formId: z.string().nullable() },
  example: { landingPageId: 'lpg_0001', formId: 'frm_0001' },
  async apply(p, { formId }, ctx) {
    if (p.formId === formId) return null;
    if (formId) await lookup(ctx, 'forms.get', { formId });
    return { formId };
  },
  summary: (p) => (p.formId ? `${p.title} shows form ${p.formId}` : `${p.title} has no form`),
});

export const setPageSeo = updateAction({
  ...base,
  id: 'landingPages.setSeo',
  ref: 'M37.A08',
  title: 'Set page SEO metadata',
  description: 'Set the page title, meta description, share image and indexing of a landing page.',
  fields: seoInput,
  example: { landingPageId: 'lpg_0001', title: 'Free trial — OurCo', description: 'Start your 14-day free trial.' },
  async apply(p, input, ctx) {
    if (input.imageId) await lookup(ctx, 'media.get', { assetId: input.imageId });
    return { seo: mergeSeo(p.seo, input) };
  },
  summary: (p) => `${p.title} SEO title: ${p.seo.title ?? '(none)'}`,
});

export const publishLandingPage = transitionAction({
  ...base,
  id: 'landingPages.publish',
  ref: 'M37.A09',
  title: 'Publish landing page',
  description: 'Make a landing page live. If it has a form, the form must be published.',
  risk: { external: true },
  from: ['draft'],
  to: 'published',
  example: { landingPageId: 'lpg_0001' },
  async guard(p, _i, ctx) {
    if (!p.formId) return;
    const form = await lookup(ctx, 'forms.get', { formId: p.formId });
    check(form.status === 'published', `Form ${String(form.name)} on this page is a draft; publish it first`);
  },
  extra: (_p, _i, ctx) => ({ publishedAt: now(ctx) }),
  summary: (p) => `${p.title} is live at /${p.slug}`,
});

export const unpublishLandingPage = transitionAction({
  ...base,
  id: 'landingPages.unpublish',
  ref: 'M37.A10',
  title: 'Unpublish landing page',
  description: 'Take a landing page offline. Funnels using it will show a missing page.',
  risk: { external: true, destructive: true },
  from: ['published'],
  to: 'draft',
  example: { landingPageId: 'lpg_0002' },
  extra: () => ({ publishedAt: null }),
  summary: (p) => `${p.title} is offline`,
});
