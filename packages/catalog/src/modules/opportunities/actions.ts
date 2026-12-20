import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, currency, dateInput, inRange, money, now } from '../../shared/kit';
import { activeContact, activeUser, lookup } from '../../shared/refs';
import { opportunitiesOf, opportunitySchema, type Opportunity } from './entity';

const base = { noun: 'opportunity', nounPlural: 'opportunities', rows: opportunitiesOf, schema: opportunitySchema, label: (o: Opportunity) => o.name, idKey: 'opportunityId' };

type PipelineRef = { id: string; name: string; archivedAt: string | null; stages: Array<{ id: string; name: string }> };
const getPipeline = async (ctx: ActionContext, pipelineId: string) => (await lookup(ctx, 'pipelines.get', { pipelineId })) as unknown as PipelineRef;

export const createOpportunity = defineAction({
  id: 'opportunities.create',
  ref: 'M04.A01',
  title: 'Create opportunity',
  description:
    'Create a deal for a contact. Defaults to the first active pipeline and its first stage. ' +
    'For a lead, prefer leads.convert, which creates the deal and closes the lead.',
  kind: 'create',
  input: z.object({
    name: z.string().trim().min(1).describe('Deal name, e.g. "Acme — annual plan"'),
    contactId: z.string(),
    value: money.default(0),
    currency,
    pipelineId: z.string().optional(),
    stageId: z.string().optional(),
    ownerId: z.string().optional(),
    companyId: z.string().optional(),
    leadId: z.string().optional(),
    expectedCloseDate: dateInput.optional(),
  }),
  output: opportunitySchema,
  example: { name: 'Globex — onboarding', contactId: 'con_0002', value: 4500 },
  async handler(input, ctx) {
    const contact = await activeContact(ctx, input.contactId);
    if (input.ownerId) await activeUser(ctx, input.ownerId);
    if (input.companyId) await lookup(ctx, 'companies.get', { companyId: input.companyId });

    const pipelineId =
      input.pipelineId ??
      ctx.store.collection<PipelineRef & { createdAt: string }>('pipelines').all().filter((p) => !p.archivedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]?.id;
    check(pipelineId, 'There is no active pipeline; create one with pipelines.create');
    const pipeline = await getPipeline(ctx, pipelineId);
    check(!pipeline.archivedAt, `Pipeline ${pipeline.name} is archived`);
    const stageId = input.stageId ?? pipeline.stages[0]?.id;
    check(stageId && pipeline.stages.some((s) => s.id === stageId), `Stage ${input.stageId} is not in ${pipeline.name}`);

    const at = now(ctx);
    const opp = opportunitiesOf(ctx).insert({
      id: ctx.ids.next('opp'),
      name: input.name,
      contactId: contact.id,
      companyId: input.companyId ?? null,
      leadId: input.leadId ?? null,
      pipelineId,
      stageId,
      value: input.value,
      currency: input.currency,
      status: 'open',
      ownerId: input.ownerId ?? null,
      expectedCloseDate: input.expectedCloseDate ?? null,
      lostReason: null,
      closedAt: null,
      createdAt: at,
      updatedAt: at,
    });
    const stage = pipeline.stages.find((s) => s.id === stageId)!.name;
    return ok(opp, `Created deal ${opp.name} for ${contact.name}: ${opp.currency} ${opp.value} in ${pipeline.name} / ${stage}`, [{ type: 'opportunity', id: opp.id, op: 'create' }]);
  },
});

export const getOpportunity = getAction({
  ...base,
  id: 'opportunities.get',
  ref: 'M04.A02',
  title: 'Get opportunity details',
  description: 'Fetch one deal (opportunity) by id with value, stage, owner and status.',
  example: 'opp_0001',
});

export const searchOpportunities = searchAction({
  ...base,
  id: 'opportunities.search',
  ref: 'M04.A03',
  title: 'Search opportunities',
  description: 'Find deals by name and filters: status, pipeline, stage, owner, contact, minimum value, expected close window.',
  text: (o) => [o.name],
  filters: {
    status: z.enum(['open', 'won', 'lost']).optional(),
    pipelineId: z.string().optional(),
    stageId: z.string().optional(),
    ownerId: z.string().optional(),
    contactId: z.string().optional(),
    minValue: z.number().optional(),
    closingAfter: dateInput.optional(),
    closingBefore: dateInput.optional(),
  },
  match: (o, f) =>
    (!f.status || o.status === f.status) &&
    (!f.pipelineId || o.pipelineId === f.pipelineId) &&
    (!f.stageId || o.stageId === f.stageId) &&
    (!f.ownerId || o.ownerId === f.ownerId) &&
    (!f.contactId || o.contactId === f.contactId) &&
    (f.minValue === undefined || o.value >= f.minValue) &&
    inRange(o.expectedCloseDate, f.closingAfter, f.closingBefore),
  sort: (a, b) => b.value - a.value,
  example: { status: 'open' },
});

