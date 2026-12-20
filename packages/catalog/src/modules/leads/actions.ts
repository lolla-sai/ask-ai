import { z } from 'zod';
import { defineAction, ok, type AffectedRecord } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, conflict, dateInput, inRange, money, now } from '../../shared/kit';
import { activeContact, activeUser, lookup, perform } from '../../shared/refs';
import { leadSchema, leadsOf, leadStatusSchema, OPEN_LEAD, type Lead } from './entity';

const base = { noun: 'lead', rows: leadsOf, schema: leadSchema, label: (l: Lead) => l.name, idKey: 'leadId' };
const isOpen = (l: Lead) => (OPEN_LEAD as readonly string[]).includes(l.status);
const source = z.string().trim().toLowerCase().transform((v) => v.replace(/\s+/g, '_')).describe('e.g. facebook, google_ads, website, referral');

export const createLead = defineAction({
  id: 'leads.create',
  ref: 'M03.A01',
  title: 'Create lead',
  description:
    'Capture a prospect. Give contactId for an existing person, or a name and email: an existing contact with that ' +
    'email is reused, otherwise a contact is created. One open lead per contact. Not for qualified deals (opportunities.create).',
  kind: 'create',
  input: z.object({
    contactId: z.string().optional(),
    firstName: z.string().trim().min(1).optional(),
    lastName: z.string().trim().optional(),
    email: z.email().toLowerCase().optional(),
    phone: z.string().trim().min(5).optional(),
    companyName: z.string().trim().optional(),
    interest: z.string().trim().optional().describe('What they are interested in'),
    estimatedValue: money.optional(),
    source: source.optional(),
    campaignId: z.string().optional(),
    ownerId: z.string().optional(),
  }),
  output: leadSchema,
  example: { firstName: 'Nina', lastName: 'Rossi', email: 'nina@rossi.design', source: 'website', interest: 'Website redesign' },
  async handler(input, ctx) {
    const affected: AffectedRecord[] = [];
    let contactId = input.contactId;
    if (!contactId) {
      check(input.firstName || input.email, 'Give contactId, or at least a first name or email for the new lead');
      const found = input.email ? ((await lookup(ctx, 'contacts.search', { query: input.email })).items as Array<{ id: string; email: string | null }>) : [];
      contactId = found.find((c) => c.email === input.email)?.id;
      if (!contactId) {
        const created = await perform(ctx, 'contacts.create', {
          firstName: input.firstName ?? input.email!.split('@')[0],
          lastName: input.lastName,
          email: input.email,
          phone: input.phone,
          ownerId: input.ownerId,
        });
        contactId = String(created.id);
        affected.push({ type: 'contact', id: contactId, op: 'create' });
      }
    }
    const contact = await activeContact(ctx, contactId);
    if (input.ownerId) await activeUser(ctx, input.ownerId);
    const open = leadsOf(ctx).all().find((l) => l.contactId === contact.id && isOpen(l));
    if (open) conflict(`${contact.name} already has an open lead (${open.id})`, { leadId: open.id });

    const at = now(ctx);
    const lead = leadsOf(ctx).insert({
      id: ctx.ids.next('led'),
      contactId: contact.id,
      name: contact.name,
      email: contact.email,
      companyName: input.companyName ?? null,
      interest: input.interest ?? null,
      estimatedValue: input.estimatedValue ?? null,
      status: 'new',
      source: input.source ?? null,
      campaignId: input.campaignId ?? null,
      ownerId: input.ownerId ?? null,
      score: 0,
      qualification: {},
      disqualifyReason: null,
      opportunityId: null,
      convertedAt: null,
      createdAt: at,
      updatedAt: at,
    });
    affected.push({ type: 'lead', id: lead.id, op: 'create' });
    return ok(lead, `Created lead ${lead.name}${lead.source ? ` from ${lead.source}` : ''} (${lead.id})`, affected);
  },
});

export const getLead = getAction({
  ...base,
  id: 'leads.get',
  ref: 'M03.A02',
  title: 'Get lead details',
  description: 'Fetch one lead by id: status, source, owner, score, qualification answers and its contactId.',
  example: 'led_0001',
});

