import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, mustGet, now, reorder } from '../../shared/kit';
import { activeUser } from '../../shared/refs';
import { courseSchema, coursesOf, type Course } from './entity';

const base = { noun: 'course', rows: coursesOf, schema: courseSchema, label: (c: Course) => c.title, idKey: 'courseId' };
type Lesson = { id: string; courseId: string; sectionId: string; status: string };
type Enrollment = { id: string; courseId: string; status: string };
const lessonsOf = (ctx: ActionContext, courseId: string) => ctx.store.collection<Lesson>('lessons').all().filter((l) => l.courseId === courseId);
const counts = (ctx: ActionContext, c: Course) => ({
  lessonCount: lessonsOf(ctx, c.id).length,
  publishedLessonCount: lessonsOf(ctx, c.id).filter((l) => l.status === 'published').length,
  activeEnrollments: ctx.store.collection<Enrollment>('enrollments').all().filter((e) => e.courseId === c.id && e.status === 'active').length,
});
const viewSchema = courseSchema.extend({ lessonCount: z.number().int(), publishedLessonCount: z.number().int(), activeEnrollments: z.number().int() });

export const createCourse = defineAction({
  id: 'courses.create',
  ref: 'M40.A01',
  title: 'Create course',
  description: 'Create a draft course (learning program), optionally with section titles. Add lessons with lessons.create.',
  kind: 'create',
  input: z.object({ title: z.string().trim().min(1), description: z.string().trim().optional(), instructorId: z.string().optional(), sections: z.array(z.string().trim().min(1)).default(['Getting started']) }),
  output: courseSchema,
  example: { title: 'Sales foundations', sections: ['Prospecting', 'Closing'] },
  async handler(input, ctx) {
    if (input.instructorId) await activeUser(ctx, input.instructorId);
    const at = now(ctx);
    const c = coursesOf(ctx).insert({
      id: ctx.ids.next('crs'), title: input.title, description: input.description ?? null, instructorId: input.instructorId ?? null,
      sections: input.sections.map((title) => ({ id: ctx.ids.next('csec'), title })), prerequisiteIds: [], status: 'draft', publishedAt: null, archivedAt: null, createdAt: at, updatedAt: at,
    });
    return ok(c, `Created course ${c.title} with sections: ${c.sections.map((s) => s.title).join(', ')}`, [{ type: 'course', id: c.id, op: 'create' }]);
  },
});

export const getCourse = defineAction({
  id: 'courses.get',
  ref: 'M40.A02',
  title: 'Get course details',
  description: 'Fetch a course: outline (sections), instructor, prerequisites, status, lesson and active enrollment counts.',
  kind: 'read',
  input: z.object({ courseId: z.string() }),
  output: viewSchema,
  example: { courseId: 'crs_0001' },
  handler({ courseId }, ctx) {
    const c = mustGet(coursesOf(ctx), courseId, 'course');
    const n = counts(ctx, c);
    return ok({ ...c, ...n }, `${c.title} (${c.status}): ${c.sections.length} sections, ${n.publishedLessonCount}/${n.lessonCount} lessons published, ${n.activeEnrollments} active learners`);
  },
});

export const searchCourses = searchAction({
  ...base,
  id: 'courses.search',
  ref: 'M40.A03',
  title: 'Search courses',
  description: 'Find courses by title or description, status or instructor.',
  text: (c) => [c.title, c.description],
  filters: { status: courseSchema.shape.status.optional(), instructorId: z.string().optional() },
  match: (c, f) => (!f.status || c.status === f.status) && (!f.instructorId || c.instructorId === f.instructorId),
});

export const updateCourseDetails = updateAction({
  ...base,
  id: 'courses.updateDetails',
  ref: 'M40.A04',
  title: 'Update course details',
  description: "Change a course's title or description, or rename a section.",
  fields: { title: z.string().trim().min(1).optional(), description: z.string().trim().optional(), section: z.object({ sectionId: z.string(), title: z.string().trim().min(1) }).optional() },
  example: { courseId: 'crs_0001', description: 'Everything a new customer needs in week one.' },
  apply(c, { section, ...rest }) {
    const patch: Partial<Course> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    if (section) {
      check(c.sections.some((s) => s.id === section.sectionId), `${c.title} has no section ${section.sectionId}`);
      patch.sections = c.sections.map((s) => (s.id === section.sectionId ? { ...s, title: section.title } : s));
    }
    return Object.keys(patch).length ? patch : null;
  },
  summary: (c) => `Updated course ${c.title}`,
});

