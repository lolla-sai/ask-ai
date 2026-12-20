import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, updateAction } from '../../shared/actions';
import { check, conflict, dateInput, mustGet, now } from '../../shared/kit';
import { activeContact, lookup } from '../../shared/refs';
import { entitlementSchema, grantSchema, grantsOf, planSchema, plansOf, type Grant, type Plan } from './entity';

const base = { noun: 'membership plan', rows: plansOf, schema: planSchema, label: (p: Plan) => p.name, idKey: 'planId' };
const LOOKUP = { course: ['courses.get', 'courseId', 'title'], community: ['communities.get', 'communityId', 'name'] } as const;
const activeGrant = (ctx: ActionContext, g: Grant) => g.status === 'active' && (!g.expiresAt || g.expiresAt > now(ctx));

export const createMembershipPlan = defineAction({
  id: 'memberships.createPlan',
  ref: 'M44.A01',
  title: 'Create membership plan',
  description: 'Create an access package (e.g. "Pro members") that can include courses and communities, optionally sold at a price.',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), description: z.string().trim().optional(), priceId: z.string().optional() }),
  output: planSchema,
  example: { name: 'VIP members', description: 'All courses plus the community', priceId: 'prc_0003' },
  async handler(input, ctx) {
    if (plansOf(ctx).all().some((p) => p.name.toLowerCase() === input.name.toLowerCase())) conflict(`A plan named ${input.name} already exists`);
    if (input.priceId) await lookup(ctx, 'prices.get', { priceId: input.priceId });
    const at = now(ctx);
    const p = plansOf(ctx).insert({ id: ctx.ids.next('mpl'), name: input.name, description: input.description ?? null, entitlements: [], priceId: input.priceId ?? null, status: 'active', createdAt: at, updatedAt: at });
    return ok(p, `Created membership plan ${p.name}`, [{ type: 'membership_plan', id: p.id, op: 'create' }]);
  },
});

export const getMembershipPlan = getAction({ ...base, id: 'memberships.getPlan', ref: 'M44.A02', title: 'Get membership plan', description: 'Fetch a membership plan with the courses and communities it includes.', example: 'mpl_0001' });

export const listMembershipPlans = searchAction({
  ...base,
  id: 'memberships.listPlans',
  ref: 'M44.A03',
  title: 'List membership plans',
  description: 'List membership plans, optionally those including a course or community.',
  text: (p) => [p.name, p.description],
  filters: { status: z.enum(['active', 'archived']).optional(), resourceId: z.string().optional() },
  match: (p, f) => (!f.status || p.status === f.status) && (!f.resourceId || p.entitlements.some((e) => e.resourceId === f.resourceId)),
});

export const updatePlanDescription = updateAction({
  ...base,
  id: 'memberships.updateDescription',
  ref: 'M44.A04',
  title: 'Update plan description',
  description: "Change a membership plan's description.",
  fields: { description: z.string().trim() },
  example: { planId: 'mpl_0001', description: 'Every course, live Q&As and the members community.' },
  apply: (p, { description }) => (p.description === description ? null : { description }),
  summary: (p) => `${p.name}: ${p.description}`,
});

export const addPlanEntitlement = updateAction({
  ...base,
  id: 'memberships.addEntitlement',
  ref: 'M44.A05',
  title: 'Add plan entitlement',
  description: 'Include a course or community in a membership plan. Existing members get access right away.',
  kind: 'link',
  fields: { type: z.enum(['course', 'community']), resourceId: z.string() },
  example: { planId: 'mpl_0001', type: 'course', resourceId: 'crs_0002' },
  async apply(p, { type, resourceId }, ctx) {
    if (p.entitlements.some((e) => e.resourceId === resourceId)) return null;
    const [action, key, field] = LOOKUP[type];
    const r = await lookup(ctx, action, { [key]: resourceId });
    return { entitlements: [...p.entitlements, { type, resourceId, label: String(r[field]) }] };
  },
  summary: (p) => `${p.name} includes: ${p.entitlements.map((e) => e.label).join(', ')}`,
});

export const removePlanEntitlement = updateAction({
  ...base,
  id: 'memberships.removeEntitlement',
  ref: 'M44.A06',
  title: 'Remove plan entitlement',
  description: 'Stop a membership plan from including a course or community. Members lose that access (enrollments already made are kept).',
  kind: 'link',
  risk: { destructive: true },
  fields: { resourceId: z.string() },
  example: { planId: 'mpl_0001', resourceId: 'cmy_0001' },
  apply: (p, { resourceId }) => (p.entitlements.some((e) => e.resourceId === resourceId) ? { entitlements: p.entitlements.filter((e) => e.resourceId !== resourceId) } : null),
  summary: (p) => `${p.name} includes: ${p.entitlements.map((e) => e.label).join(', ') || 'nothing'}`,
});

