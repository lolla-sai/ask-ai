import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, hashNumber, mustGet, now, reorder } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { funnelSchema, funnelsOf, goalSchema, stepTypeSchema, type Funnel } from './entity';

const base = { noun: 'funnel', rows: funnelsOf, schema: funnelSchema, label: (f: Funnel) => f.name, idKey: 'funnelId' };
const stepsText = (f: Funnel) => f.steps.map((s) => s.name).join(' → ') || '(no steps)';
const GOAL_LOOKUP = { form_submission: ['forms.get', 'formId'], purchase: ['products.get', 'productId'], booking: ['calendars.get', 'calendarId'], event_registration: ['events.get', 'eventId'] } as const;

export const createFunnel = defineAction({
  id: 'funnels.create',
  ref: 'M36.A01',
  title: 'Create funnel',
  description: 'Create a draft funnel (an ordered journey of pages toward a conversion), optionally with named steps.',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), steps: z.array(z.object({ name: z.string().trim().min(1), type: stepTypeSchema })).default([]) }),
  output: funnelSchema,
  example: { name: 'Free trial funnel', steps: [{ name: 'Trial signup', type: 'optin' }, { name: 'Thanks', type: 'thank_you' }] },
  handler({ name, steps }, ctx) {
    const at = now(ctx);
    const f = funnelsOf(ctx).insert({ id: ctx.ids.next('fnl'), name, steps: steps.map((s) => ({ id: ctx.ids.next('fst'), ...s, landingPageId: null })), goal: null, status: 'draft', publishedAt: null, createdAt: at, updatedAt: at });
    return ok(f, `Created funnel ${f.name}: ${stepsText(f)}`, [{ type: 'funnel', id: f.id, op: 'create' }]);
  },
});

export const getFunnel = getAction({ ...base, id: 'funnels.get', ref: 'M36.A02', title: 'Get funnel definition', description: 'Fetch a funnel: ordered steps with their landing pages, conversion goal and status.', example: 'fnl_0001' });

export const listFunnels = searchAction({
  ...base,
  id: 'funnels.list',
  ref: 'M36.A03',
  title: 'List funnels',
  description: 'List funnels by name or status, or those using a landing page.',
  text: (f) => [f.name, ...f.steps.map((s) => s.name)],
  filters: { status: z.enum(['draft', 'published']).optional(), landingPageId: z.string().optional() },
  match: (f, i) => (!i.status || f.status === i.status) && (!i.landingPageId || f.steps.some((s) => s.landingPageId === i.landingPageId)),
});

export const addFunnelStep = updateAction({
  ...base,
  id: 'funnels.addStep',
  ref: 'M36.A04',
  title: 'Add funnel step',
  description: 'Add a step (opt-in, sales, checkout, upsell, webinar, thank-you) at the end or at a position.',
  fields: { name: z.string().trim().min(1), type: stepTypeSchema, landingPageId: z.string().optional(), position: z.number().int().min(0).optional() },
  example: { funnelId: 'fnl_0001', name: 'Upsell', type: 'upsell', position: 2 },
  async apply(f, { name, type, landingPageId, position }, ctx) {
    if (landingPageId) await lookup(ctx, 'landingPages.get', { landingPageId });
    const steps = [...f.steps];
    steps.splice(position ?? steps.length, 0, { id: ctx.ids.next('fst'), name, type, landingPageId: landingPageId ?? null });
    return { steps };
  },
  summary: (f) => `${f.name}: ${stepsText(f)}`,
});

export const reorderFunnelSteps = updateAction({
  ...base,
  id: 'funnels.reorderSteps',
  ref: 'M36.A05',
  title: 'Reorder funnel steps',
  description: 'Set the order of a funnel\'s steps (every step id exactly once).',
  fields: { order: z.array(z.string()) },
  example: { funnelId: 'fnl_0001', order: ['fst_0002', 'fst_0001', 'fst_0003'] },
  apply: (f, { order }) => ({ steps: reorder(f.steps, order, 'step') }),
  summary: (f) => `${f.name}: ${stepsText(f)}`,
});

export const removeFunnelStep = updateAction({
  ...base,
  id: 'funnels.removeStep',
  ref: 'M36.A06',
  title: 'Remove funnel step',
  description: 'Delete a step from a funnel. A published funnel must keep at least one step.',
  risk: { destructive: true },
  fields: { stepId: z.string() },
  example: { funnelId: 'fnl_0001', stepId: 'fst_0002' },
  apply(f, { stepId }) {
    check(f.steps.some((s) => s.id === stepId), `${f.name} has no step ${stepId}`, { steps: f.steps.map((s) => `${s.id} ${s.name}`) });
    check(f.status === 'draft' || f.steps.length > 1, `${f.name} is published and needs at least one step`);
    return { steps: f.steps.filter((s) => s.id !== stepId) };
  },
  summary: (f) => `${f.name}: ${stepsText(f)}`,
});

