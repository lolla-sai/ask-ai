import type { ActionContext } from '@ask-ai/action-kit';
import { now } from '../../shared/kit';
import { taggingsOf, tagsOf } from './entity';

/** tag_0001 VIP, tag_0002 Newsletter, tag_0003 vip-old (duplicate to merge), tag_0004 Unused. */
export function seedTags(ctx: ActionContext) {
  const at = now(ctx);
  for (const [name, color] of [['VIP', 'purple'], ['Newsletter', 'blue'], ['vip-old', 'gray'], ['Unused', 'gray']] as const) {
    tagsOf(ctx).insert({ id: ctx.ids.next('tag'), name, color, createdAt: at, updatedAt: at });
  }
  const uses: Array<[string, 'contact' | 'lead', string]> = [
    ['tag_0001', 'contact', 'con_0001'],
    ['tag_0001', 'contact', 'con_0010'],
    ['tag_0002', 'contact', 'con_0001'],
    ['tag_0002', 'contact', 'con_0002'],
    ['tag_0002', 'contact', 'con_0005'],
    ['tag_0003', 'contact', 'con_0002'],
  ];
  for (const [tagId, recordType, recordId] of uses) taggingsOf(ctx).insert({ id: ctx.ids.next('tgg'), tagId, recordType, recordId, createdAt: at });
}
