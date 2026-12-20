import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

/**
 * Sections are the course outline (few, ordered): JSON on the course. Lessons are
 * their own collection (Lessons module) because they carry content and are queried alone;
 * each lesson points at its course and section.
 */
export const courseSectionSchema = z.object({ id: z.string(), title: z.string() });

export const courseSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  instructorId: z.string().nullable(),
  sections: z.array(courseSectionSchema),
  prerequisiteIds: z.array(z.string()),
  status: z.enum(['draft', 'published', 'archived']),
  publishedAt: isoDate.nullable(),
  archivedAt: isoDate.nullable(),
  ...timestamps,
});
export type Course = z.infer<typeof courseSchema>;

export const coursesOf = table<Course>('courses');
