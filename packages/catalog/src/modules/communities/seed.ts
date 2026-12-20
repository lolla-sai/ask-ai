import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { communitiesOf, membersOf, postsOf } from './entity';

/**
 * cmy_0001 Customer community (members_only; chn_0001 general, chn_0002 tips): Sarah Chen, Sarah Patel members.
 * Posts: cpo_0001 question, cpo_0002 reply, cpo_0003 spam (reported 3×). cmy_0002 Open forum (public).
 */
export function seedCommunities(ctx: ActionContext) {
  const at = daysFromNow(ctx, -60);
  communitiesOf(ctx).insert({ id: ctx.ids.next('cmy'), name: 'Customer community', description: 'For Pro members', guidelines: 'Be kind.', visibility: 'members_only', createdAt: at, updatedAt: at,
    channels: [{ id: ctx.ids.next('chn'), name: 'general', description: null }, { id: ctx.ids.next('chn'), name: 'tips', description: 'Share tips' }] });
  communitiesOf(ctx).insert({ id: ctx.ids.next('cmy'), name: 'Open forum', description: null, guidelines: null, visibility: 'public', channels: [{ id: ctx.ids.next('chn'), name: 'general', description: null }], createdAt: at, updatedAt: at });
  for (const contactId of ['con_0001', 'con_0002']) membersOf(ctx).insert({ id: ctx.ids.next('cmm'), communityId: 'cmy_0001', contactId, role: 'member', status: 'active', joinedAt: at, leftAt: null });
  const post = (parentId: string | null, authorContactId: string, title: string | null, body: string, reportCount: number, day: number) =>
    postsOf(ctx).insert({ id: ctx.ids.next('cpo'), communityId: 'cmy_0001', channelId: 'chn_0001', parentId, authorContactId, authorUserId: null, title, body, pinned: false, reportCount, status: 'visible', removedReason: null, createdAt: daysFromNow(ctx, day) });
  post(null, 'con_0001', 'How do you tag VIPs automatically?', 'Looking for a workflow tip.', 0, -3);
  post('cpo_0001', 'con_0002', null, 'We use a trigger on deal value.', 0, -2);
  post(null, 'con_0002', 'Cheap followers!!!', 'Click here…', 3, -1);
}
