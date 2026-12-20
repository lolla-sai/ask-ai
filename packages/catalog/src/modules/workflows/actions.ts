import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, conflict, dateInput, limitInput, mustGet, now } from '../../shared/kit';
import { REQUIRED_CONFIG, stepTypeSchema, workflowRunSchema, workflowRunsOf, workflowSchema, workflowsOf, type Workflow } from './entity';

const base = { noun: 'workflow', rows: workflowsOf, schema: workflowSchema, label: (w: Workflow) => w.name, idKey: 'workflowId' };
const configSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).describe('Step settings, e.g. {"templateId":"tpl_0002"} or {"days":2}');
const editable = (w: Workflow) => check(w.status !== 'published', `${w.name} is published; pause it before editing`);

/** Problems that block publishing. Reads other modules' collections to check references exist. */
function issuesOf(ctx: ActionContext, w: Workflow): string[] {
  const issues: string[] = [];
  if (!w.steps.length) issues.push('Workflow has no steps');
  const templates = ctx.store.collection<{ id: string; channel: string; archivedAt: string | null }>('message_templates');
  const users = ctx.store.collection<{ id: string; status: string }>('users');
  w.steps.forEach((s, i) => {
    const at = `Step ${i + 1} (${s.type})`;
    for (const key of REQUIRED_CONFIG[s.type]) if (s.config[key] === undefined || s.config[key] === '') issues.push(`${at}: missing ${key}`);
    if (s.type === 'send_email' || s.type === 'send_sms') {
      const t = templates.get(String(s.config.templateId));
      if (s.config.templateId && (!t || t.archivedAt)) issues.push(`${at}: template ${String(s.config.templateId)} not found or archived`);
      else if (t && t.channel !== (s.type === 'send_email' ? 'email' : 'sms')) issues.push(`${at}: template ${t.id} is for ${t.channel}`);
    }
    if (s.type === 'notify_user' && s.config.userId && users.get(String(s.config.userId))?.status !== 'active') issues.push(`${at}: user ${String(s.config.userId)} is not active`);
    if (s.type === 'wait' && (typeof s.config.days !== 'number' || s.config.days <= 0)) issues.push(`${at}: days must be a positive number`);
  });
  if (w.steps.at(-1)?.type === 'wait') issues.push('Last step is a wait, which does nothing');
  return issues;
}

export const createWorkflow = defineAction({
  id: 'workflows.create',
  ref: 'M16.A01',
  title: 'Create workflow',
  description:
    'Create a draft automation. Add steps with workflows.addStep (send_email, send_sms, create_task, wait, add_tag, update_lead_status, notify_user), ' +
    'connect an event trigger (triggers.bindWorkflow), then publish. Not for one-off sends (email.send / campaigns).',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), description: z.string().trim().optional() }),
  output: workflowSchema,
  example: { name: 'New lead nurture', description: 'Text, wait, then create a call task' },
  handler({ name, description }, ctx) {
    if (workflowsOf(ctx).all().some((w) => w.name.toLowerCase() === name.toLowerCase())) conflict(`Workflow "${name}" already exists`);
    const at = now(ctx);
    const w = workflowsOf(ctx).insert({ id: ctx.ids.next('wfl'), name, description: description ?? null, status: 'draft', steps: [], version: 0, publishedAt: null, createdAt: at, updatedAt: at });
    return ok(w, `Created draft workflow ${w.name}`, [{ type: 'workflow', id: w.id, op: 'create' }]);
  },
});

export const getWorkflow = getAction({ ...base, id: 'workflows.get', ref: 'M16.A02', title: 'Get workflow definition', description: 'Fetch a workflow with its ordered steps and status.', example: 'wfl_0001' });

export const listWorkflows = searchAction({
  ...base,
  id: 'workflows.list',
  ref: 'M16.A03',
  title: 'List workflows',
  description: 'List automations by name and status.',
  text: (w) => [w.name, w.description],
  filters: { status: z.enum(['draft', 'published', 'paused']).optional() },
  match: (w, f) => !f.status || w.status === f.status,
});

export const addWorkflowStep = updateAction({
  ...base,
  id: 'workflows.addStep',
  ref: 'M16.A04',
  title: 'Add workflow step',
  description: 'Add a step at the end or at a 1-based position. Config by type: send_email/send_sms {templateId}, create_task {title, dueInDays?}, wait {days}, add_tag {tag}, update_lead_status {status}, notify_user {userId, message?}.',
  fields: { type: stepTypeSchema, config: configSchema.default({}), position: z.number().int().min(1).optional() },
  example: { workflowId: 'wfl_0002', type: 'create_task', config: { title: 'Call new lead', dueInDays: 1 } },
  apply(w, { type, config, position }, ctx) {
    editable(w);
    const steps = [...w.steps];
    steps.splice((position ?? steps.length + 1) - 1, 0, { id: ctx.ids.next('wfs'), type, config });
    return { steps };
  },
  summary: (w) => `${w.name}: ${w.steps.map((s) => s.type).join(' → ')}`,
});

