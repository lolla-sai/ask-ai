import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { updateAction } from '../../shared/actions';
import { check, conflict, mustGet, now, slugify } from '../../shared/kit';
import { activeContact, lookup } from '../../shared/refs';
import { communitySchema, communitiesOf, memberSchema, membersOf, postSchema, postsOf, type Community } from './entity';

const base = { noun: 'community', rows: communitiesOf, schema: communitySchema, label: (c: Community) => c.name, idKey: 'communityId' };
const membership = (ctx: ActionContext, communityId: string, contactId: string) => membersOf(ctx).all().find((m) => m.communityId === communityId && m.contactId === contactId && m.status === 'active');
const author = z.object({ contactId: z.string().optional().describe('Post as this member'), asStaff: z.boolean().default(false).describe('Post as you (staff) instead of a member') });

async function resolveAuthor(ctx: ActionContext, c: Community, input: { contactId?: string; asStaff: boolean }) {
  if (input.asStaff || !input.contactId) return { authorContactId: null, authorUserId: ctx.actor.id };
  const contact = await activeContact(ctx, input.contactId);
  check(membership(ctx, c.id, contact.id), `${contact.name} is not a member of ${c.name}; join first`);
  return { authorContactId: contact.id, authorUserId: null };
}

export const createCommunity = defineAction({
  id: 'communities.create',
  ref: 'M43.A01',
  title: 'Create community',
  description: 'Create a discussion space with a General channel. members_only communities require a membership plan that includes them.',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), description: z.string().trim().optional(), visibility: z.enum(['public', 'members_only']).default('public') }),
  output: communitySchema,
  example: { name: 'Agency partners', visibility: 'members_only' },
  handler(input, ctx) {
    if (communitiesOf(ctx).all().some((c) => c.name.toLowerCase() === input.name.toLowerCase())) conflict(`A community named ${input.name} already exists`);
    const at = now(ctx);
    const c = communitiesOf(ctx).insert({ id: ctx.ids.next('cmy'), name: input.name, description: input.description ?? null, guidelines: null, visibility: input.visibility, channels: [{ id: ctx.ids.next('chn'), name: 'general', description: null }], createdAt: at, updatedAt: at });
    return ok(c, `Created community ${c.name} (${c.visibility})`, [{ type: 'community', id: c.id, op: 'create' }]);
  },
});

