import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedCourses } from './seed';

/** M40 Courses. */
export default defineModule({
  id: 'courses',
  ref: 'M40',
  name: 'Courses',
  description: 'Configure learning programs and their structure.',
  synonyms: ['course', 'program', 'training', 'curriculum', 'class', 'outline', 'module', 'instructor', 'prerequisite'],
  actions: [
    a.createCourse, a.getCourse, a.searchCourses, a.updateCourseDetails, a.addCourseSection,
    a.reorderCourseSections, a.assignCourseInstructor, a.setCoursePrerequisites, a.publishCourse, a.archiveCourse,
  ],
  seed: seedCourses,
});
