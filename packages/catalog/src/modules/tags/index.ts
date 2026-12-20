import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedTags } from './seed';

/** M08 Tags. */
export default defineModule({
  id: 'tags',
  ref: 'M08',
  name: 'Tags',
  description: 'Maintain labels and apply them to records.',
  synonyms: ['tag', 'label', 'segment', 'category', 'mark as', 'flag'],
  actions: [
    a.createTag, a.listTags, a.renameTag, a.setTagColor, a.deleteUnusedTag,
    a.applyTag, a.removeTag, a.listTaggedRecords, a.mergeTags, a.tagUsageCounts,
  ],
  seed: seedTags,
});
