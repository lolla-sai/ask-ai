import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, updateAction } from '../../shared/actions';
import { check, dateInput, limitInput, mustGet, now } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { matchesAll, ruleSchema } from '../../shared/rules';
import { eventTypes, eventTypeSchema, firingSchema, firingsOf, triggerSchema, triggersOf, type Trigger } from './entity';

const base = { noun: 'trigger', rows: triggersOf, schema: triggerSchema, label: (t: Trigger) => t.name, idKey: 'triggerId' };

export const createTrigger = defineAction({
  id: 'triggers.create',
  ref: 'M17.A01',
  title: 'Create event trigger',
  description: `Create a disabled trigger that starts a workflow when an event happens. Events: ${eventTypes.join(', ')}. Optional conditions filter the event payload (e.g. {field:"source",op:"eq",value:"facebook"}).`,
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), eventType: eventTypeSchema, conditions: z.array(ruleSchema).default([]), workflowId: z.string().optional() }),
  output: triggerSchema,
  example: { name: 'Facebook leads → nurture', eventType: 'lead.created', conditions: [{ field: 'source', op: 'eq', value: 'facebook' }], workflowId: 'wfl_0001' },
  async handler(input, ctx) {
    if (input.workflowId) await lookup(ctx, 'workflows.get', { workflowId: input.workflowId });
    const at = now(ctx);
    const t = triggersOf(ctx).insert({ id: ctx.ids.next('trg'), name: input.name, eventType: input.eventType, conditions: input.conditions, workflowId: input.workflowId ?? null, enabled: false, createdAt: at, updatedAt: at });
    return ok(t, `Created trigger ${t.name} on ${t.eventType} (disabled; use triggers.enable)`, [{ type: 'trigger', id: t.id, op: 'create' }]);
  },
});

export const getTrigger = getAction({ ...base, id: 'triggers.get', ref: 'M17.A02', title: 'Get trigger configuration', description: 'Fetch a trigger: event type, conditions, bound workflow and whether it is enabled.', example: 'trg_0001' });

export const listTriggers = searchAction({
  ...base,
  id: 'triggers.list',
  ref: 'M17.A03',
  title: 'List event triggers',
  description: 'List triggers by name, event type, bound workflow or enabled state.',
  text: (t) => [t.name, t.eventType],
  filters: { eventType: eventTypeSchema.optional(), workflowId: z.string().optional(), enabled: z.boolean().optional() },
  match: (t, f) => (!f.eventType || t.eventType === f.eventType) && (!f.workflowId || t.workflowId === f.workflowId) && (f.enabled === undefined || t.enabled === f.enabled),
});

export const setTriggerEventType = updateAction({
  ...base,
  id: 'triggers.setEventType',
  ref: 'M17.A04',
  title: 'Set trigger event type',
  description: 'Change which event a trigger listens for. Conditions are kept; check they still make sense.',
  fields: { eventType: eventTypeSchema },
  example: { triggerId: 'trg_0001', eventType: 'form.submitted' },
  apply: (t, { eventType }) => (t.eventType === eventType ? null : { eventType }),
  summary: (t) => `${t.name} now listens for ${t.eventType}`,
});

export const updateTriggerConditions = updateAction({
  ...base,
  id: 'triggers.updateConditions',
  ref: 'M17.A05',
  title: 'Update trigger conditions',
  description: 'Replace the conditions an event must meet to fire the trigger (empty list = every event of that type).',
  fields: { conditions: z.array(ruleSchema) },
  example: { triggerId: 'trg_0001', conditions: [{ field: 'source', op: 'in', value: ['facebook', 'google_ads'] }] },
  apply: (_t, { conditions }) => ({ conditions }),
  summary: (t) => `${t.name}: ${t.conditions.length} condition(s)`,
});

export const bindTriggerWorkflow = updateAction({
  ...base,
  id: 'triggers.bindWorkflow',
  ref: 'M17.A06',
  title: 'Bind trigger to workflow',
  description: 'Choose the workflow a trigger starts.',
  kind: 'link',
  fields: { workflowId: z.string() },
  example: { triggerId: 'trg_0002', workflowId: 'wfl_0001' },
  async apply(t, { workflowId }, ctx) {
    if (t.workflowId === workflowId) return null;
    await lookup(ctx, 'workflows.get', { workflowId });
    return { workflowId };
  },
  summary: (t) => `${t.name} starts workflow ${t.workflowId}`,
});