export const updateOpportunityValue = updateAction({
  ...base,
  id: 'opportunities.updateValue',
  ref: 'M04.A04',
  title: 'Update opportunity value',
  description: "Change a deal's value (and optionally currency).",
  fields: { value: money, currency: z.string().length(3).toUpperCase().optional() },
  example: { opportunityId: 'opp_0001', value: 15000 },
  apply: (o, { value, currency: cur }) => (o.value === value && (!cur || cur === o.currency) ? null : { value, currency: cur ?? o.currency }),
  summary: (o) => `${o.name} is now worth ${o.currency} ${o.value}`,
});

export const moveOpportunityStage = updateAction({
  ...base,
  id: 'opportunities.moveToStage',
  ref: 'M04.A05',
  title: 'Move opportunity to stage',
  description: 'Move an open deal to another stage of its pipeline (use pipelines.get for stage ids). Not for winning/losing (opportunities.markWon / markLost).',
  kind: 'transition',
  fields: { stageId: z.string() },
  example: { opportunityId: 'opp_0002', stageId: 'stg_0003' },
  async apply(o, { stageId }, ctx) {
    if (o.stageId === stageId) return null;
    check(o.status === 'open', `${o.name} is ${o.status}; reopen it first`);
    const pipeline = await getPipeline(ctx, o.pipelineId);
    check(pipeline.stages.some((s) => s.id === stageId), `Stage ${stageId} is not in ${pipeline.name}`, { stages: pipeline.stages });
    return { stageId };
  },
  summary: (o) => `${o.name} moved to stage ${o.stageId}`,
});

export const assignOpportunityOwner = updateAction({
  ...base,
  id: 'opportunities.assignOwner',
  ref: 'M04.A06',
  title: 'Assign opportunity owner',
  description: 'Make an active user the owner of a deal.',
  fields: { ownerId: z.string() },
  example: { opportunityId: 'opp_0002', ownerId: 'usr_0002' },
  async apply(o, { ownerId }, ctx) {
    if (o.ownerId === ownerId) return null;
    await activeUser(ctx, ownerId);
    return { ownerId };
  },
  summary: (o) => `${o.name} is now owned by ${o.ownerId}`,
});

export const setExpectedCloseDate = updateAction({
  ...base,
  id: 'opportunities.setExpectedCloseDate',
  ref: 'M04.A07',
  title: 'Set expected close date',
  description: 'Set when an open deal is expected to close.',
  fields: { expectedCloseDate: dateInput },
  example: { opportunityId: 'opp_0001', expectedCloseDate: '2027-01-15' },
  apply(o, { expectedCloseDate }) {
    check(o.status === 'open', `${o.name} is already ${o.status}`);
    return o.expectedCloseDate === expectedCloseDate ? null : { expectedCloseDate };
  },
  summary: (o) => `${o.name} expected to close ${o.expectedCloseDate?.slice(0, 10)}`,
});

export const markOpportunityWon = transitionAction({
  ...base,
  id: 'opportunities.markWon',
  ref: 'M04.A08',
  title: 'Mark opportunity won',
  description: 'Close an open deal as won, optionally with the final value.',
  from: ['open'],
  to: 'won',
  fields: { finalValue: money.optional() },
  example: { opportunityId: 'opp_0001' },
  extra: (o, { finalValue }, ctx) => ({ closedAt: now(ctx), value: finalValue ?? o.value, lostReason: null }),
  summary: (o) => `${o.name} won (${o.currency} ${o.value})`,
});

export const markOpportunityLost = transitionAction({
  ...base,
  id: 'opportunities.markLost',
  ref: 'M04.A09',
  title: 'Mark opportunity lost',
  description: 'Close an open deal as lost with a reason (e.g. "price", "chose competitor", "no budget").',
  from: ['open'],
  to: 'lost',
  fields: { reason: z.string().trim().min(2) },
  example: { opportunityId: 'opp_0002', reason: 'Chose a competitor' },
  extra: (_o, { reason }, ctx) => ({ closedAt: now(ctx), lostReason: reason }),
  summary: (o) => `${o.name} lost: ${o.lostReason}`,
});

export const reopenOpportunity = transitionAction({
  ...base,
  id: 'opportunities.reopen',
  ref: 'M04.A10',
  title: 'Reopen closed opportunity',
  description: 'Reopen a won or lost deal so it is open again in its current stage.',
  from: ['won', 'lost'],
  to: 'open',
  example: { opportunityId: 'opp_0004' },
  extra: () => ({ closedAt: null, lostReason: null }),
  summary: (o) => `${o.name} reopened`,
});
