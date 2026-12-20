import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { leadsOf, type Lead } from './entity';

/**
 * Leads for con_0004–0009. Paired with conversations/appointments seeds so that
 * "leads from last week who have not replied, without a booked appointment" has a real answer:
 * led_0001 James (quiet), led_0002 Aisha (booked appointment), led_0003 Tom (replied),
 * led_0004 Lena (quiet), led_0005 Ravi (qualified, replied), led_0006 Maria (new, yesterday).
 */
export function seedLeads(ctx: ActionContext) {
  type Seed = [contactId: string, name: string, email: string, source: string, campaignId: string | null, status: Lead['status'], ownerId: string | null, score: number, age: number, interest: string, value: number];
  const leads: Seed[] = [
    ['con_0004', 'James Miller', 'james.miller@example.com', 'facebook', 'cpg_0001', 'contacted', null, 40, 9, 'Starter plan', 3000],
    ['con_0005', 'Aisha Khan', 'aisha.khan@example.com', 'facebook', 'cpg_0001', 'contacted', 'usr_0002', 55, 8, 'Growth plan', 8000],
    ['con_0006', 'Tom Becker', 'tom.becker@example.com', 'google_ads', null, 'contacted', null, 35, 6, 'Website redesign', 5000],
    ['con_0007', 'Lena Fischer', 'lena.fischer@example.com', 'website', null, 'new', null, 20, 5, 'Online courses', 2000],
    ['con_0008', 'Ravi Iyer', 'ravi.iyer@example.com', 'referral', null, 'qualified', 'usr_0003', 70, 3, 'Enterprise plan', 20000],
    ['con_0009', 'Maria Garcia', 'maria.garcia@example.com', 'facebook', 'cpg_0001', 'new', null, 10, 1, 'Starter plan', 3000],
  ];
  for (const [contactId, name, email, source, campaignId, status, ownerId, score, age, interest, value] of leads) {
    const at = daysFromNow(ctx, -age);
    leadsOf(ctx).insert({
      id: ctx.ids.next('led'),
      contactId, name, email, source, campaignId, status, ownerId, score, interest,
      companyName: null,
      estimatedValue: value,
      qualification: status === 'qualified' ? { budget: '$20k/year', timeline: 'This quarter' } : {},
      disqualifyReason: null,
      opportunityId: null,
      convertedAt: null,
      createdAt: at,
      updatedAt: at,
    });
  }
}
