import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { campaignsOf, emptyStats } from './entity';

/** cpg_0001 Facebook Winter Promo (active, source of three leads), cpg_0002 Monthly newsletter (draft, ready to launch), cpg_0003 Black Friday (paused). */
export function seedCampaigns(ctx: ActionContext) {
  const at = daysFromNow(ctx, -14);
  const base = { steps: [], startAt: null, launchedAt: null, recipientIds: [], stats: emptyStats, createdAt: at, updatedAt: at };
  campaignsOf(ctx).insert({
    ...base, id: ctx.ids.next('cpg'), name: 'Facebook Winter Promo', status: 'active', launchedAt: daysFromNow(ctx, -12),
    audience: { type: 'tag', smartListId: null, tag: 'Newsletter', contactIds: [] },
    steps: [{ id: ctx.ids.next('cps'), channel: 'email', templateId: 'tpl_0003', delayDays: 0 }],
    recipientIds: ['con_0001', 'con_0002', 'con_0005'],
    stats: { recipients: 3, skipped: 0, sent: 3, delivered: 3, opened: 2, clicked: 1, replied: 1 },
  });
  campaignsOf(ctx).insert({
    ...base, id: ctx.ids.next('cpg'), name: 'Monthly newsletter', status: 'draft',
    audience: { type: 'smart_list', smartListId: 'sml_0003', tag: null, contactIds: [] },
    steps: [{ id: ctx.ids.next('cps'), channel: 'email', templateId: 'tpl_0003', delayDays: 0 }],
  });
  campaignsOf(ctx).insert({
    ...base, id: ctx.ids.next('cpg'), name: 'Black Friday', status: 'paused', launchedAt: daysFromNow(ctx, -25),
    audience: { type: 'smart_list', smartListId: 'sml_0001', tag: null, contactIds: [] },
    steps: [{ id: ctx.ids.next('cps'), channel: 'email', templateId: 'tpl_0003', delayDays: 0 }],
    recipientIds: ['con_0001', 'con_0010'], stats: { recipients: 2, skipped: 0, sent: 2, delivered: 2, opened: 1, clicked: 0, replied: 0 },
  });
}