export const linkLandingPageToStep = updateAction({
  ...base,
  id: 'funnels.linkLandingPage',
  ref: 'M36.A07',
  title: 'Link landing page to step',
  description: 'Choose which landing page a funnel step shows.',
  kind: 'link',
  fields: { stepId: z.string(), landingPageId: z.string() },
  example: { funnelId: 'fnl_0002', stepId: 'fst_0004', landingPageId: 'lpg_0001' },
  async apply(f, { stepId, landingPageId }, ctx) {
    check(f.steps.some((s) => s.id === stepId), `${f.name} has no step ${stepId}`);
    await lookup(ctx, 'landingPages.get', { landingPageId });
    return { steps: f.steps.map((s) => (s.id === stepId ? { ...s, landingPageId } : s)) };
  },
  summary: (f) => `${f.name}: ${f.steps.map((s) => `${s.name}=${s.landingPageId ?? '?'}`).join(', ')}`,
});

export const setFunnelGoal = updateAction({
  ...base,
  id: 'funnels.setGoal',
  ref: 'M36.A08',
  title: 'Set funnel conversion goal',
  description: 'What counts as a conversion: a form submission, purchase of a product, a booking on a calendar, or an event registration.',
  fields: { goal: goalSchema },
  example: { funnelId: 'fnl_0002', goal: { type: 'form_submission', targetId: 'frm_0001' } },
  async apply(_f, { goal }, ctx) {
    if (goal.targetId) {
      const [action, key] = GOAL_LOOKUP[goal.type];
      await lookup(ctx, action, { [key]: goal.targetId });
    }
    return { goal };
  },
  summary: (f) => `${f.name} goal: ${f.goal?.type}${f.goal?.targetId ? ` (${f.goal.targetId})` : ''}`,
});

export const publishFunnel = transitionAction({
  ...base,
  id: 'funnels.publish',
  ref: 'M36.A09',
  title: 'Publish funnel',
  description: 'Make a funnel live. Every step needs a published landing page, and a goal must be set.',
  risk: { external: true },
  from: ['draft'],
  to: 'published',
  example: { funnelId: 'fnl_0003' },
  async guard(f, _i, ctx) {
    check(f.steps.length, `${f.name} has no steps`);
    check(f.goal, `${f.name} has no conversion goal; use funnels.setGoal`);
    for (const s of f.steps) {
      check(s.landingPageId, `Step ${s.name} has no landing page`);
      const page = await lookup(ctx, 'landingPages.get', { landingPageId: s.landingPageId });
      check(page.status === 'published', `Landing page ${String(page.title)} (step ${s.name}) is not published`);
    }
  },
  extra: (_f, _i, ctx) => ({ publishedAt: now(ctx) }),
  summary: (f) => `${f.name} is live: ${stepsText(f)}`,
});

export const funnelMetrics = defineAction({
  id: 'funnels.metrics',
  ref: 'M36.A10',
  title: 'Get funnel conversion metrics',
  description: 'Visitors per step, step-to-step drop-off and overall conversion rate over the last N days (simulated, deterministic).',
  kind: 'read',
  input: z.object({ funnelId: z.string(), days: z.number().int().min(1).max(365).default(30) }),
  output: z.object({
    funnelId: z.string(), days: z.number().int(),
    steps: z.array(z.object({ stepId: z.string(), name: z.string(), visitors: z.number().int(), conversionFromPrevious: z.number() })),
    conversions: z.number().int(), conversionRate: z.number(),
  }),
  example: { funnelId: 'fnl_0001', days: 30 },
  handler({ funnelId, days }, ctx) {
    const f = mustGet(funnelsOf(ctx), funnelId, 'funnel');
    if (f.status !== 'published' || !f.steps.length) return ok({ funnelId, days, steps: [], conversions: 0, conversionRate: 0 }, `${f.name} is not live; no traffic`);
    let visitors = Math.round((200 + hashNumber(f.id, 800)) * (days / 30));
    const first = visitors;
    const steps = f.steps.map((s, i) => {
      const prev = visitors;
      if (i > 0) visitors = Math.round(prev * (0.25 + hashNumber(`${f.id}${s.id}`, 50) / 100));
      return { stepId: s.id, name: s.name, visitors, conversionFromPrevious: i === 0 ? 1 : Math.round((visitors / prev) * 1000) / 1000 };
    });
    const conversions = Math.round(visitors * (0.4 + hashNumber(`${f.id}goal`, 40) / 100));
    const rate = Math.round((conversions / first) * 1000) / 10;
    return ok({ funnelId, days, steps, conversions, conversionRate: rate }, `${f.name}, last ${days} days: ${steps.map((s) => `${s.name} ${s.visitors}`).join(' → ')}; ${conversions} conversions (${rate}%)`);
  },
});
