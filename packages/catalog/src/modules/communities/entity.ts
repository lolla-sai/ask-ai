import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

/** Channels are a few named rooms per community: JSON on it. Members and posts are unbounded: own collections. */
export const communitySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  guidelines: z.string().nullable(),
  visibility: z.enum(['public', 'members_only']),
  channels: z.array(z.object({ id: z.string(), name: z.string(), description: z.string().nullable() })),
  ...timestamps,
});
export type Community = z.infer<typeof communitySchema>;

export const memberSchema = z.object({ id: z.string(), communityId: z.string(), contactId: z.string(), role: z.enum(['member', 'moderator']), status: z.enum(['active', 'left']), joinedAt: isoDate, leftAt: isoDate.nullable() });
export type Member = z.infer<typeof memberSchema>;

export const postSchema = z.object({
  id: z.string(),
  communityId: z.string(),
  channelId: z.string(),
  parentId: z.string().nullable().describe('Set on replies'),
  authorContactId: z.string().nullable(),
  authorUserId: z.string().nullable(),
  title: z.string().nullable(),
  body: z.string(),
  pinned: z.boolean(),
  reportCount: z.number().int(),
  status: z.enum(['visible', 'removed']),
  removedReason: z.string().nullable(),
  createdAt: isoDate,
});
export type Post = z.infer<typeof postSchema>;

export const communitiesOf = table<Community>('communities');
export const membersOf = table<Member>('community_members');
export const postsOf = table<Post>('community_posts');
