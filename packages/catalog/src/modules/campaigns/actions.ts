import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, conflict, dateInput, hashNumber, mustGet, now } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { campaignSchema, campaignsOf, campaignStatusSchema, emptyStats, type Campaign } from './entity';

const base = { noun: 'campaign', rows: campaignsOf, schema: campaignSchema, label: (c: Campaign) => c.name, idKey: 'campaignId' };
const EDITABLE = ['draft', 'scheduled', 'paused'];

/** Resolve the audience to contact ids through the owning modules' actions. */
async function audienceContacts(ctx: ActionContext, c: Campaign): Promise<string[]> {
  const a = c.audience!;
  if (a.type === 'contacts') return a.contactIds;
  if (a.type === 'tag') {
    const tagged = await lookup(ctx, 'tags.listRecords', { tag: a.tag, recordType: 'contact' });
    return (tagged.items as Array<{ recordId: string }>).map((t) => t.recordId);
  }
  const counted = await lookup(ctx, 'smartLists.count', { smartListId: a.smartListId });
  const ids = counted.ids as string[];
  if (counted.recordType === 'contact') return ids;
  // Lead / deal audiences message the underlying person.
  const coll = counted.recordType === 'lead' ? 'leads' : 'opportunities';
  const rows = ctx.store.collection<{ id: string; contactId: string }>(coll);
  return [...new Set(ids.map((id) => rows.get(id)?.contactId).filter((x): x is string => Boolean(x)))];
}

export const createCampaign = defineAction({
  id: 'campaigns.create',
  ref: 'M15.A01',
  title: 'Create campaign',
  description: 'Create a draft outreach campaign. Then set its audience (campaigns.setAudience), add message steps (campaigns.addStep) and launch it.',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1) }),
  output: campaignSchema,
  example: { name: 'January re-engagement' },
  handler({ name }, ctx) {
    if (campaignsOf(ctx).all().some((c) => c.name.toLowerCase() === name.toLowerCase())) conflict(`Campaign "${name}" already exists`);
    const at = now(ctx);
    const c = campaignsOf(ctx).insert({ id: ctx.ids.next('cpg'), name, status: 'draft', audience: null, steps: [], startAt: null, launchedAt: null, recipientIds: [], stats: emptyStats, createdAt: at, updatedAt: at });
    return ok(c, `Created draft campaign ${c.name}`, [{ type: 'campaign', id: c.id, op: 'create' }]);
  },
});

export const getCampaign = getAction({ ...base, id: 'campaigns.get', ref: 'M15.A02', title: 'Get campaign details', description: 'Fetch a campaign: status, audience, message steps, schedule and headline stats.', example: 'cpg_0001' });

export const listCampaigns = searchAction({
  ...base,
  id: 'campaigns.list',
  ref: 'M15.A03',
  title: 'List campaigns',
  description: 'List outreach campaigns by name and status.',
  text: (c) => [c.name],
  filters: { status: campaignStatusSchema.optional() },
  match: (c, f) => !f.status || c.status === f.status,
});

export const setCampaignAudience = updateAction({
  ...base,
  id: 'campaigns.setAudience',
  ref: 'M15.A04',
  title: 'Set campaign audience',
  description: 'Choose who receives a campaign: a smart list (smartListId), everyone with a tag (tag), or explicit contactIds. Returns the campaign; recipients are resolved at launch.',
  fields: {
    smartListId: z.string().optional(),
    tag: z.string().optional(),
    contactIds: z.array(z.string()).min(1).optional(),
  },
  example: { campaignId: 'cpg_0002', smartListId: 'sml_0001' },
  async apply(c, { smartListId, tag, contactIds }, ctx) {
    check(EDITABLE.includes(c.status), `${c.name} is ${c.status}; the audience can no longer change`);
    check([smartListId, tag, contactIds].filter(Boolean).length === 1, 'Give exactly one of smartListId, tag or contactIds');
    if (smartListId) await lookup(ctx, 'smartLists.get', { smartListId });
    if (tag) await lookup(ctx, 'tags.listRecords', { tag });
    for (const contactId of contactIds ?? []) await lookup(ctx, 'contacts.get', { contactId });
    const type = smartListId ? 'smart_list' : tag ? 'tag' : 'contacts';
    return { audience: { type, smartListId: smartListId ?? null, tag: tag ?? null, contactIds: contactIds ?? [] } as Campaign['audience'] };
  },
  summary: (c) => `${c.name} audience: ${c.audience?.type} ${c.audience?.smartListId ?? c.audience?.tag ?? `${c.audience?.contactIds.length} contacts`}`,
});

export const addCampaignStep = updateAction({
  ...base,
  id: 'campaigns.addStep',
  ref: 'M15.A05',
  title: 'Add campaign message step',
  description: 'Add a message to the campaign sequence: an email or SMS template sent delayDays after launch (0 = at launch).',
  fields: { channel: z.enum(['email', 'sms']), templateId: z.string(), delayDays: z.number().int().min(0).default(0) },
  example: { campaignId: 'cpg_0002', channel: 'email', templateId: 'tpl_0003', delayDays: 0 },
  async apply(c, { channel, templateId, delayDays }, ctx) {
    check(EDITABLE.includes(c.status), `${c.name} is ${c.status}`);
    const tpl = await lookup(ctx, 'templates.get', { templateId });
    check(tpl.channel === channel, `Template ${templateId} is for ${String(tpl.channel)}`);
    check(!tpl.archivedAt, `Template ${templateId} is archived`);
    const steps = [...c.steps, { id: ctx.ids.next('cps'), channel, templateId, delayDays }].sort((a, b) => a.delayDays - b.delayDays);
    return { steps };
  },
  summary: (c) => `${c.name} steps: ${c.steps.map((s) => `day ${s.delayDays} ${s.channel}`).join(', ')}`,
});

