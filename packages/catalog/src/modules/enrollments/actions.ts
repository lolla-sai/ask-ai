import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, conflict, dateInput, mustGet, now } from '../../shared/kit';
import { activeContact, lookup } from '../../shared/refs';
import { releaseAt, type Lesson } from '../lessons/entity';
import { enrollmentSchema, enrollmentsOf, type Enrollment } from './entity';

const base = { noun: 'enrollment', rows: enrollmentsOf, schema: enrollmentSchema, label: (e: Enrollment) => `${e.id} (${e.contactId} in ${e.courseId})`, idKey: 'enrollmentId' };
const live = (e: Enrollment) => e.status !== 'revoked';
/** Read-only join: the course's published lessons in outline order. */
const publishedLessons = (ctx: ActionContext, courseId: string) =>
  ctx.store.collection<Lesson>('lessons').all().filter((l) => l.courseId === courseId && l.status === 'published').sort((a, b) => a.sectionId.localeCompare(b.sectionId) || a.position - b.position);
const expired = (ctx: ActionContext, e: Enrollment) => !!e.expiresAt && e.expiresAt < now(ctx);

function progress(ctx: ActionContext, e: Enrollment) {
  const lessons = publishedLessons(ctx, e.courseId);
  const done = new Set(e.completions.map((c) => c.lessonId));
  const completed = lessons.filter((l) => done.has(l.id)).length;
  const next = lessons.find((l) => !done.has(l.id));
  return {
    totalLessons: lessons.length,
    completedLessons: completed,
    percent: lessons.length ? Math.round((completed / lessons.length) * 100) : 0,
    nextLesson: next ? { lessonId: next.id, title: next.title, availableAt: releaseAt(next, e.enrolledAt) } : null,
  };
}
const progressSchema = z.object({ totalLessons: z.number().int(), completedLessons: z.number().int(), percent: z.number(), nextLesson: z.object({ lessonId: z.string(), title: z.string(), availableAt: z.string() }).nullable() });

export const enrollLearner = defineAction({
  id: 'enrollments.enroll',
  ref: 'M42.A01',
  title: 'Enroll learner in course',
  description: 'Give a contact access to a published course. Prerequisite courses must be completed first.',
  kind: 'create',
  input: z.object({ contactId: z.string(), courseId: z.string(), expiresAt: dateInput.optional(), source: enrollmentSchema.shape.source.default('manual') }),
  output: enrollmentSchema,
  example: { contactId: 'con_0004', courseId: 'crs_0001' },
  async handler(input, ctx) {
    const contact = await activeContact(ctx, input.contactId);
    const course = await lookup(ctx, 'courses.get', { courseId: input.courseId });
    check(course.status === 'published', `${String(course.title)} is ${String(course.status)}; only published courses take enrollments`);
    const mine = enrollmentsOf(ctx).all().filter((e) => e.contactId === contact.id);
    const existing = mine.find((e) => e.courseId === input.courseId && live(e));
    if (existing) conflict(`${contact.name} is already enrolled (${existing.id}, ${existing.status})`);
    const missing = (course.prerequisiteIds as string[]).filter((id) => !mine.some((e) => e.courseId === id && e.status === 'completed'));
    check(!missing.length, `${contact.name} must first complete: ${missing.join(', ')}`, { missingPrerequisites: missing });
    const at = now(ctx);
    const e = enrollmentsOf(ctx).insert({
      id: ctx.ids.next('enr'), contactId: contact.id, courseId: input.courseId, status: 'active', source: input.source, enrolledAt: at, expiresAt: input.expiresAt ?? null,
      completions: [], certificate: null, statusReason: null, createdAt: at, updatedAt: at,
    });
    return ok(e, `Enrolled ${contact.name} in ${String(course.title)}`, [{ type: 'enrollment', id: e.id, op: 'create' }]);
  },
});

export const getEnrollment = getAction({ ...base, id: 'enrollments.get', ref: 'M42.A02', title: 'Get enrollment details', description: 'Fetch an enrollment: learner, course, status, expiry, completed lessons and certificate.', example: 'enr_0001' });

