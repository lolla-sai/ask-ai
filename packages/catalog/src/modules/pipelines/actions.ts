import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { archiveAction, getAction, searchAction, updateAction } from '../../shared/actions';
import { check, conflict, now, reorder } from '../../shared/kit';
import { DEFAULT_STAGES, pipelineSchema, pipelinesOf, type Pipeline, type Stage } from './entity';

const base = { noun: 'pipeline', rows: pipelinesOf, schema: pipelineSchema, label: (p: Pipeline) => p.name, idKey: 'pipelineId' };

/** Read-only join: open deals per stage. */
const openDeals = (ctx: ActionContext, pipelineId: string) =>
  ctx.store
    .collection<{ id: string; pipelineId: string; stageId: string; status: string }>('opportunities')
    .all()
    .filter((o) => o.pipelineId === pipelineId && o.status === 'open');

function stageOf(p: Pipeline, stageId: string): Stage {
  const stage = p.stages.find((s) => s.id === stageId);
  check(stage, `Stage ${stageId} is not in pipeline ${p.name}`, { stages: p.stages.map((s) => `${s.id} ${s.name}`) });
  return stage;
}

export const createPipeline = defineAction({
  id: 'pipelines.create',
  ref: 'M05.A01',
  title: 'Create pipeline',
  description: 'Create a sales pipeline with ordered stages (default: New, Qualified, Proposal, Negotiation). Won/lost are deal outcomes, not stages.',
  kind: 'create',
  input: z.object({
    name: z.string().trim().min(1),
    stages: z.array(z.object({ name: z.string().trim().min(1), winProbability: z.number().int().min(0).max(100).optional() })).min(1).optional(),
  }),
  output: pipelineSchema,
  example: { name: 'Partnerships', stages: [{ name: 'Intro' }, { name: 'Pilot', winProbability: 50 }] },
  handler(input, ctx) {
    if (pipelinesOf(ctx).all().some((p) => !p.archivedAt && p.name.toLowerCase() === input.name.toLowerCase())) conflict(`Pipeline ${input.name} already exists`);
    const specs = input.stages ?? DEFAULT_STAGES.map(([name, winProbability]) => ({ name, winProbability }));
    const at = now(ctx);
    const pipeline = pipelinesOf(ctx).insert({
      id: ctx.ids.next('pip'),
      name: input.name,
      stages: specs.map((s, i) => ({ id: ctx.ids.next('stg'), name: s.name, winProbability: s.winProbability ?? Math.round(((i + 1) / (specs.length + 1)) * 100) })),
      createdAt: at,
      updatedAt: at,
      archivedAt: null,
    });
    return ok(pipeline, `Created pipeline ${pipeline.name} with stages ${pipeline.stages.map((s) => s.name).join(' → ')}`, [{ type: 'pipeline', id: pipeline.id, op: 'create' }]);
  },
});

export const getPipeline = getAction({
  ...base,
  id: 'pipelines.get',
  ref: 'M05.A02',
  title: 'Get pipeline configuration',
  description: 'Fetch a pipeline with its ordered stages (ids, names, win probabilities). Use it to find a stage id before moving a deal.',
  example: 'pip_0001',
});

export const listPipelines = searchAction({
  ...base,
  id: 'pipelines.list',
  ref: 'M05.A03',
  title: 'List pipelines',
  description: 'List sales pipelines with their stages.',
  archivable: true,
  text: (p) => [p.name, ...p.stages.map((s) => s.name)],
});

export const renamePipeline = updateAction({
  ...base,
  id: 'pipelines.rename',
  ref: 'M05.A04',
  title: 'Rename pipeline',
  description: 'Change a pipeline name. Not for stages (pipelines.renameStage).',
  fields: { name: z.string().trim().min(1) },
  example: { pipelineId: 'pip_0001', name: 'New Business' },
  apply: (p, { name }) => (p.name === name ? null : { name }),
  summary: (p) => `Pipeline renamed to ${p.name}`,
});

export const archivePipeline = archiveAction({
  ...base,
  id: 'pipelines.archive',
  ref: 'M05.A05',
  title: 'Archive pipeline',
  description: 'Archive a pipeline. Fails while it still has open deals; move or close them first.',
  example: { pipelineId: 'pip_0002' },
  guard(p, ctx) {
    const open = openDeals(ctx, p.id).length;
    check(open === 0, `${p.name} still has ${open} open deals; move or close them first`);
  },
});

