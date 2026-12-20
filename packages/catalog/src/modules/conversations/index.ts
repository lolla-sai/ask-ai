import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';

/** M11 Conversations. Threads are created by the SMS and Email modules (see entity.recordMessage). */
export default defineModule({
  id: 'conversations',
  ref: 'M11',
  name: 'Conversations',
  description: 'Manage conversation threads across channels.',
  synonyms: ['conversation', 'thread', 'inbox', 'chat', 'replied', 'reply', 'unanswered', 'messages', 'gone quiet'],
  actions: [
    a.getConversation, a.searchConversations, a.assignConversationOwner, a.markConversationRead, a.markConversationUnread,
    a.closeConversation, a.reopenConversation, a.addInternalComment, a.summarizeConversation, a.listUnansweredConversations,
  ],
});
