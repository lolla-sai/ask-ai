import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

/**
 * A learner's access to one course. Lesson completions are bounded by the course size
 * and always read with the enrollment, so they are JSON on it.
 */
export const enrollmentSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  courseId: z.string(),
  status: z.enum(['active', 'suspended', 'revoked', 'completed']),
  source: z.enum(['manual', 'purchase', 'membership']),
  enrolledAt: isoDate,
  expiresAt: isoDate.nullable(),
  completions: z.array(z.object({ lessonId: z.string(), completedAt: isoDate, score: z.number().nullable() })),
  certificate: z.object({ id: z.string(), issuedAt: isoDate, url: z.string() }).nullable(),
  statusReason: z.string().nullable(),
  ...timestamps,
});
export type Enrollment = z.infer<typeof enrollmentSchema>;

export const enrollmentsOf = table<Enrollment>('enrollments');
