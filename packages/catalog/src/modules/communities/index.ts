import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedCommunities } from './seed';

/** M43 Communities. */
export default defineModule({
  id: 'communities',
  ref: 'M43',
  name: 'Communities',
  description: 'Operate discussion spaces and moderate content.',
  synonyms: ['community', 'forum', 'group', 'discussion', 'channel', 'thread', 'moderation', 'reported post', 'members'],
  actions: [
    a.createCommunity, a.getCommunity, a.updateCommunityGuidelines, a.createChannel, a.joinCommunity,
    a.leaveCommunity, a.createCommunityPost, a.replyToPost, a.pinPost, a.removeReportedPost,
  ],
  seed: seedCommunities,
});
