import type { ActionContext } from '@ask-ai/action-kit';
import { now } from '../../shared/kit';
import { customFieldsOf, fieldValuesOf } from './entity';

/** fld_0001 contact.industry (dropdown), fld_0002 lead.budget (number), fld_0003 contact.nickname (text). */
export function seedCustomFields(ctx: ActionContext) {
  const at = now(ctx);
  const base = { helpText: null, required: false, validation: {}, createdAt: at, updatedAt: at, archivedAt: null };
  customFieldsOf(ctx).insert({ ...base, id: ctx.ids.next('fld'), recordType: 'contact', key: 'industry', label: 'Industry', type: 'dropdown', options: ['Retail', 'Software', 'Manufacturing'].map((l) => ({ value: l.toLowerCase(), label: l, retired: false })) });
  customFieldsOf(ctx).insert({ ...base, id: ctx.ids.next('fld'), recordType: 'lead', key: 'budget', label: 'Budget', type: 'number', options: [] });
  customFieldsOf(ctx).insert({ ...base, id: ctx.ids.next('fld'), recordType: 'contact', key: 'nickname', label: 'Nickname', type: 'text', options: [] });
  fieldValuesOf(ctx).insert({ id: ctx.ids.next('fvl'), fieldId: 'fld_0001', recordType: 'contact', recordId: 'con_0002', value: 'manufacturing', updatedAt: at });
}