export const setCampaignSchedule = updateAction({
  ...base,
  id: 'campaigns.setSchedule',
  ref: 'M15.A06',
  title: 'Set campaign schedule',
  description: 'Set when a draft campaign starts. It becomes scheduled; launching still needs campaigns.launch (or happens at that time in production).',
  fields: { startAt: dateInput },
  example: { campaignId: 'cpg_0002', startAt: '2027-01-05T15:00:00Z' },
  apply(c, { startAt }, ctx) {
    check(c.status === 'draft' || c.status === 'scheduled', `${c.name} is ${c.status}`);
    check(startAt > now(ctx), 'startAt must be in the future');
    return { startAt, status: 'scheduled' as const };
  },
  summary: (c) => `${c.name} scheduled for ${c.startAt}`,
});

export const launchCampaign = defineAction({
  id: 'campaigns.launch',
  ref: 'M15.A07',
  title: 'Launch campaign',
  description:
    'Start sending a campaign to its audience now. Recipients who opted out of the first step\'s channel are skipped. Customer-visible and ' +
    'usually bulk: confirm the audience size (smartLists.count) first.',
  kind: 'external',
  risk: { external: true },
  input: z.object({ campaignId: z.string() }),
  output: campaignSchema,
  example: { campaignId: 'cpg_0002' },
  async handler({ campaignId }, ctx) {
    const c = mustGet(campaignsOf(ctx), campaignId, 'campaign');
    check(c.status === 'draft' || c.status === 'scheduled', `${c.name} is ${c.status}`);
    check(c.audience, `${c.name} has no audience; use campaigns.setAudience`);
    check(c.steps.length, `${c.name} has no message steps; use campaigns.addStep`);
    const ids = await audienceContacts(ctx, c);
    check(ids.length, `${c.name}'s audience is empty`);
    const channel = c.steps[0]!.channel;
    const contacts = ctx.store.collection<{ id: string; email: string | null; phone: string | null; archivedAt: string | null; preferences: { email: boolean; sms: boolean } }>('contacts');
    const reachable = ids.filter((id) => {
      const p = contacts.get(id);
      return p && !p.archivedAt && (channel === 'email' ? p.email && p.preferences.email : p.phone && p.preferences.sms);
    });
    // Simulated engagement, deterministic per campaign.
    const pct = (n: number, lo: number, span: number) => Math.round((n * (lo + hashNumber(c.id + lo, span))) / 100);
    const delivered = pct(reachable.length, 95, 5);
    const opened = channel === 'email' ? pct(delivered, 35, 20) : delivered;
    const at = now(ctx);
    const launched = campaignsOf(ctx).update(c.id, {
      status: 'active', launchedAt: at, recipientIds: reachable, updatedAt: at,
      stats: { recipients: ids.length, skipped: ids.length - reachable.length, sent: reachable.length, delivered, opened, clicked: pct(opened, 10, 15), replied: pct(delivered, 2, 6) },
    });
    return ok(launched, `Launched ${c.name}: ${reachable.length} recipients (${ids.length - reachable.length} skipped for opt-outs)`, [{ type: 'campaign', id: c.id, op: 'update' }]);
  },
});

export const pauseCampaign = transitionAction({
  ...base,
  id: 'campaigns.pause',
  ref: 'M15.A08',
  title: 'Pause campaign',
  description: 'Pause an active campaign: no further steps go out until it is resumed.',
  from: ['active', 'scheduled'],
  to: 'paused',
  example: { campaignId: 'cpg_0001' },
  summary: (c) => `Paused ${c.name}`,
});

export const resumeCampaign = transitionAction({
  ...base,
  id: 'campaigns.resume',
  ref: 'M15.A09',
  title: 'Resume campaign',
  description: 'Resume a paused campaign; remaining steps continue to its recipients (customer-visible).',
  risk: { external: true },
  from: ['paused'],
  to: 'active',
  example: { campaignId: 'cpg_0003' },
  summary: (c) => `Resumed ${c.name}`,
});

export const campaignPerformance = defineAction({
  id: 'campaigns.performance',
  ref: 'M15.A10',
  title: 'Get campaign performance',
  description: 'Sent, delivered, opened, clicked and replied counts with rates for a launched campaign, plus leads it generated.',
  kind: 'read',
  input: z.object({ campaignId: z.string() }),
  output: z.object({ campaign: z.string(), status: campaignStatusSchema, stats: campaignSchema.shape.stats, rates: z.record(z.string(), z.number()), leadsGenerated: z.number().int() }),
  example: { campaignId: 'cpg_0001' },
  handler({ campaignId }, ctx) {
    const c = mustGet(campaignsOf(ctx), campaignId, 'campaign');
    const s = c.stats;
    const rate = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);
    const rates = { deliveryRate: rate(s.delivered, s.sent), openRate: rate(s.opened, s.delivered), clickRate: rate(s.clicked, s.delivered), replyRate: rate(s.replied, s.delivered) };
    const leadsGenerated = ctx.store.collection<{ id: string; campaignId: string | null }>('leads').all().filter((l) => l.campaignId === campaignId).length;
    return ok({ campaign: c.name, status: c.status, stats: s, rates, leadsGenerated }, `${c.name}: ${s.sent} sent, ${rates.openRate}% opened, ${rates.clickRate}% clicked, ${leadsGenerated} leads`);
  },
});
