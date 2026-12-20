import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedNotes } from './seed';

/** M07 Notes. */
export default defineModule({
  id: 'notes',
  ref: 'M07',
  name: 'Notes',
  description: 'Attach contextual notes to business records.',
  synonyms: ['note', 'comment', 'memo', 'remark', 'call notes', 'context'],
  actions: [
    a.createNote, a.getNote, a.searchNotes, a.updateNote, a.deleteNote,
    a.attachNote, a.detachNote, a.pinNote, a.unpinNote, a.noteRevisions,
  ],
  seed: seedNotes,
});