export const enableTrigger = updateAction({
  ...base,
  id: 'triggers.enable',
  ref: 'M17.A07',
  title: 'Enable trigger',
  description: 'Turn a trigger on. It needs a bound, published workflow. Real events will then start runs (customer-visible if the workflow messages people).',
  risk: { external: true },
  fields: {},
  example: { triggerId: 'trg_0003' },
  async apply(t, _i, ctx) {
    if (t.enabled) return null;
    check(t.workflowId, `${t.name} has no workflow; use triggers.bindWorkflow`);
    const wf = await lookup(ctx, 'workflows.get', { workflowId: t.workflowId });
    check(wf.status === 'published', `Workflow ${String(wf.name)} is ${String(wf.status)}; publish it first`);
    return { enabled: true };
  },
  summary: (t) => `${t.name} enabled`,
});

export const disableTrigger = updateAction({
  ...base,
  id: 'triggers.disable',
  ref: 'M17.A08',
  title: 'Disable trigger',
  description: 'Turn a trigger off. Runs already started continue.',
  fields: {},
  example: { triggerId: 'trg_0001' },
  apply: (t) => (t.enabled ? { enabled: false } : null),
  summary: (t) => `${t.name} disabled`,
});

export const testTrigger = defineAction({
  id: 'triggers.test',
  ref: 'M17.A09',
  title: 'Test trigger with sample event',
  description: 'Check whether a sample event payload would fire a trigger and which workflow it would start. Recorded as a test firing; no workflow actually runs.',
  kind: 'read',
  input: z.object({ triggerId: z.string(), payload: z.record(z.string(), z.unknown()).describe('Sample event fields, e.g. {"source":"facebook","status":"new"}') }),
  output: z.object({ matched: z.boolean(), failedConditions: z.array(ruleSchema), wouldStartWorkflowId: z.string().nullable(), firing: firingSchema }),
  example: { triggerId: 'trg_0001', payload: { source: 'facebook', status: 'new' } },
  handler({ triggerId, payload }, ctx) {
    const t = mustGet(triggersOf(ctx), triggerId, 'trigger');
    const row = { id: 'sample', ...payload };
    const failed = t.conditions.filter((c) => !matchesAll(row, [c], 'all', ctx));
    const matched = failed.length === 0;
    const firing = firingsOf(ctx).insert({ id: ctx.ids.next('trf'), triggerId, eventType: t.eventType, payload, matched, test: true, workflowId: matched ? t.workflowId : null, firedAt: now(ctx) });
    return ok({ matched, failedConditions: failed, wouldStartWorkflowId: matched ? t.workflowId : null, firing }, matched ? `${t.name} would fire${t.workflowId ? ` and start ${t.workflowId}` : ' (no workflow bound)'}` : `${t.name} would not fire: ${failed.length} condition(s) failed`);
  },
});

export const triggerFiringHistory = defineAction({
  id: 'triggers.firingHistory',
  ref: 'M17.A10',
  title: 'Get trigger firing history',
  description: 'Events a trigger received (newest first), whether each matched its conditions and which workflow ran. Excludes tests unless includeTests.',
  kind: 'read',
  input: z.object({ triggerId: z.string(), since: dateInput.optional(), includeTests: z.boolean().default(false), limit: limitInput }),
  output: z.object({ items: z.array(firingSchema), total: z.number().int(), matched: z.number().int() }),
  example: { triggerId: 'trg_0001' },
  handler({ triggerId, since, includeTests, limit }, ctx) {
    const t = mustGet(triggersOf(ctx), triggerId, 'trigger');
    const items = firingsOf(ctx).all().filter((f) => f.triggerId === triggerId && (includeTests || !f.test) && (!since || f.firedAt >= since)).sort((a, b) => b.firedAt.localeCompare(a.firedAt));
    const matched = items.filter((f) => f.matched).length;
    return ok({ items: items.slice(0, limit), total: items.length, matched }, `${t.name}: ${items.length} events, ${matched} matched`);
  },
});