export const addCourseSection = updateAction({
  ...base,
  id: 'courses.addSection',
  ref: 'M40.A05',
  title: 'Add course section',
  description: 'Add a section (module/chapter) to a course outline, at the end or at a position.',
  fields: { title: z.string().trim().min(1), position: z.number().int().min(0).optional() },
  example: { courseId: 'crs_0001', title: 'Advanced automation' },
  apply(c, { title, position }, ctx) {
    check(c.status !== 'archived', `${c.title} is archived`);
    const sections = [...c.sections];
    sections.splice(position ?? sections.length, 0, { id: ctx.ids.next('csec'), title });
    return { sections };
  },
  summary: (c) => `${c.title} outline: ${c.sections.map((s) => s.title).join(' → ')}`,
});

export const reorderCourseSections = updateAction({
  ...base,
  id: 'courses.reorderSections',
  ref: 'M40.A06',
  title: 'Reorder course sections',
  description: 'Set the order of a course\'s sections (every section id exactly once).',
  fields: { order: z.array(z.string()) },
  example: { courseId: 'crs_0001', order: ['csec_0002', 'csec_0001'] },
  apply: (c, { order }) => ({ sections: reorder(c.sections, order, 'section') }),
  summary: (c) => `${c.title} outline: ${c.sections.map((s) => s.title).join(' → ')}`,
});

export const assignCourseInstructor = updateAction({
  ...base,
  id: 'courses.assignInstructor',
  ref: 'M40.A07',
  title: 'Assign course instructor',
  description: 'Make an active user the instructor of a course.',
  fields: { instructorId: z.string() },
  example: { courseId: 'crs_0002', instructorId: 'usr_0004' },
  async apply(c, { instructorId }, ctx) {
    if (c.instructorId === instructorId) return null;
    await activeUser(ctx, instructorId);
    return { instructorId };
  },
  summary: (c) => `${c.title} is taught by ${c.instructorId}`,
});

export const setCoursePrerequisites = updateAction({
  ...base,
  id: 'courses.setPrerequisites',
  ref: 'M40.A08',
  title: 'Set course prerequisites',
  description: 'Courses a learner must complete before enrolling in this one (replaces the list; no cycles).',
  fields: { prerequisiteIds: z.array(z.string()) },
  example: { courseId: 'crs_0003', prerequisiteIds: ['crs_0001'] },
  apply(c, { prerequisiteIds }, ctx) {
    const ids = [...new Set(prerequisiteIds)];
    check(!ids.includes(c.id), 'A course cannot require itself');
    for (const id of ids) mustGet(coursesOf(ctx), id, 'course');
    // Reject cycles: walk the prerequisites of each new prerequisite.
    const seen = new Set<string>();
    const walk = (id: string): boolean => {
      if (id === c.id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return (coursesOf(ctx).get(id)?.prerequisiteIds ?? []).some(walk);
    };
    check(!ids.some(walk), 'That would create a circular prerequisite chain');
    return { prerequisiteIds: ids };
  },
  summary: (c) => `${c.title} requires: ${c.prerequisiteIds.join(', ') || 'nothing'}`,
});

export const publishCourse = transitionAction({
  ...base,
  id: 'courses.publish',
  ref: 'M40.A09',
  title: 'Publish course',
  description: 'Open a course for enrollment. It needs at least one published lesson.',
  risk: { external: true },
  from: ['draft'],
  to: 'published',
  example: { courseId: 'crs_0002' },
  guard: (c, _i, ctx) => check(counts(ctx, c).publishedLessonCount > 0, `${c.title} has no published lessons`),
  extra: (_c, _i, ctx) => ({ publishedAt: now(ctx) }),
  summary: (c) => `${c.title} is open for enrollment`,
});

export const archiveCourse = transitionAction({
  ...base,
  id: 'courses.archive',
  ref: 'M40.A10',
  title: 'Archive course',
  description: 'Close a course to new enrollments. Current learners keep access until their enrollment ends.',
  risk: { destructive: true },
  from: ['draft', 'published'],
  to: 'archived',
  example: { courseId: 'crs_0001' },
  extra: (_c, _i, ctx) => ({ archivedAt: now(ctx) }),
  summary: (c) => `Archived ${c.title}`,
});
