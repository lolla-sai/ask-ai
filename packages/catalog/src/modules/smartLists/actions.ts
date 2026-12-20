import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, updateAction } from '../../shared/actions';
import { check, conflict, mustGet, now } from '../../shared/kit';
import { matchesAll, ruleSchema } from '../../shared/rules';
import { audienceTypeSchema, COLLECTION, smartListSchema, smartListsOf, type SmartList } from './entity';

const base = { noun: 'smart list', rows: smartListsOf, schema: smartListSchema, label: (l: SmartList) => l.name, idKey: 'smartListId' };
type Loose = Record<string, unknown> & { id: string };

/** Evaluate a list's rules over the live records (archived/merged contacts are excluded). */
export function members(ctx: ActionContext, list: SmartList): Loose[] {
  return ctx.store
    .collection<Loose>(COLLECTION[list.recordType])
    .all()
    .filter((r) => !r.archivedAt)
    .filter((r) => matchesAll(r, list.rules, list.match, ctx));
}

const display = (r: Loose) =>
  ({
    id: r.id,
    name: String(r.name ?? [r.firstName, r.lastName].filter(Boolean).join(' ')),
    email: (r.email as string | null | undefined) ?? null,
  });
const memberSchema = z.object({ id: z.string(), name: z.string(), email: z.string().nullable() });
const listInput = z.object({ smartListId: z.string() });

export const createSmartList = defineAction({
  id: 'smartLists.create',
  ref: 'M09.A01',
  title: 'Create smart list',
  description:
    'Save a dynamic audience of contacts, leads or deals defined by filter rules, e.g. ' +
    '[{field:"source",op:"eq",value:"facebook"},{field:"createdAt",op:"within_last_days",value:7}] or {field:"tag",op:"eq",value:"VIP"}. ' +
    'Membership updates automatically. Ops: eq, neq, contains, gt, gte, lt, lte, in, exists, not_exists, within_last_days, older_than_days.',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), recordType: audienceTypeSchema.default('contact'), match: z.enum(['all', 'any']).default('all'), rules: z.array(ruleSchema).default([]) }),
  output: smartListSchema.extend({ count: z.number().int() }),
  example: { name: 'Facebook leads this week', recordType: 'lead', rules: [{ field: 'source', op: 'eq', value: 'facebook' }, { field: 'createdAt', op: 'within_last_days', value: 7 }] },
  handler(input, ctx) {
    if (smartListsOf(ctx).all().some((l) => l.name.toLowerCase() === input.name.toLowerCase())) conflict(`Smart list "${input.name}" already exists`);
    const at = now(ctx);
    const list = smartListsOf(ctx).insert({ id: ctx.ids.next('sml'), ...input, createdAt: at, updatedAt: at });
    const count = members(ctx, list).length;
    return ok({ ...list, count }, `Created smart list ${list.name}: ${count} ${list.recordType}s match`, [{ type: 'smart_list', id: list.id, op: 'create' }]);
  },
});

export const getSmartList = getAction({ ...base, id: 'smartLists.get', ref: 'M09.A02', title: 'Get smart list definition', description: 'Fetch a smart list with its record type and filter rules.', example: 'sml_0001' });

export const listSmartLists = searchAction({
  ...base,
  id: 'smartLists.list',
  ref: 'M09.A03',
  title: 'List smart lists',
  description: 'List saved smart lists (audiences) by name, optionally by record type.',
  text: (l) => [l.name],
  filters: { recordType: audienceTypeSchema.optional() },
  match: (l, f) => !f.recordType || l.recordType === f.recordType,
});

export const renameSmartList = updateAction({
  ...base,
  id: 'smartLists.rename',
  ref: 'M09.A04',
  title: 'Rename smart list',
  description: 'Change a smart list name.',
  fields: { name: z.string().trim().min(1) },
  example: { smartListId: 'sml_0001', name: 'VIP customers' },
  apply: (l, { name }) => (l.name === name ? null : { name }),
  summary: (l) => `Smart list renamed to ${l.name}`,
});

export const updateSmartListRules = updateAction({
  ...base,
  id: 'smartLists.updateRules',
  ref: 'M09.A05',
  title: 'Update filter rules',
  description: 'Replace the filter rules (and optionally all/any matching) of a smart list. Returns the list; use smartLists.count for the new size.',
  fields: { rules: z.array(ruleSchema), match: z.enum(['all', 'any']).optional() },
  example: { smartListId: 'sml_0002', rules: [{ field: 'status', op: 'in', value: ['new', 'contacted'] }] },
  apply: (l, { rules, match }) => ({ rules, match: match ?? l.match }),
  summary: (l) => `${l.name} now has ${l.rules.length} rules (${l.match})`,
});

