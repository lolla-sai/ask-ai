import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedSmartLists } from './seed';

/** M09 Smart Lists. */
export default defineModule({
  id: 'smartLists',
  ref: 'M09',
  name: 'Smart Lists',
  description: 'Define dynamic audiences using saved filters.',
  synonyms: ['smart list', 'audience', 'segment', 'saved filter', 'saved search', 'list of contacts', 'export list'],
  actions: [
    a.createSmartList, a.getSmartList, a.listSmartLists, a.renameSmartList, a.updateSmartListRules,
    a.previewSmartList, a.countSmartList, a.exportSmartList, a.duplicateSmartList, a.deleteSmartList,
  ],
  seed: seedSmartLists,
});
