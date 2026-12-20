import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, dateInput, now } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { completionSchema, lessonSchema, lessonsOf, type Lesson } from './entity';

const base = { noun: 'lesson', rows: lessonsOf, schema: lessonSchema, label: (l: Lesson) => `"${l.title}"`, idKey: 'lessonId' };
type Course = { id: string; title: string; status: string; sections: Array<{ id: string; title: string }> };
const course = async (ctx: ActionContext, courseId: string) => (await lookup(ctx, 'courses.get', { courseId })) as unknown as Course;
const nextPosition = (ctx: ActionContext, sectionId: string) => lessonsOf(ctx).all().filter((l) => l.sectionId === sectionId).length + 1;

export const createLesson = defineAction({
  id: 'lessons.create',
  ref: 'M41.A01',
  title: 'Create lesson',
  description: 'Add a draft lesson to a course section (default: the first section). Available immediately and completed by marking it done unless set otherwise.',
  kind: 'create',
  input: z.object({ courseId: z.string(), sectionId: z.string().optional(), title: z.string().trim().min(1), content: z.string().trim().default(''), durationMinutes: z.number().int().min(1).optional() }),
  output: lessonSchema,
  example: { courseId: 'crs_0001', title: 'Building your first workflow', content: 'In this lesson…', durationMinutes: 12 },
  async handler(input, ctx) {
    const c = await course(ctx, input.courseId);
    check(c.status !== 'archived', `${c.title} is archived`);
    const sectionId = input.sectionId ?? c.sections[0]?.id;
    check(sectionId && c.sections.some((s) => s.id === sectionId), `${c.title} has no section ${input.sectionId ?? ''}; add one with courses.addSection`, { sections: c.sections });
    const at = now(ctx);
    const l = lessonsOf(ctx).insert({
      id: ctx.ids.next('les'), courseId: c.id, sectionId, position: nextPosition(ctx, sectionId), title: input.title, content: input.content, mediaIds: [], durationMinutes: input.durationMinutes ?? null,
      release: { type: 'immediate', days: null, date: null }, completion: { type: 'mark_complete', minPercent: null }, status: 'draft', createdAt: at, updatedAt: at,
    });
    return ok(l, `Added lesson "${l.title}" to ${c.title} (${c.sections.find((s) => s.id === sectionId)!.title})`, [{ type: 'lesson', id: l.id, op: 'create' }]);
  },
});

export const getLesson = getAction({ ...base, id: 'lessons.get', ref: 'M41.A02', title: 'Get lesson details', description: 'Fetch a lesson: course and section, content, media, release schedule, completion criteria and status.', example: 'les_0001' });

export const searchLessons = searchAction({
  ...base,
  id: 'lessons.search',
  ref: 'M41.A03',
  title: 'Search lessons',
  description: 'Find lessons by title or content, course, section or status. Results are in course order.',
  text: (l) => [l.title, l.content],
  filters: { courseId: z.string().optional(), sectionId: z.string().optional(), status: z.enum(['draft', 'published']).optional() },
  match: (l, f) => (!f.courseId || l.courseId === f.courseId) && (!f.sectionId || l.sectionId === f.sectionId) && (!f.status || l.status === f.status),
  sort: (a, b) => a.courseId.localeCompare(b.courseId) || a.sectionId.localeCompare(b.sectionId) || a.position - b.position,
  example: { courseId: 'crs_0001' },
});

export const updateLessonContent = updateAction({
  ...base,
  id: 'lessons.updateContent',
  ref: 'M41.A04',
  title: 'Update lesson content',
  description: "Change a lesson's title, text content or duration.",
  fields: { title: z.string().trim().min(1).optional(), content: z.string().trim().optional(), durationMinutes: z.number().int().min(1).optional() },
  example: { lessonId: 'les_0002', content: 'Updated walkthrough of tags and smart lists.' },
  apply(_l, input) {
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return Object.keys(patch).length ? patch : null;
  },
  summary: (l) => `Updated lesson "${l.title}"`,
});

export const attachLessonMedia = updateAction({
  ...base,
  id: 'lessons.attachMedia',
  ref: 'M41.A05',
  title: 'Attach lesson media',
  description: 'Attach a media asset (video, PDF, image) from the media library to a lesson.',
  kind: 'link',
  fields: { assetId: z.string() },
  example: { lessonId: 'les_0002', assetId: 'med_0002' },
  async apply(l, { assetId }, ctx) {
    if (l.mediaIds.includes(assetId)) return null;
    await lookup(ctx, 'media.get', { assetId });
    return { mediaIds: [...l.mediaIds, assetId] };
  },
  summary: (l) => `"${l.title}" media: ${l.mediaIds.join(', ')}`,
});

