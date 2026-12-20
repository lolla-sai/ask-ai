import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { grantsOf, plansOf } from './entity';

/** mpl_0001 Pro members (onboarding course + Customer community) · mpl_0002 Basic (course only). Sarah Chen and Ravi are Pro; Maria's Basic expired. */
export function seedMemberships(ctx: ActionContext) {
  const at = daysFromNow(ctx, -120);
  plansOf(ctx).insert({ id: ctx.ids.next('mpl'), name: 'Pro members', description: 'Courses and community', priceId: 'prc_0003', status: 'active', createdAt: at, updatedAt: at,
    entitlements: [{ type: 'course', resourceId: 'crs_0001', label: 'Customer onboarding' }, { type: 'community', resourceId: 'cmy_0001', label: 'Customer community' }] });
  plansOf(ctx).insert({ id: ctx.ids.next('mpl'), name: 'Basic', description: null, priceId: null, status: 'active', createdAt: at, updatedAt: at, entitlements: [{ type: 'course', resourceId: 'crs_0001', label: 'Customer onboarding' }] });
  const grant = (planId: string, contactId: string, expires: number | null) =>
    grantsOf(ctx).insert({ id: ctx.ids.next('mgr'), planId, contactId, status: 'active', grantedAt: at, expiresAt: expires === null ? null : daysFromNow(ctx, expires), revokedAt: null, revokeReason: null });
  grant('mpl_0001', 'con_0001', null);
  grant('mpl_0001', 'con_0008', 20);
  grant('mpl_0002', 'con_0009', -5);
}
