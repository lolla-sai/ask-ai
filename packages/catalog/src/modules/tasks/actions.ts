import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, dateInput, inRange, now } from '../../shared/kit';
import { activeUser, ensureRecord, recordTypeSchema, type RecordType } from '../../shared/refs';
import { prioritySchema, taskSchema, tasksOf, type Task } from './entity';

const base = { noun: 'task', rows: tasksOf, schema: taskSchema, label: (t: Task) => `"${t.title}"`, idKey: 'taskId' };

export const createTask = defineAction({
  id: 'tasks.create',
  ref: 'M06.A01',
  title: 'Create task',
  description:
    'Create a to-do for a user, optionally due at a time and about a record (recordType + recordId, e.g. lead led_0001). ' +
    'Use it for follow-ups and reminders. Not for calendar meetings (appointments.create).',
  kind: 'create',
  input: z.object({
    title: z.string().trim().min(1),
    description: z.string().trim().optional(),
    dueAt: dateInput.optional().describe('Due date or time, e.g. 2026-12-22 or 2026-12-22T15:00:00Z'),
    priority: prioritySchema.default('normal'),
    ownerId: z.string().optional().describe('Assignee user id; defaults to the signed-in user'),
    recordType: recordTypeSchema.optional(),
    recordId: z.string().optional(),
  }),
  output: taskSchema,
  example: { title: 'Follow up with James', dueAt: '2026-12-22', ownerId: 'usr_0002', recordType: 'lead', recordId: 'led_0001' },
  async handler(input, ctx) {
    check(!input.recordType === !input.recordId, 'Give both recordType and recordId, or neither');
    if (input.recordType && input.recordId) await ensureRecord(ctx, input.recordType, input.recordId);
    const ownerId = input.ownerId ?? ctx.actor.id;
    await activeUser(ctx, ownerId);
    const at = now(ctx);
    const task = tasksOf(ctx).insert({
      id: ctx.ids.next('tsk'),
      title: input.title,
      description: input.description ?? null,
      status: 'open',
      priority: input.priority,
      dueAt: input.dueAt ?? null,
      ownerId,
      related: input.recordType && input.recordId ? { recordType: input.recordType as RecordType, recordId: input.recordId } : null,
      completedAt: null,
      cancelReason: null,
      createdAt: at,
      updatedAt: at,
    });
    const about = task.related ? ` about ${task.related.recordType} ${task.related.recordId}` : '';
    return ok(task, `Created task "${task.title}" for ${ownerId}${about}${task.dueAt ? `, due ${task.dueAt.slice(0, 10)}` : ''}`, [{ type: 'task', id: task.id, op: 'create' }]);
  },
});

export const getTask = getAction({ ...base, id: 'tasks.get', ref: 'M06.A02', title: 'Get task details', description: 'Fetch one task by id.', example: 'tsk_0001' });