export const grantMembership = defineAction({
  id: 'memberships.grant',
  ref: 'M44.A07',
  title: 'Grant membership to contact',
  description: 'Give a contact a membership plan (optionally until a date). Access is checked with memberships.checkAccess.',
  kind: 'create',
  input: z.object({ planId: z.string(), contactId: z.string(), expiresAt: dateInput.optional() }),
  output: grantSchema,
  example: { planId: 'mpl_0001', contactId: 'con_0004' },
  async handler({ planId, contactId, expiresAt }, ctx) {
    const plan = mustGet(plansOf(ctx), planId, 'membership plan');
    check(plan.status === 'active', `${plan.name} is archived`);
    const contact = await activeContact(ctx, contactId);
    const existing = grantsOf(ctx).all().find((g) => g.planId === planId && g.contactId === contactId && activeGrant(ctx, g));
    if (existing) conflict(`${contact.name} already has ${plan.name} (${existing.id})`);
    const g = grantsOf(ctx).insert({ id: ctx.ids.next('mgr'), planId, contactId, status: 'active', grantedAt: now(ctx), expiresAt: expiresAt ?? null, revokedAt: null, revokeReason: null });
    return ok(g, `${contact.name} is now a ${plan.name} member${expiresAt ? ` until ${expiresAt.slice(0, 10)}` : ''}`, [{ type: 'membership_grant', id: g.id, op: 'create' }]);
  },
});

export const setMembershipExpiry = defineAction({
  id: 'memberships.setExpiry',
  ref: 'M44.A08',
  title: 'Set membership expiry',
  description: "Set or extend when a contact's membership ends (null = never).",
  kind: 'update',
  input: z.object({ grantId: z.string(), expiresAt: dateInput.nullable() }),
  output: grantSchema,
  example: { grantId: 'mgr_0002', expiresAt: '2027-12-31' },
  handler({ grantId, expiresAt }, ctx) {
    const g = mustGet(grantsOf(ctx), grantId, 'membership');
    check(g.status === 'active', `${g.id} is revoked`);
    const next = grantsOf(ctx).update(g.id, { expiresAt });
    return ok(next, `${g.id} ${expiresAt ? `expires ${expiresAt.slice(0, 10)}` : 'never expires'}`, [{ type: 'membership_grant', id: g.id, op: 'update' }]);
  },
});

export const revokeMembership = defineAction({
  id: 'memberships.revoke',
  ref: 'M44.A09',
  title: 'Revoke membership',
  description: "End a contact's membership now. Give grantId, or contactId + planId.",
  kind: 'transition',
  risk: { destructive: true },
  input: z.object({ grantId: z.string().optional(), contactId: z.string().optional(), planId: z.string().optional(), reason: z.string().trim().optional() }),
  output: grantSchema,
  example: { contactId: 'con_0001', planId: 'mpl_0001', reason: 'Cancelled subscription' },
  handler(input, ctx) {
    const g = input.grantId ? mustGet(grantsOf(ctx), input.grantId, 'membership') : grantsOf(ctx).all().find((x) => x.contactId === input.contactId && x.planId === input.planId && x.status === 'active');
    check(g, `${input.contactId} has no active ${input.planId} membership`);
    if (g.status === 'revoked') return ok(g, `${g.id} was already revoked`);
    const next = grantsOf(ctx).update(g.id, { status: 'revoked', revokedAt: now(ctx), revokeReason: input.reason ?? null });
    return ok(next, `Revoked ${g.contactId}'s ${g.planId} membership`, [{ type: 'membership_grant', id: g.id, op: 'update' }]);
  },
});

export const checkMemberAccess = defineAction({
  id: 'memberships.checkAccess',
  ref: 'M44.A10',
  title: 'Check member access',
  description: 'Whether a contact can access a course or community through an active membership, and which plan grants it. Without resourceId, lists everything they can access.',
  kind: 'read',
  input: z.object({ contactId: z.string(), resourceId: z.string().optional() }),
  output: z.object({ contactId: z.string(), hasAccess: z.boolean(), via: z.array(z.object({ grantId: z.string(), planId: z.string(), planName: z.string(), expiresAt: z.string().nullable() })), entitlements: z.array(entitlementSchema) }),
  example: { contactId: 'con_0001', resourceId: 'cmy_0001' },
  handler({ contactId, resourceId }, ctx) {
    const grants = grantsOf(ctx).all().filter((g) => g.contactId === contactId && activeGrant(ctx, g));
    const plans = grants.map((g) => ({ g, p: plansOf(ctx).get(g.planId)! })).filter(({ p }) => p && p.status === 'active');
    const matching = plans.filter(({ p }) => !resourceId || p.entitlements.some((e) => e.resourceId === resourceId));
    const entitlements = plans.flatMap(({ p }) => p.entitlements).filter((e, i, all) => all.findIndex((x) => x.resourceId === e.resourceId) === i);
    const hasAccess = resourceId ? matching.length > 0 : entitlements.length > 0;
    return ok(
      { contactId, hasAccess, via: matching.map(({ g, p }) => ({ grantId: g.id, planId: p.id, planName: p.name, expiresAt: g.expiresAt })), entitlements },
      resourceId ? (hasAccess ? `${contactId} can access ${resourceId} via ${matching.map(({ p }) => p.name).join(', ')}` : `${contactId} has no membership that includes ${resourceId}`) : `${contactId} can access: ${entitlements.map((e) => e.label).join(', ') || 'nothing'}`,
    );
  },
});
