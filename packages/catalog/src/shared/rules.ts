import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';

/**
 * Filter rules shared by smart lists, event triggers, reports and campaigns:
 * `{ field, op, value }`, where field is a dotted path on the record
 * (e.g. "status", "preferences.sms") or the special field "tag" (a tag name).
 */
export const ruleOps = ['eq', 'neq', 'contains', 'gt', 'gte', 'lt', 'lte', 'in', 'exists', 'not_exists', 'within_last_days', 'older_than_days'] as const;

export const ruleSchema = z.object({
  field: z.string().trim().min(1).describe('Record field, dotted path, or "tag"'),
  op: z.enum(ruleOps),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional(),
});
export type Rule = z.infer<typeof ruleSchema>;

const read = (row: Record<string, unknown>, path: string): unknown =>
  path.split('.').reduce<unknown>((v, key) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[key] : undefined), row);

function tagsFor(ctx: Pick<ActionContext, 'store'>, recordId: string): string[] {
  const tags = ctx.store.collection<{ id: string; name: string }>('tags');
  return ctx.store
    .collection<{ id: string; tagId: string; recordId: string }>('taggings')
    .all()
    .filter((g) => g.recordId === recordId)
    .map((g) => tags.get(g.tagId)?.name.toLowerCase() ?? '');
}

export function matchesRule(row: Record<string, unknown> & { id: string }, rule: Rule, ctx: Pick<ActionContext, 'store' | 'clock'>): boolean {
  const actual = rule.field === 'tag' ? tagsFor(ctx, row.id) : read(row, rule.field);
  const v = rule.value;
  const days = (n: unknown) => ctx.clock.now().getTime() - Number(n) * 86_400_000;
  switch (rule.op) {
    case 'exists':
      return Array.isArray(actual) ? actual.length > 0 : actual !== null && actual !== undefined && actual !== '';
    case 'not_exists':
      return !matchesRule(row, { ...rule, op: 'exists' }, ctx);
    case 'eq':
      return Array.isArray(actual) ? actual.includes(String(v).toLowerCase()) : String(actual).toLowerCase() === String(v).toLowerCase();
    case 'neq':
      return !matchesRule(row, { ...rule, op: 'eq' }, ctx);
    case 'contains':
      return String(Array.isArray(actual) ? actual.join(' ') : (actual ?? '')).toLowerCase().includes(String(v).toLowerCase());
    case 'in':
      return Array.isArray(v) && v.map((x) => x.toLowerCase()).includes(String(actual).toLowerCase());
    case 'gt':
      return actual !== null && actual !== undefined && (actual as number | string) > (v as number | string);
    case 'gte':
      return actual !== null && actual !== undefined && (actual as number | string) >= (v as number | string);
    case 'lt':
      return actual !== null && actual !== undefined && (actual as number | string) < (v as number | string);
    case 'lte':
      return actual !== null && actual !== undefined && (actual as number | string) <= (v as number | string);
    case 'within_last_days':
      return typeof actual === 'string' && new Date(actual).getTime() >= days(v);
    case 'older_than_days':
      return typeof actual === 'string' && new Date(actual).getTime() < days(v);
  }
}

export const matchesAll = (row: Record<string, unknown> & { id: string }, rules: Rule[], match: 'all' | 'any', ctx: Pick<ActionContext, 'store' | 'clock'>) =>
  rules.length === 0 || (match === 'all' ? rules.every((r) => matchesRule(row, r, ctx)) : rules.some((r) => matchesRule(row, r, ctx)));