export const getCommunity = defineAction({
  id: 'communities.get',
  ref: 'M43.A02',
  title: 'Get community details',
  description: 'Fetch a community: channels, guidelines, visibility, member count, and recent and reported posts.',
  kind: 'read',
  input: z.object({ communityId: z.string() }),
  output: communitySchema.extend({ memberCount: z.number().int(), recentPosts: z.array(postSchema), reportedPosts: z.array(postSchema) }),
  example: { communityId: 'cmy_0001' },
  handler({ communityId }, ctx) {
    const c = mustGet(communitiesOf(ctx), communityId, 'community');
    const memberCount = membersOf(ctx).all().filter((m) => m.communityId === c.id && m.status === 'active').length;
    const posts = postsOf(ctx).all().filter((p) => p.communityId === c.id && p.status === 'visible');
    const recentPosts = posts.filter((p) => !p.parentId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
    const reportedPosts = posts.filter((p) => p.reportCount > 0);
    return ok({ ...c, memberCount, recentPosts, reportedPosts }, `${c.name}: ${memberCount} members, ${c.channels.length} channels, ${reportedPosts.length} reported posts`);
  },
});

export const updateCommunityGuidelines = updateAction({
  ...base,
  id: 'communities.updateGuidelines',
  ref: 'M43.A03',
  title: 'Update community guidelines',
  description: 'Set the code of conduct shown to members.',
  fields: { guidelines: z.string().trim().min(1) },
  example: { communityId: 'cmy_0001', guidelines: 'Be kind. No spam or self-promotion. Keep it on topic.' },
  apply: (c, { guidelines }) => (c.guidelines === guidelines ? null : { guidelines }),
  summary: (c) => `${c.name} guidelines updated`,
});

export const createChannel = updateAction({
  ...base,
  id: 'communities.createChannel',
  ref: 'M43.A04',
  title: 'Create discussion channel',
  description: 'Add a topic channel to a community.',
  fields: { name: z.string().trim().min(1), description: z.string().trim().optional() },
  example: { communityId: 'cmy_0001', name: 'Feature requests' },
  apply(c, { name, description }, ctx) {
    const slug = slugify(name);
    if (c.channels.some((x) => x.name === slug)) conflict(`${c.name} already has #${slug}`);
    return { channels: [...c.channels, { id: ctx.ids.next('chn'), name: slug, description: description ?? null }] };
  },
  summary: (c) => `${c.name} channels: ${c.channels.map((x) => `#${x.name}`).join(', ')}`,
});

export const joinCommunity = defineAction({
  id: 'communities.join',
  ref: 'M43.A05',
  title: 'Join community',
  description: 'Add a contact as a member. members_only communities check memberships.checkAccess first.',
  kind: 'create',
  input: z.object({ communityId: z.string(), contactId: z.string(), role: z.enum(['member', 'moderator']).default('member') }),
  output: memberSchema,
  example: { communityId: 'cmy_0001', contactId: 'con_0008' },
  async handler({ communityId, contactId, role }, ctx) {
    const c = mustGet(communitiesOf(ctx), communityId, 'community');
    const contact = await activeContact(ctx, contactId);
    const existing = membership(ctx, c.id, contact.id);
    if (existing) return ok(existing, `${contact.name} is already a member of ${c.name}`);
    if (c.visibility === 'members_only') {
      const access = await lookup(ctx, 'memberships.checkAccess', { contactId, resourceId: c.id });
      check(access.hasAccess, `${c.name} is members-only and ${contact.name} has no membership that includes it`);
    }
    const m = membersOf(ctx).insert({ id: ctx.ids.next('cmm'), communityId: c.id, contactId: contact.id, role, status: 'active', joinedAt: now(ctx), leftAt: null });
    return ok(m, `${contact.name} joined ${c.name}`, [{ type: 'community_member', id: m.id, op: 'create' }]);
  },
});

export const leaveCommunity = defineAction({
  id: 'communities.leave',
  ref: 'M43.A06',
  title: 'Leave community',
  description: 'Remove a contact from a community. Their posts stay.',
  kind: 'transition',
  input: z.object({ communityId: z.string(), contactId: z.string() }),
  output: memberSchema,
  example: { communityId: 'cmy_0001', contactId: 'con_0002' },
  handler({ communityId, contactId }, ctx) {
    const c = mustGet(communitiesOf(ctx), communityId, 'community');
    const m = membership(ctx, c.id, contactId);
    check(m, `${contactId} is not a member of ${c.name}`);
    const next = membersOf(ctx).update(m.id, { status: 'left', leftAt: now(ctx) });
    return ok(next, `${contactId} left ${c.name}`, [{ type: 'community_member', id: m.id, op: 'update' }]);
  },
});

export const createCommunityPost = defineAction({
  id: 'communities.createPost',
  ref: 'M43.A07',
  title: 'Create community post',
  description: 'Start a discussion in a channel, as a member (contactId) or as staff (you).',
  kind: 'create',
  input: z.object({ communityId: z.string(), channelId: z.string().optional().describe('Default: the first channel'), title: z.string().trim().min(1), body: z.string().trim().min(1), ...author.shape }),
  output: postSchema,
  example: { communityId: 'cmy_0001', title: 'Office hours this Friday', body: 'Bring your automation questions!', asStaff: true },
  async handler(input, ctx) {
    const c = mustGet(communitiesOf(ctx), input.communityId, 'community');
    const channelId = input.channelId ?? c.channels[0]?.id;
    check(channelId && c.channels.some((x) => x.id === channelId), `${c.name} has no channel ${input.channelId}`, { channels: c.channels });
    const who = await resolveAuthor(ctx, c, input);
    const p = postsOf(ctx).insert({ id: ctx.ids.next('cpo'), communityId: c.id, channelId, parentId: null, ...who, title: input.title, body: input.body, pinned: false, reportCount: 0, status: 'visible', removedReason: null, createdAt: now(ctx) });
    return ok(p, `Posted "${p.title}" in ${c.name}`, [{ type: 'community_post', id: p.id, op: 'create' }]);
  },
});

export const replyToPost = defineAction({
  id: 'communities.reply',
  ref: 'M43.A08',
  title: 'Reply to community post',
  description: 'Reply to a post, as a member (contactId) or as staff (you).',
  kind: 'create',
  input: z.object({ postId: z.string(), body: z.string().trim().min(1), ...author.shape }),
  output: postSchema,
  example: { postId: 'cpo_0001', body: 'Great question — here is how we do it…', asStaff: true },
  async handler(input, ctx) {
    const parent = mustGet(postsOf(ctx), input.postId, 'post');
    check(parent.status === 'visible', 'That post was removed');
    const root = parent.parentId ? mustGet(postsOf(ctx), parent.parentId, 'post') : parent;
    const c = mustGet(communitiesOf(ctx), root.communityId, 'community');
    const who = await resolveAuthor(ctx, c, input);
    const p = postsOf(ctx).insert({ id: ctx.ids.next('cpo'), communityId: c.id, channelId: root.channelId, parentId: root.id, ...who, title: null, body: input.body, pinned: false, reportCount: 0, status: 'visible', removedReason: null, createdAt: now(ctx) });
    return ok(p, `Replied to "${root.title}"`, [{ type: 'community_post', id: p.id, op: 'create' }]);
  },
});

export const pinPost = defineAction({
  id: 'communities.pinPost',
  ref: 'M43.A09',
  title: 'Pin community post',
  description: 'Pin (or unpin) a top-level post to the top of its channel.',
  kind: 'update',
  input: z.object({ postId: z.string(), pinned: z.boolean().default(true) }),
  output: postSchema,
  example: { postId: 'cpo_0001' },
  handler({ postId, pinned }, ctx) {
    const p = mustGet(postsOf(ctx), postId, 'post');
    check(!p.parentId, 'Only top-level posts can be pinned');
    check(p.status === 'visible', 'That post was removed');
    const next = postsOf(ctx).update(p.id, { pinned });
    return ok(next, `${pinned ? 'Pinned' : 'Unpinned'} "${p.title}"`, [{ type: 'community_post', id: p.id, op: 'update' }]);
  },
});

export const removeReportedPost = defineAction({
  id: 'communities.removeReportedPost',
  ref: 'M43.A10',
  title: 'Remove reported post',
  description: 'Moderate: hide a post that members reported, with a reason. Its replies are hidden too.',
  kind: 'transition',
  risk: { destructive: true },
  input: z.object({ postId: z.string(), reason: z.string().trim().min(1) }),
  output: postSchema,
  example: { postId: 'cpo_0003', reason: 'Spam' },
  handler({ postId, reason }, ctx) {
    const p = mustGet(postsOf(ctx), postId, 'post');
    if (p.status === 'removed') return ok(p, 'That post was already removed');
    check(p.reportCount > 0, `Post ${p.id} has not been reported`);
    const next = postsOf(ctx).update(p.id, { status: 'removed', removedReason: reason, pinned: false });
    const replies = postsOf(ctx).all().filter((r) => r.parentId === p.id && r.status === 'visible');
    for (const r of replies) postsOf(ctx).update(r.id, { status: 'removed', removedReason: 'Parent post removed' });
    return ok(next, `Removed post ${p.id}${replies.length ? ` and ${replies.length} replies` : ''}: ${reason}`, [{ type: 'community_post', id: p.id, op: 'update' }]);
  },
});