export const addStage = updateAction({
  ...base,
  id: 'pipelines.addStage',
  ref: 'M05.A06',
  title: 'Add pipeline stage',
  description: 'Add a stage to a pipeline, at the end or at a 1-based position.',
  fields: {
    name: z.string().trim().min(1),
    winProbability: z.number().int().min(0).max(100).default(50),
    position: z.number().int().min(1).optional().describe('1 = first; omit to add at the end'),
  },
  example: { pipelineId: 'pip_0001', name: 'Contract Sent', winProbability: 90 },
  apply(p, input, ctx) {
    if (p.stages.some((s) => s.name.toLowerCase() === input.name.toLowerCase())) conflict(`${p.name} already has a stage named ${input.name}`);
    const stages = [...p.stages];
    stages.splice((input.position ?? stages.length + 1) - 1, 0, { id: ctx.ids.next('stg'), name: input.name, winProbability: input.winProbability });
    return { stages };
  },
  summary: (p) => `${p.name} stages: ${p.stages.map((s) => s.name).join(' → ')}`,
});

export const renameStage = updateAction({
  ...base,
  id: 'pipelines.renameStage',
  ref: 'M05.A07',
  title: 'Rename pipeline stage',
  description: 'Rename one stage of a pipeline. Deals in it keep their stage.',
  fields: { stageId: z.string(), name: z.string().trim().min(1) },
  example: { pipelineId: 'pip_0001', stageId: 'stg_0003', name: 'Proposal Sent' },
  apply(p, { stageId, name }) {
    if (stageOf(p, stageId).name === name) return null;
    return { stages: p.stages.map((s) => (s.id === stageId ? { ...s, name } : s)) };
  },
  summary: (p) => `${p.name} stages: ${p.stages.map((s) => s.name).join(' → ')}`,
});

export const reorderStages = updateAction({
  ...base,
  id: 'pipelines.reorderStages',
  ref: 'M05.A08',
  title: 'Reorder pipeline stages',
  description: 'Set the order of all stages by listing every stage id in the new order.',
  fields: { order: z.array(z.string()).min(1).describe('Every stage id, in the new order') },
  example: { pipelineId: 'pip_0001', order: ['stg_0001', 'stg_0003', 'stg_0002', 'stg_0004'] },
  apply: (p, { order }) => ({ stages: reorder(p.stages, order, 'stage') }),
  summary: (p) => `${p.name} stages: ${p.stages.map((s) => s.name).join(' → ')}`,
});

export const removeStage = updateAction({
  ...base,
  id: 'pipelines.removeStage',
  ref: 'M05.A09',
  title: 'Remove empty pipeline stage',
  description: 'Delete a stage that has no open deals. A pipeline keeps at least one stage.',
  risk: { destructive: true },
  fields: { stageId: z.string() },
  example: { pipelineId: 'pip_0001', stageId: 'stg_0004' },
  apply(p, { stageId }, ctx) {
    const stage = stageOf(p, stageId);
    const inStage = openDeals(ctx, p.id).filter((o) => o.stageId === stageId).length;
    check(inStage === 0, `${stage.name} has ${inStage} open deals; move them first`);
    check(p.stages.length > 1, 'A pipeline needs at least one stage');
    return { stages: p.stages.filter((s) => s.id !== stageId) };
  },
  summary: (p) => `${p.name} stages: ${p.stages.map((s) => s.name).join(' → ')}`,
});

export const setStageProbability = updateAction({
  ...base,
  id: 'pipelines.setStageProbability',
  ref: 'M05.A10',
  title: 'Set stage win probability',
  description: 'Set the win probability (0–100%) used to weight deals in a stage for forecasts.',
  fields: { stageId: z.string(), winProbability: z.number().int().min(0).max(100) },
  example: { pipelineId: 'pip_0001', stageId: 'stg_0002', winProbability: 40 },
  apply(p, { stageId, winProbability }) {
    if (stageOf(p, stageId).winProbability === winProbability) return null;
    return { stages: p.stages.map((s) => (s.id === stageId ? { ...s, winProbability } : s)) };
  },
  summary: (p) => `${p.name}: ${p.stages.map((s) => `${s.name} ${s.winProbability}%`).join(', ')}`,
});
