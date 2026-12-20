import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedEnrollments } from './seed';

/** M42 Enrollments. */
export default defineModule({
  id: 'enrollments',
  ref: 'M42',
  name: 'Enrollments',
  description: 'Manage learner access and learning progress.',
  synonyms: ['enrollment', 'enroll', 'learner', 'student', 'progress', 'course access', 'certificate', 'completion'],
  actions: [
    a.enrollLearner, a.getEnrollment, a.searchEnrollments, a.setEnrollmentExpiry, a.suspendEnrollment,
    a.resumeEnrollment, a.revokeEnrollment, a.recordLessonCompletion, a.learnerProgress, a.issueCertificate,
  ],
  seed: seedEnrollments,
});