export const searchLeads = searchAction({
  ...base,
  id: 'leads.search',
  ref: 'M03.A03',
  title: 'Search leads',
  description:
    'Find leads by name/email/company text and filters: status (or openOnly), owner, unassigned, source, campaign, ' +
    'creation window, minimum score. Use conversations.search with the contactIds to check who replied. Not for customers (contacts.search).',
  text: (l) => [l.name, l.email, l.companyName, l.interest],
  filters: {
    status: leadStatusSchema.optional(),
    openOnly: z.boolean().optional().describe('Only new, contacted or qualified leads'),
    ownerId: z.string().optional(),
    unassigned: z.boolean().optional(),
    source: source.optional(),
    campaignId: z.string().optional(),
    createdAfter: dateInput.optional(),
    createdBefore: dateInput.optional(),
    minScore: z.number().int().optional(),
  },
  match: (l, f) =>
    (!f.status || l.status === f.status) &&
    (!f.openOnly || isOpen(l)) &&
    (!f.ownerId || l.ownerId === f.ownerId) &&
    (!f.unassigned || l.ownerId === null) &&
    (!f.source || l.source === f.source) &&
    (!f.campaignId || l.campaignId === f.campaignId) &&
    inRange(l.createdAt, f.createdAfter, f.createdBefore) &&
    (f.minScore === undefined || l.score >= f.minScore),
  sort: (a, b) => b.createdAt.localeCompare(a.createdAt),
  example: { openOnly: true, createdAfter: '2026-12-10' },
});

export const updateLead = updateAction({
  ...base,
  id: 'leads.update',
  ref: 'M03.A04',
  title: 'Update lead details',
  description: "Change a lead's company name, interest, estimated value or status (new/contacted/qualified). Person details live on the contact (contacts.update).",
  fields: {
    companyName: z.string().trim().optional(),
    interest: z.string().trim().optional(),
    estimatedValue: money.optional(),
    status: z.enum(['new', 'contacted', 'qualified']).optional(),
  },
  example: { leadId: 'led_0004', interest: 'Annual plan', estimatedValue: 6000 },
  apply(lead, input) {
    if (input.status) check(isOpen(lead), `${lead.name} is ${lead.status}; it can no longer change status here`);
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return Object.keys(patch).length ? patch : null;
  },
  summary: (l) => `Updated lead ${l.name}`,
});

export const assignLeadOwner = updateAction({
  ...base,
  id: 'leads.assignOwner',
  ref: 'M03.A05',
  title: 'Assign lead owner',
  description: 'Route a lead to an active user (sales rep). Use teams.getWorkload to pick an available rep.',
  fields: { ownerId: z.string().describe('User id, e.g. usr_0003') },
  example: { leadId: 'led_0001', ownerId: 'usr_0003' },
  async apply(lead, { ownerId }, ctx) {
    if (lead.ownerId === ownerId) return null;
    check(isOpen(lead), `${lead.name} is ${lead.status}`);
    await activeUser(ctx, ownerId);
    return { ownerId };
  },
  summary: (l) => `${l.name} assigned to ${l.ownerId}`,
});

export const setLeadSource = updateAction({
  ...base,
  id: 'leads.setSource',
  ref: 'M03.A06',
  title: 'Set lead source',
  description: 'Record where a lead came from (channel) and optionally which campaign.',
  fields: { source, campaignId: z.string().optional() },
  example: { leadId: 'led_0004', source: 'google_ads' },
  apply: (l, { source: s, campaignId }) => (l.source === s && (!campaignId || l.campaignId === campaignId) ? null : { source: s, campaignId: campaignId ?? l.campaignId }),
  summary: (l) => `${l.name} source: ${l.source}${l.campaignId ? ` (campaign ${l.campaignId})` : ''}`,
});