export const searchEnrollments = searchAction({
  ...base,
  id: 'enrollments.search',
  ref: 'M42.A03',
  title: 'Search enrollments',
  description: 'Find enrollments by learner, course or status; expiringWithinDays finds access about to end; stalled finds learners with no completion in N days.',
  text: (e) => [e.id],
  filters: {
    contactId: z.string().optional(),
    courseId: z.string().optional(),
    status: enrollmentSchema.shape.status.optional(),
    expiringWithinDays: z.number().int().min(1).optional(),
    stalledDays: z.number().int().min(1).optional().describe('Active learners with no lesson completed in this many days'),
  },
  match: (e, f, ctx) => {
    const t = ctx.clock.now().getTime();
    const last = e.completions.map((c) => c.completedAt).sort().at(-1) ?? e.enrolledAt;
    return (
      (!f.contactId || e.contactId === f.contactId) && (!f.courseId || e.courseId === f.courseId) && (!f.status || e.status === f.status) &&
      (!f.expiringWithinDays || (!!e.expiresAt && Date.parse(e.expiresAt) >= t && Date.parse(e.expiresAt) <= t + f.expiringWithinDays * 864e5)) &&
      (!f.stalledDays || (e.status === 'active' && Date.parse(last) < t - f.stalledDays * 864e5))
    );
  },
  example: { courseId: 'crs_0001', status: 'active' },
});

export const setEnrollmentExpiry = updateAction({
  ...base,
  id: 'enrollments.setExpiry',
  ref: 'M42.A04',
  title: 'Set enrollment expiry',
  description: "Set or extend when a learner's access ends (null = never).",
  fields: { expiresAt: dateInput.nullable() },
  example: { enrollmentId: 'enr_0002', expiresAt: '2027-06-30' },
  apply(e, { expiresAt }) {
    check(live(e), `${e.id} is revoked`);
    return e.expiresAt === expiresAt ? null : { expiresAt };
  },
  summary: (e) => `${e.id} access ${e.expiresAt ? `ends ${e.expiresAt.slice(0, 10)}` : 'never expires'}`,
});

export const suspendEnrollment = transitionAction({
  ...base,
  id: 'enrollments.suspend',
  ref: 'M42.A05',
  title: 'Suspend enrollment',
  description: 'Pause a learner\'s access (e.g. unpaid invoice). Progress is kept.',
  from: ['active'],
  to: 'suspended',
  fields: { reason: z.string().trim().optional() },
  example: { enrollmentId: 'enr_0001', reason: 'Payment overdue' },
  extra: (_e, { reason }) => ({ statusReason: reason ?? null }),
  summary: (e) => `Suspended ${e.id}`,
});

export const resumeEnrollment = transitionAction({
  ...base,
  id: 'enrollments.resume',
  ref: 'M42.A06',
  title: 'Resume enrollment',
  description: 'Restore access to a suspended enrollment.',
  from: ['suspended'],
  to: 'active',
  example: { enrollmentId: 'enr_0003' },
  guard: (e, _i, ctx) => check(!expired(ctx, e), `${e.id} expired on ${e.expiresAt?.slice(0, 10)}; extend it first`),
  extra: () => ({ statusReason: null }),
  summary: (e) => `Resumed ${e.id}`,
});

export const revokeEnrollment = transitionAction({
  ...base,
  id: 'enrollments.revoke',
  ref: 'M42.A07',
  title: 'Revoke enrollment',
  description: 'Permanently remove a learner\'s access to a course (e.g. after a refund).',
  risk: { destructive: true },
  from: ['active', 'suspended', 'completed'],
  to: 'revoked',
  fields: { reason: z.string().trim().optional() },
  example: { enrollmentId: 'enr_0002', reason: 'Refunded' },
  extra: (_e, { reason }) => ({ statusReason: reason ?? null }),
  summary: (e) => `Revoked ${e.id}`,
});