export const previewSmartList = defineAction({
  id: 'smartLists.preview',
  ref: 'M09.A06',
  title: 'Preview matching records',
  description: 'Show the first matching records of a smart list (id, name, email) to check the audience before using it.',
  kind: 'read',
  input: listInput.extend({ limit: z.number().int().min(1).max(50).default(10) }),
  output: z.object({ items: z.array(memberSchema), total: z.number().int() }),
  example: { smartListId: 'sml_0001' },
  handler({ smartListId, limit }, ctx) {
    const list = mustGet(smartListsOf(ctx), smartListId, 'smart list');
    const all = members(ctx, list);
    return ok({ items: all.slice(0, limit).map(display), total: all.length }, `${list.name}: ${all.length} match, showing ${Math.min(limit, all.length)}`);
  },
});

export const countSmartList = defineAction({
  id: 'smartLists.count',
  ref: 'M09.A07',
  title: 'Count matching records',
  description: 'How many records currently match a smart list. Also returns their ids (up to 500) for use in other actions.',
  kind: 'read',
  input: listInput,
  output: z.object({ smartListId: z.string(), recordType: audienceTypeSchema, count: z.number().int(), ids: z.array(z.string()) }),
  example: { smartListId: 'sml_0001' },
  handler({ smartListId }, ctx) {
    const list = mustGet(smartListsOf(ctx), smartListId, 'smart list');
    const all = members(ctx, list);
    return ok({ smartListId, recordType: list.recordType, count: all.length, ids: all.slice(0, 500).map((r) => r.id) }, `${list.name}: ${all.length} ${list.recordType}s`);
  },
});

export const exportSmartList = defineAction({
  id: 'smartLists.export',
  ref: 'M09.A08',
  title: 'Export matching records',
  description: 'Export the records matching a smart list as CSV text (id, name, email plus any extra fields asked for).',
  kind: 'read',
  input: listInput.extend({ fields: z.array(z.string()).default([]).describe('Extra record fields to include, e.g. ["phone","status"]') }),
  output: z.object({ fileName: z.string(), rows: z.number().int(), csv: z.string() }),
  example: { smartListId: 'sml_0001', fields: ['phone'] },
  handler({ smartListId, fields }, ctx) {
    const list = mustGet(smartListsOf(ctx), smartListId, 'smart list');
    const rows = members(ctx, list);
    const cell = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    const header = ['id', 'name', 'email', ...fields];
    const lines = rows.map((r) => [...Object.values(display(r)), ...fields.map((f) => r[f])].map(cell).join(','));
    const fileName = `${list.name.toLowerCase().replace(/\W+/g, '-')}-${now(ctx).slice(0, 10)}.csv`;
    return ok({ fileName, rows: rows.length, csv: [header.join(','), ...lines].join('\n') }, `Exported ${rows.length} rows to ${fileName}`);
  },
});

export const duplicateSmartList = defineAction({
  id: 'smartLists.duplicate',
  ref: 'M09.A09',
  title: 'Duplicate smart list',
  description: 'Copy a smart list (rules and type) under a new name, to tweak it without changing the original.',
  kind: 'create',
  input: listInput.extend({ name: z.string().trim().min(1).optional() }),
  output: smartListSchema,
  example: { smartListId: 'sml_0001', name: 'VIP customers (copy)' },
  handler({ smartListId, name }, ctx) {
    const src = mustGet(smartListsOf(ctx), smartListId, 'smart list');
    const copyName = name ?? `${src.name} (copy)`;
    if (smartListsOf(ctx).all().some((l) => l.name.toLowerCase() === copyName.toLowerCase())) conflict(`Smart list "${copyName}" already exists`);
    const at = now(ctx);
    const copy = smartListsOf(ctx).insert({ ...src, id: ctx.ids.next('sml'), name: copyName, createdAt: at, updatedAt: at });
    return ok(copy, `Duplicated ${src.name} as ${copy.name}`, [{ type: 'smart_list', id: copy.id, op: 'create' }]);
  },
});

export const deleteSmartList = defineAction({
  id: 'smartLists.delete',
  ref: 'M09.A10',
  title: 'Delete smart list',
  description: 'Permanently delete a smart list definition (records are not touched). Fails while a campaign uses it as its audience.',
  kind: 'delete',
  risk: { destructive: true },
  input: listInput,
  output: z.object({ deleted: z.boolean(), smartListId: z.string() }),
  example: { smartListId: 'sml_0002' },
  handler({ smartListId }, ctx) {
    const list = mustGet(smartListsOf(ctx), smartListId, 'smart list');
    const usedBy = ctx.store
      .collection<{ id: string; name: string; status: string; audience: { smartListId?: string | null } | null }>('campaigns')
      .all()
      .filter((c) => c.audience?.smartListId === smartListId && c.status !== 'completed');
    check(usedBy.length === 0, `${list.name} is the audience of ${usedBy.map((c) => c.name).join(', ')}`);
    smartListsOf(ctx).remove(smartListId);
    return ok({ deleted: true, smartListId }, `Deleted smart list ${list.name}`, [{ type: 'smart_list', id: smartListId, op: 'delete' }]);
  },
});