export const searchTasks = searchAction({
  ...base,
  id: 'tasks.search',
  ref: 'M06.A03',
  title: 'Search tasks',
  description: 'Find tasks by text and filters: status, owner, priority, due window, overdue only, or the record they are about.',
  text: (t) => [t.title, t.description],
  filters: {
    status: z.enum(['open', 'completed', 'cancelled']).optional(),
    ownerId: z.string().optional(),
    priority: prioritySchema.optional(),
    dueAfter: dateInput.optional(),
    dueBefore: dateInput.optional(),
    overdue: z.boolean().optional().describe('Open tasks whose due time has passed'),
    recordType: recordTypeSchema.optional(),
    recordId: z.string().optional(),
  },
  match: (t, f, ctx) =>
    (!f.status || t.status === f.status) &&
    (!f.ownerId || t.ownerId === f.ownerId) &&
    (!f.priority || t.priority === f.priority) &&
    inRange(t.dueAt, f.dueAfter, f.dueBefore) &&
    (!f.overdue || (t.status === 'open' && t.dueAt !== null && t.dueAt < now(ctx))) &&
    (!f.recordType || t.related?.recordType === f.recordType) &&
    (!f.recordId || t.related?.recordId === f.recordId),
  sort: (a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'),
  example: { status: 'open', ownerId: 'usr_0002' },
});

export const updateTaskDescription = updateAction({
  ...base,
  id: 'tasks.updateDescription',
  ref: 'M06.A04',
  title: 'Update task description',
  description: "Change a task's title and/or description.",
  fields: { title: z.string().trim().min(1).optional(), description: z.string().trim().optional() },
  example: { taskId: 'tsk_0001', description: 'Ask about budget and timeline' },
  apply: (_t, input) => {
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return Object.keys(patch).length ? patch : null;
  },
  summary: (t) => `Updated task "${t.title}"`,
});

export const assignTaskOwner = updateAction({
  ...base,
  id: 'tasks.assignOwner',
  ref: 'M06.A05',
  title: 'Assign task owner',
  description: 'Reassign a task to another active user.',
  fields: { ownerId: z.string() },
  example: { taskId: 'tsk_0001', ownerId: 'usr_0003' },
  async apply(t, { ownerId }, ctx) {
    if (t.ownerId === ownerId) return null;
    await activeUser(ctx, ownerId);
    return { ownerId };
  },
  summary: (t) => `Task "${t.title}" assigned to ${t.ownerId}`,
});

export const setTaskDueDate = updateAction({
  ...base,
  id: 'tasks.setDueDate',
  ref: 'M06.A06',
  title: 'Set task due date',
  description: 'Set or change when a task is due.',
  fields: { dueAt: dateInput },
  example: { taskId: 'tsk_0001', dueAt: '2026-12-23' },
  apply: (t, { dueAt }) => (t.dueAt === dueAt ? null : { dueAt }),
  summary: (t) => `Task "${t.title}" due ${t.dueAt?.slice(0, 10)}`,
});

export const setTaskPriority = updateAction({
  ...base,
  id: 'tasks.setPriority',
  ref: 'M06.A07',
  title: 'Set task priority',
  description: 'Set a task priority: low, normal, high or urgent.',
  fields: { priority: prioritySchema },
  example: { taskId: 'tsk_0001', priority: 'high' },
  apply: (t, { priority }) => (t.priority === priority ? null : { priority }),
  summary: (t) => `Task "${t.title}" priority ${t.priority}`,
});

export const completeTask = transitionAction({
  ...base,
  id: 'tasks.complete',
  ref: 'M06.A08',
  title: 'Mark task complete',
  description: 'Mark an open task as done.',
  from: ['open'],
  to: 'completed',
  example: { taskId: 'tsk_0001' },
  extra: (_t, _i, ctx) => ({ completedAt: now(ctx) }),
  summary: (t) => `Completed task "${t.title}"`,
});

export const reopenTask = transitionAction({
  ...base,
  id: 'tasks.reopen',
  ref: 'M06.A09',
  title: 'Reopen task',
  description: 'Reopen a completed or cancelled task.',
  from: ['completed', 'cancelled'],
  to: 'open',
  example: { taskId: 'tsk_0003' },
  extra: () => ({ completedAt: null, cancelReason: null }),
  summary: (t) => `Reopened task "${t.title}"`,
});

export const cancelTask = transitionAction({
  ...base,
  id: 'tasks.cancel',
  ref: 'M06.A10',
  title: 'Cancel task',
  description: 'Cancel an open task that is no longer needed, with an optional reason.',
  risk: { destructive: true },
  from: ['open'],
  to: 'cancelled',
  fields: { reason: z.string().trim().optional() },
  example: { taskId: 'tsk_0002', reason: 'Duplicate' },
  extra: (_t, { reason }) => ({ cancelReason: reason ?? null }),
  summary: (t) => `Cancelled task "${t.title}"`,
});
