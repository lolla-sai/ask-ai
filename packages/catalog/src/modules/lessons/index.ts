import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedLessons } from './seed';

/** M41 Lessons. */
export default defineModule({
  id: 'lessons',
  ref: 'M41',
  name: 'Lessons',
  description: 'Manage lesson content and completion conditions.',
  synonyms: ['lesson', 'lecture', 'unit', 'module content', 'drip', 'release schedule', 'completion criteria', 'quiz'],
  actions: [
    a.createLesson, a.getLesson, a.searchLessons, a.updateLessonContent, a.attachLessonMedia,
    a.moveLessonToSection, a.setLessonRelease, a.setLessonCompletion, a.publishLesson, a.unpublishLesson,
  ],
  seed: seedLessons,
});