export const updateWorkflowStep = updateAction({
  ...base,
  id: 'workflows.updateStep',
  ref: 'M16.A05',
  title: 'Update workflow step',
  description: "Change a step's settings (merged with the existing config).",
  fields: { stepId: z.string(), config: configSchema },
  example: { workflowId: 'wfl_0002', stepId: 'wfs_0003', config: { days: 2 } },
  apply(w, { stepId, config }) {
    editable(w);
    check(w.steps.some((s) => s.id === stepId), `${w.name} has no step ${stepId}`, { steps: w.steps.map((s) => `${s.id} ${s.type}`) });
    return { steps: w.steps.map((s) => (s.id === stepId ? { ...s, config: { ...s.config, ...config } } : s)) };
  },
  summary: (w) => `Updated a step of ${w.name}`,
});

export const removeWorkflowStep = updateAction({
  ...base,
  id: 'workflows.removeStep',
  ref: 'M16.A06',
  title: 'Remove workflow step',
  description: 'Delete a step from a draft or paused workflow.',
  risk: { destructive: true },
  fields: { stepId: z.string() },
  example: { workflowId: 'wfl_0002', stepId: 'wfs_0004' },
  apply(w, { stepId }) {
    editable(w);
    check(w.steps.some((s) => s.id === stepId), `${w.name} has no step ${stepId}`);
    return { steps: w.steps.filter((s) => s.id !== stepId) };
  },
  summary: (w) => `${w.name}: ${w.steps.map((s) => s.type).join(' → ') || 'no steps'}`,
});

export const validateWorkflow = defineAction({
  id: 'workflows.validate',
  ref: 'M16.A07',
  title: 'Validate workflow',
  description: 'Check a workflow can be published: it has steps, each has its required settings, and referenced templates/users exist.',
  kind: 'read',
  input: z.object({ workflowId: z.string() }),
  output: z.object({ valid: z.boolean(), issues: z.array(z.string()) }),
  example: { workflowId: 'wfl_0002' },
  handler({ workflowId }, ctx) {
    const w = mustGet(workflowsOf(ctx), workflowId, 'workflow');
    const issues = issuesOf(ctx, w);
    return ok({ valid: issues.length === 0, issues }, issues.length ? `${w.name} has ${issues.length} issue(s): ${issues.join('; ')}` : `${w.name} is valid`);
  },
});

export const publishWorkflow = transitionAction({
  ...base,
  id: 'workflows.publish',
  ref: 'M16.A08',
  title: 'Publish workflow',
  description: 'Turn a valid workflow on. From now on its triggers run it and it can message customers.',
  risk: { external: true },
  from: ['draft', 'paused'],
  to: 'published',
  example: { workflowId: 'wfl_0002' },
  guard(w, _i, ctx) {
    const issues = issuesOf(ctx, w);
    check(issues.length === 0, `${w.name} is not valid: ${issues.join('; ')}`, { issues });
  },
  extra: (w, _i, ctx) => ({ publishedAt: now(ctx), version: w.version + 1 }),
  summary: (w) => `Published ${w.name} (version ${w.version})`,
});

export const pauseWorkflow = transitionAction({
  ...base,
  id: 'workflows.pause',
  ref: 'M16.A09',
  title: 'Pause workflow',
  description: 'Stop a published workflow from starting new runs. It can be edited and republished.',
  from: ['published'],
  to: 'paused',
  example: { workflowId: 'wfl_0001' },
  summary: (w) => `Paused ${w.name}`,
});

export const workflowExecutionHistory = defineAction({
  id: 'workflows.executionHistory',
  ref: 'M16.A10',
  title: 'Get workflow execution history',
  description: 'Recent runs of a workflow (newest first) with status, trigger, contact, steps completed and any error, plus success counts.',
  kind: 'read',
  input: z.object({ workflowId: z.string(), status: z.enum(['running', 'completed', 'failed']).optional(), since: dateInput.optional(), limit: limitInput }),
  output: z.object({ items: z.array(workflowRunSchema), total: z.number().int(), counts: z.record(z.string(), z.number().int()) }),
  example: { workflowId: 'wfl_0001' },
  handler({ workflowId, status, since, limit }, ctx) {
    const w = mustGet(workflowsOf(ctx), workflowId, 'workflow');
    const runs = workflowRunsOf(ctx).all().filter((r) => r.workflowId === workflowId && (!since || r.startedAt >= since)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    const counts: Record<string, number> = {};
    for (const r of runs) counts[r.status] = (counts[r.status] ?? 0) + 1;
    const items = runs.filter((r) => !status || r.status === status);
    return ok({ items: items.slice(0, limit), total: items.length, counts }, `${w.name}: ${runs.length} runs (${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ')})`);
  },
});
