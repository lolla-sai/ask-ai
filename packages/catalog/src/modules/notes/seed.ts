import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { notesOf, type Note } from './entity';

export function seedNotes(ctx: ActionContext) {
  const rows: Array<[string, boolean, Note['links']]> = [
    ['Decision maker is the CFO; wants annual billing.', true, [{ recordType: 'contact', recordId: 'con_0001' }, { recordType: 'opportunity', recordId: 'opp_0001' }]],
    ['Asked for a case study in manufacturing.', false, [{ recordType: 'lead', recordId: 'led_0003' }]],
  ];
  for (const [body, pinned, links] of rows) {
    const at = daysFromNow(ctx, -4);
    notesOf(ctx).insert({ id: ctx.ids.next('nte'), body, pinned, links, authorId: 'usr_0002', revisions: [{ version: 1, body, editedAt: at, editedBy: 'usr_0002' }], createdAt: at, updatedAt: at });
  }
}