export const recordLessonCompletion = defineAction({
  id: 'enrollments.recordLessonCompletion',
  ref: 'M42.A08',
  title: 'Record lesson completion',
  description: "Mark a lesson complete for a learner, checking the lesson is released and the completion criteria (score for video/quiz lessons).",
  kind: 'update',
  input: z.object({ enrollmentId: z.string(), lessonId: z.string(), score: z.number().min(0).max(100).optional().describe('Percent watched or quiz score') }),
  output: enrollmentSchema.extend({ progress: progressSchema }),
  example: { enrollmentId: 'enr_0001', lessonId: 'les_0002' },
  async handler({ enrollmentId, lessonId, score }, ctx) {
    const e = mustGet(enrollmentsOf(ctx), enrollmentId, 'enrollment');
    check(e.status === 'active', `${e.id} is ${e.status}`);
    check(!expired(ctx, e), `${e.id} expired on ${e.expiresAt?.slice(0, 10)}`);
    const l = (await lookup(ctx, 'lessons.get', { lessonId })) as unknown as Lesson;
    check(l.courseId === e.courseId, `${l.title} is not part of this course`);
    check(l.status === 'published', `"${l.title}" is not published`);
    const opens = releaseAt(l, e.enrolledAt);
    check(opens <= now(ctx), `"${l.title}" unlocks on ${opens.slice(0, 10)}`);
    if (l.completion.minPercent) check(score !== undefined && score >= l.completion.minPercent, `"${l.title}" needs ${l.completion.type} at ${l.completion.minPercent}% (got ${score ?? 'no score'})`);
    if (e.completions.some((c) => c.lessonId === lessonId)) return ok({ ...e, progress: progress(ctx, e) }, `"${l.title}" was already completed`);
    const next = enrollmentsOf(ctx).update(e.id, { completions: [...e.completions, { lessonId, completedAt: now(ctx), score: score ?? null }], updatedAt: now(ctx) });
    const p = progress(ctx, next);
    return ok({ ...next, progress: p }, `Completed "${l.title}": ${p.completedLessons}/${p.totalLessons} lessons (${p.percent}%)`, [{ type: 'enrollment', id: e.id, op: 'update' }]);
  },
});

export const learnerProgress = defineAction({
  id: 'enrollments.progress',
  ref: 'M42.A09',
  title: 'Get learner progress',
  description: 'How far a learner is in a course: lessons completed, percent, and the next lesson and when it unlocks. Give enrollmentId, or contactId + courseId.',
  kind: 'read',
  input: z.object({ enrollmentId: z.string().optional(), contactId: z.string().optional(), courseId: z.string().optional() }),
  output: progressSchema.extend({ enrollmentId: z.string(), status: enrollmentSchema.shape.status }),
  example: { contactId: 'con_0001', courseId: 'crs_0001' },
  handler(input, ctx) {
    const e = input.enrollmentId
      ? mustGet(enrollmentsOf(ctx), input.enrollmentId, 'enrollment')
      : enrollmentsOf(ctx).all().find((x) => x.contactId === input.contactId && x.courseId === input.courseId && live(x));
    check(e, input.enrollmentId ? '' : `${input.contactId} is not enrolled in ${input.courseId}`);
    const p = progress(ctx, e);
    return ok({ enrollmentId: e.id, status: e.status, ...p }, `${e.contactId} in ${e.courseId}: ${p.completedLessons}/${p.totalLessons} lessons (${p.percent}%)${p.nextLesson ? `; next "${p.nextLesson.title}"` : ''}`);
  },
});

export const issueCertificate = defineAction({
  id: 'enrollments.issueCertificate',
  ref: 'M42.A10',
  title: 'Issue course completion certificate',
  description: 'Issue a certificate once every published lesson is complete; the enrollment becomes completed.',
  kind: 'transition',
  risk: { external: true },
  input: z.object({ enrollmentId: z.string() }),
  output: enrollmentSchema,
  example: { enrollmentId: 'enr_0004' },
  handler({ enrollmentId }, ctx) {
    const e = mustGet(enrollmentsOf(ctx), enrollmentId, 'enrollment');
    if (e.certificate) return ok(e, `Certificate ${e.certificate.id} was already issued`);
    check(e.status === 'active', `${e.id} is ${e.status}`);
    const p = progress(ctx, e);
    check(p.totalLessons > 0 && p.completedLessons === p.totalLessons, `${p.completedLessons}/${p.totalLessons} lessons done; ${p.nextLesson ? `next is "${p.nextLesson.title}"` : ''}`);
    const id = ctx.ids.next('cert');
    const next = enrollmentsOf(ctx).update(e.id, { status: 'completed', certificate: { id, issuedAt: now(ctx), url: `https://learn.ourco.com/certificates/${id}` }, updatedAt: now(ctx) });
    return ok(next, `Issued certificate ${id} to ${e.contactId} for ${e.courseId}`, [{ type: 'enrollment', id: e.id, op: 'update' }]);
  },
});