export const recordQualification = updateAction({
  ...base,
  id: 'leads.recordQualification',
  ref: 'M03.A07',
  title: 'Record qualification answers',
  description:
    'Save answers to qualification questions (e.g. budget, authority, need, timeline). Answers merge with earlier ones. ' +
    'Set markQualified to move the lead to qualified.',
  fields: {
    answers: z.record(z.string(), z.string()).describe('Question → answer, e.g. { "budget": "$5k/month" }'),
    markQualified: z.boolean().default(false),
  },
  example: { leadId: 'led_0003', answers: { budget: '$2k/month', timeline: 'Next quarter' }, markQualified: true },
  apply(lead, { answers, markQualified }) {
    check(isOpen(lead), `${lead.name} is ${lead.status}`);
    return { qualification: { ...lead.qualification, ...answers }, status: markQualified ? 'qualified' : lead.status };
  },
  summary: (l) => `${l.name} (${l.status}): ${Object.entries(l.qualification).map(([q, a]) => `${q}=${a}`).join(', ')}`,
});

export const updateLeadScore = updateAction({
  ...base,
  id: 'leads.updateScore',
  ref: 'M03.A08',
  title: 'Update lead score',
  description: 'Set a lead score (0–100) or change it by a delta (e.g. +10 after a reply). The score is clamped to 0–100.',
  fields: {
    score: z.number().int().min(0).max(100).optional(),
    delta: z.number().int().min(-100).max(100).optional(),
  },
  example: { leadId: 'led_0003', delta: 15 },
  apply(lead, { score, delta }) {
    check(score !== undefined || delta !== undefined, 'Give a score or a delta');
    const next = Math.max(0, Math.min(100, score ?? lead.score + (delta ?? 0)));
    return next === lead.score ? null : { score: next };
  },
  summary: (l) => `${l.name} score is ${l.score}`,
});

export const disqualifyLead = transitionAction({
  ...base,
  id: 'leads.disqualify',
  ref: 'M03.A09',
  title: 'Disqualify lead with reason',
  description: 'Close a lead as not a fit, with a reason (e.g. "no budget", "student", "spam").',
  from: OPEN_LEAD,
  to: 'disqualified',
  fields: { reason: z.string().trim().min(2) },
  example: { leadId: 'led_0006', reason: 'No budget' },
  extra: (_l, { reason }) => ({ disqualifyReason: reason }),
  summary: (l) => `${l.name} disqualified: ${l.disqualifyReason}`,
});

export const convertLead = defineAction({
  id: 'leads.convert',
  ref: 'M03.A10',
  title: 'Convert lead to opportunity',
  description:
    'Turn an open lead into a deal: creates an opportunity for its contact (value defaults to the estimated value, ' +
    "owner to the lead's owner) and marks the lead converted.",
  kind: 'transition',
  input: z.object({
    leadId: z.string(),
    opportunityName: z.string().trim().optional(),
    value: money.optional(),
    pipelineId: z.string().optional(),
  }),
  output: z.object({ lead: leadSchema, opportunityId: z.string() }),
  example: { leadId: 'led_0005', value: 9000 },
  async handler(input, ctx) {
    const lead = leadsOf(ctx).get(input.leadId);
    check(lead, `No lead with id ${input.leadId}`);
    check(isOpen(lead), `${lead.name} is ${lead.status}; only open leads can be converted`);
    const opp = await perform(ctx, 'opportunities.create', {
      name: input.opportunityName ?? `${lead.companyName ?? lead.name} — ${lead.interest ?? 'new deal'}`,
      contactId: lead.contactId,
      value: input.value ?? lead.estimatedValue ?? 0,
      ownerId: lead.ownerId ?? undefined,
      pipelineId: input.pipelineId,
      leadId: lead.id,
    });
    const at = now(ctx);
    const updated = leadsOf(ctx).update(lead.id, { status: 'converted', opportunityId: String(opp.id), convertedAt: at, updatedAt: at });
    return ok({ lead: updated, opportunityId: String(opp.id) }, `Converted ${lead.name} into deal ${String(opp.name)} (${String(opp.id)})`, [
      { type: 'lead', id: lead.id, op: 'update' },
      { type: 'opportunity', id: String(opp.id), op: 'create' },
    ]);
  },
});
