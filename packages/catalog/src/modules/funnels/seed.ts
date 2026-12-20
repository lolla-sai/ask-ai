import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { funnelsOf } from './entity';

/**
 * fnl_0001 Webinar funnel (published: fst_0001 Signup → lpg_0002, fst_0002 Thanks → lpg_0003, fst_0003 Replay offer)
 * fnl_0002 Trial funnel (draft, step fst_0004 without a page) · fnl_0003 Lead magnet (draft, ready to publish).
 */
export function seedFunnels(ctx: ActionContext) {
  const at = daysFromNow(ctx, -45);
  const step = (name: string, type: 'optin' | 'thank_you' | 'sales', landingPageId: string | null) => ({ id: ctx.ids.next('fst'), name, type, landingPageId });
  funnelsOf(ctx).insert({ id: ctx.ids.next('fnl'), name: 'Webinar funnel', steps: [step('Signup', 'optin', 'lpg_0002'), step('Thanks', 'thank_you', 'lpg_0003'), step('Replay offer', 'sales', 'lpg_0003')], goal: { type: 'form_submission', targetId: 'frm_0001' }, status: 'published', publishedAt: at, createdAt: at, updatedAt: at });
  funnelsOf(ctx).insert({ id: ctx.ids.next('fnl'), name: 'Trial funnel', steps: [step('Trial signup', 'optin', null)], goal: null, status: 'draft', publishedAt: null, createdAt: at, updatedAt: at });
  funnelsOf(ctx).insert({ id: ctx.ids.next('fnl'), name: 'Lead magnet', steps: [step('Download', 'optin', 'lpg_0002'), step('Thanks', 'thank_you', 'lpg_0003')], goal: { type: 'form_submission', targetId: 'frm_0001' }, status: 'draft', publishedAt: null, createdAt: at, updatedAt: at });
}
