import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { recordTypeSchema } from '../../shared/refs';

export const prioritySchema = z.enum(['low', 'normal', 'high', 'urgent']);

export const taskSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.enum(['open', 'completed', 'cancelled']),
  priority: prioritySchema,
  dueAt: isoDate.nullable(),
  ownerId: z.string().nullable(),
  /** The record this task is about (one per task), e.g. a lead to follow up. */
  related: z.object({ recordType: recordTypeSchema, recordId: z.string() }).nullable(),
  completedAt: isoDate.nullable(),
  cancelReason: z.string().nullable(),
  ...timestamps,
});
export type Task = z.infer<typeof taskSchema>;

export const tasksOf = table<Task>('tasks');
