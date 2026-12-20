import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const stepTypes = ['send_email', 'send_sms', 'create_task', 'wait', 'add_tag', 'update_lead_status', 'notify_user'] as const;
export const stepTypeSchema = z.enum(stepTypes);

/** Config each step type needs. Validation reports anything missing. */
export const REQUIRED_CONFIG: Record<(typeof stepTypes)[number], string[]> = {
  send_email: ['templateId'],
  send_sms: ['templateId'],
  create_task: ['title'],
  wait: ['days'],
  add_tag: ['tag'],
  update_lead_status: ['status'],
  notify_user: ['userId'],
};

export const workflowStepSchema = z.object({ id: z.string(), type: stepTypeSchema, config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])) });
export type WorkflowStep = z.infer<typeof workflowStepSchema>;

/** Steps are an ordered part of the definition: JSON on the row. Runs grow forever: their own collection. */
export const workflowSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.enum(['draft', 'published', 'paused']),
  steps: z.array(workflowStepSchema),
  version: z.number().int(),
  publishedAt: isoDate.nullable(),
  ...timestamps,
});
export type Workflow = z.infer<typeof workflowSchema>;

export const workflowRunSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  version: z.number().int(),
  status: z.enum(['running', 'completed', 'failed']),
  trigger: z.string(),
  contactId: z.string().nullable(),
  stepsCompleted: z.number().int(),
  error: z.string().nullable(),
  startedAt: isoDate,
  finishedAt: isoDate.nullable(),
});
export type WorkflowRun = z.infer<typeof workflowRunSchema>;

export const workflowsOf = table<Workflow>('workflows');
export const workflowRunsOf = table<WorkflowRun>('workflow_runs');
