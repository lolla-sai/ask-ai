import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { firingsOf, triggersOf } from './entity';

/** trg_0001 New lead → welcome workflow (enabled, with history), trg_0002 Form submitted (disabled, unbound),
 * trg_0003 Appointment booked (disabled, bound to the published workflow). */
export function seedTriggers(ctx: ActionContext) {
  const at = daysFromNow(ctx, -30);
  triggersOf(ctx).insert({ id: ctx.ids.next('trg'), name: 'New lead → welcome', eventType: 'lead.created', conditions: [], workflowId: 'wfl_0001', enabled: true, createdAt: at, updatedAt: at });
  triggersOf(ctx).insert({ id: ctx.ids.next('trg'), name: 'Contact form submitted', eventType: 'form.submitted', conditions: [{ field: 'formId', op: 'eq', value: 'frm_0001' }], workflowId: null, enabled: false, createdAt: at, updatedAt: at });
  triggersOf(ctx).insert({ id: ctx.ids.next('trg'), name: 'Appointment booked → welcome', eventType: 'appointment.booked', conditions: [], workflowId: 'wfl_0001', enabled: false, createdAt: at, updatedAt: at });
  for (const [contactId, daysAgo] of [['con_0004', 9], ['con_0005', 8], ['con_0007', 5], ['con_0009', 1]] as const) {
    firingsOf(ctx).insert({ id: ctx.ids.next('trf'), triggerId: 'trg_0001', eventType: 'lead.created', payload: { contactId }, matched: true, test: false, workflowId: 'wfl_0001', firedAt: daysFromNow(ctx, -daysAgo) });
  }
}
