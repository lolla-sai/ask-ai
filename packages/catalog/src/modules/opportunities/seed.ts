import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { opportunitiesOf, type Opportunity } from './entity';

/** Deals in pip_0001 (Sales). opp_0003 is won, opp_0004 lost. */
export function seedOpportunities(ctx: ActionContext) {
  type Seed = Pick<Opportunity, 'name' | 'contactId' | 'companyId' | 'stageId' | 'value' | 'status' | 'ownerId'> & { closeIn: number; age: number; lostReason?: string };
  const deals: Seed[] = [
    { name: 'Acme — annual plan', contactId: 'con_0001', companyId: 'cmp_0001', stageId: 'stg_0003', value: 12000, status: 'open', ownerId: 'usr_0002', closeIn: 10, age: 30 },
    { name: 'Globex — onboarding package', contactId: 'con_0002', companyId: 'cmp_0002', stageId: 'stg_0002', value: 8000, status: 'open', ownerId: 'usr_0003', closeIn: 25, age: 20 },
    { name: 'Carter Co — starter', contactId: 'con_0010', companyId: null, stageId: 'stg_0004', value: 5000, status: 'won', ownerId: 'usr_0002', closeIn: -15, age: 60 },
    { name: 'Initech — support plan', contactId: 'con_0003', companyId: 'cmp_0003', stageId: 'stg_0002', value: 3000, status: 'lost', ownerId: 'usr_0003', closeIn: -5, age: 45, lostReason: 'No budget' },
  ];
  for (const d of deals) {
    const createdAt = daysFromNow(ctx, -d.age);
    const closed = d.status !== 'open';
    opportunitiesOf(ctx).insert({
      id: ctx.ids.next('opp'),
      name: d.name, contactId: d.contactId, companyId: d.companyId, leadId: null,
      pipelineId: 'pip_0001', stageId: d.stageId, value: d.value, currency: 'USD', status: d.status, ownerId: d.ownerId,
      expectedCloseDate: daysFromNow(ctx, d.closeIn),
      lostReason: d.lostReason ?? null,
      closedAt: closed ? daysFromNow(ctx, d.closeIn) : null,
      createdAt, updatedAt: closed ? daysFromNow(ctx, d.closeIn) : createdAt,
    });
  }
}
