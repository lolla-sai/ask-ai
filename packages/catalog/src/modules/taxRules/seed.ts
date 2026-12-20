import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { exemptionsOf, taxRulesOf } from './entity';

/** txr_0001 California 7.25% · txr_0002 New York 8% · txr_0003 UK VAT 20% inclusive · Marcus Webb (con_0003) exempt. */
export function seedTaxRules(ctx: ActionContext) {
  const at = daysFromNow(ctx, -365);
  const rows: Array<[string, number, string, string | null, string[], boolean]> = [
    ['California sales tax', 7.25, 'US', 'CA', ['standard', 'reduced'], false],
    ['New York sales tax', 8, 'US', 'NY', [], false],
    ['UK VAT', 20, 'GB', null, [], true],
  ];
  for (const [name, rate, country, state, categories, inclusive] of rows) {
    taxRulesOf(ctx).insert({ id: ctx.ids.next('txr'), name, rate, region: { country, state }, categories, inclusive, active: true, createdAt: at, updatedAt: at });
  }
  exemptionsOf(ctx).insert({ id: ctx.ids.next('txe'), contactId: 'con_0003', reason: 'Reseller certificate', certificateId: 'RS-1029', region: null, createdAt: at });
}