export const moveLessonToSection = updateAction({
  ...base,
  id: 'lessons.moveToSection',
  ref: 'M41.A06',
  title: 'Move lesson to course section',
  description: 'Move a lesson to another section of the same course, at the end or at a position.',
  fields: { sectionId: z.string(), position: z.number().int().min(1).optional() },
  example: { lessonId: 'les_0001', sectionId: 'csec_0002' },
  async apply(l, { sectionId, position }, ctx) {
    const c = await course(ctx, l.courseId);
    check(c.sections.some((s) => s.id === sectionId), `${c.title} has no section ${sectionId}`, { sections: c.sections });
    const siblings = lessonsOf(ctx).all().filter((x) => x.sectionId === sectionId && x.id !== l.id).sort((a, b) => a.position - b.position);
    const at = Math.min(position ?? siblings.length + 1, siblings.length + 1);
    siblings.forEach((s, i) => lessonsOf(ctx).update(s.id, { position: i + 1 >= at ? i + 2 : i + 1 }));
    return { sectionId, position: at };
  },
  summary: (l) => `"${l.title}" is lesson ${l.position} of section ${l.sectionId}`,
});

export const setLessonRelease = updateAction({
  ...base,
  id: 'lessons.setReleaseSchedule',
  ref: 'M41.A07',
  title: 'Set lesson release schedule',
  description: 'Drip content: release a lesson immediately, N days after a learner enrolls, or on a date.',
  fields: { type: z.enum(['immediate', 'days_after_enrollment', 'on_date']), days: z.number().int().min(1).max(365).optional(), date: dateInput.optional() },
  example: { lessonId: 'les_0003', type: 'days_after_enrollment', days: 7 },
  apply(_l, { type, days, date }) {
    check(type !== 'days_after_enrollment' || days, 'Give days for a days_after_enrollment release');
    check(type !== 'on_date' || date, 'Give a date for an on_date release');
    return { release: { type, days: type === 'days_after_enrollment' ? days! : null, date: type === 'on_date' ? date! : null } };
  },
  summary: (l) => `"${l.title}" releases ${l.release.type === 'immediate' ? 'immediately' : l.release.type === 'on_date' ? `on ${l.release.date?.slice(0, 10)}` : `${l.release.days} days after enrollment`}`,
});

export const setLessonCompletion = updateAction({
  ...base,
  id: 'lessons.setCompletionCriteria',
  ref: 'M41.A08',
  title: 'Set lesson completion criteria',
  description: 'How a lesson counts as complete: marked done, video watched to a percent, or quiz passed with a minimum score.',
  fields: completionSchema.partial({ minPercent: true }).shape,
  example: { lessonId: 'les_0001', type: 'watch_video', minPercent: 90 },
  apply(l, { type, minPercent }) {
    check(type !== 'watch_video' || l.mediaIds.length, `"${l.title}" has no media to watch; attach a video first`);
    check(type === 'mark_complete' || minPercent, `Give minPercent for ${type}`);
    return { completion: { type, minPercent: type === 'mark_complete' ? null : minPercent! } };
  },
  summary: (l) => `"${l.title}" completes by ${l.completion.type}${l.completion.minPercent ? ` (${l.completion.minPercent}%)` : ''}`,
});

export const publishLesson = transitionAction({
  ...base,
  id: 'lessons.publish',
  ref: 'M41.A09',
  title: 'Publish lesson',
  description: 'Make a lesson visible to learners (subject to its release schedule). It needs content or media.',
  from: ['draft'],
  to: 'published',
  example: { lessonId: 'les_0003' },
  guard: (l) => check(l.content.trim() || l.mediaIds.length, `"${l.title}" is empty`),
  summary: (l) => `Published "${l.title}"`,
});

export const unpublishLesson = transitionAction({
  ...base,
  id: 'lessons.unpublish',
  ref: 'M41.A10',
  title: 'Unpublish lesson',
  description: 'Hide a lesson from learners. Completions already recorded are kept.',
  risk: { destructive: true },
  from: ['published'],
  to: 'draft',
  example: { lessonId: 'les_0002' },
  summary: (l) => `"${l.title}" is hidden`,
});
