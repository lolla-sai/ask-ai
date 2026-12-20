import type { ActionContext } from '@ask-ai/action-kit';
import { now } from '../../shared/kit';
import { smartListsOf, type SmartList } from './entity';

/** sml_0001 VIP contacts, sml_0002 Open Facebook leads, sml_0003 Newsletter (unused, deletable). */
export function seedSmartLists(ctx: ActionContext) {
  const at = now(ctx);
  const lists: Array<Pick<SmartList, 'name' | 'recordType' | 'match' | 'rules'>> = [
    { name: 'VIP contacts', recordType: 'contact', match: 'all', rules: [{ field: 'tag', op: 'eq', value: 'VIP' }] },
    { name: 'Open Facebook leads', recordType: 'lead', match: 'all', rules: [{ field: 'source', op: 'eq', value: 'facebook' }, { field: 'status', op: 'in', value: ['new', 'contacted', 'qualified'] }] },
    { name: 'Newsletter subscribers', recordType: 'contact', match: 'all', rules: [{ field: 'tag', op: 'eq', value: 'Newsletter' }, { field: 'preferences.email', op: 'eq', value: true }] },
  ];
  for (const l of lists) smartListsOf(ctx).insert({ id: ctx.ids.next('sml'), ...l, createdAt: at, updatedAt: at });
}
