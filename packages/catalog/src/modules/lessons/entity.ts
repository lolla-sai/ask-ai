import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const releaseSchema = z.object({
  type: z.enum(['immediate', 'days_after_enrollment', 'on_date']),
  days: z.number().int().nullable(),
  date: isoDate.nullable(),
});
export const completionSchema = z.object({
  type: z.enum(['mark_complete', 'watch_video', 'pass_quiz']),
  minPercent: z.number().int().nullable().describe('Video watched or quiz score needed'),
});

/** A lesson belongs to one course section. Media is referenced by asset id (Media module). */
export const lessonSchema = z.object({
  id: z.string(),
  courseId: z.string(),
  sectionId: z.string(),
  position: z.number().int(),
  title: z.string(),
  content: z.string(),
  mediaIds: z.array(z.string()),
  durationMinutes: z.number().int().nullable(),
  release: releaseSchema,
  completion: completionSchema,
  status: z.enum(['draft', 'published']),
  ...timestamps,
});
export type Lesson = z.infer<typeof lessonSchema>;

export const lessonsOf = table<Lesson>('lessons');

/** When a lesson unlocks for a learner who enrolled at `enrolledAt`. */
export function releaseAt(l: Pick<Lesson, 'release'>, enrolledAt: string) {
  if (l.release.type === 'on_date') return l.release.date!;
  if (l.release.type === 'days_after_enrollment') return new Date(Date.parse(enrolledAt) + (l.release.days ?? 0) * 864e5).toISOString();
  return enrolledAt;
}
