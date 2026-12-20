import { z } from 'zod';
import { ActionError, defineAction, ok, type ActionContext, type AffectedRecord } from '@ask-ai/action-kit';
import { searchAction, updateAction } from '../../shared/actions';
import { check, conflict, mustGet, now } from '../../shared/kit';
import { ensureRecord, recordTypeSchema } from '../../shared/refs';
import { COLORS, taggingSchema, taggingsOf, tagSchema, tagsOf, type Tag } from './entity';

const base = { noun: 'tag', rows: tagsOf, schema: tagSchema, label: (t: Tag) => t.name, idKey: 'tagId' };
const colorSchema = z.enum(COLORS);
const usage = (ctx: ActionContext, tagId: string) => taggingsOf(ctx).all().filter((t) => t.tagId === tagId);

/** Accepts a tag id or an exact tag name, so "tag them as VIP" works in one step. */
function resolveTag(ctx: ActionContext, tag: string): Tag {
  const all = tagsOf(ctx).all();
  const found = all.find((t) => t.id === tag) ?? all.find((t) => t.name.toLowerCase() === tag.toLowerCase());
  if (!found) throw new ActionError('NOT_FOUND', `No tag "${tag}"; create it with tags.create`, { tags: all.map((t) => t.name) });
  return found;
}

export const createTag = defineAction({
  id: 'tags.create',
  ref: 'M08.A01',
  title: 'Create tag',
  description: 'Create a label that can be applied to contacts, leads, deals and other records. Names are unique (case-insensitive).',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1).max(40), color: colorSchema.default('gray') }),
  output: tagSchema,
  example: { name: 'Webinar 2026', color: 'blue' },
  handler({ name, color }, ctx) {
    if (tagsOf(ctx).all().some((t) => t.name.toLowerCase() === name.toLowerCase())) conflict(`Tag "${name}" already exists`);
    const at = now(ctx);
    const tag = tagsOf(ctx).insert({ id: ctx.ids.next('tag'), name, color, createdAt: at, updatedAt: at });
    return ok(tag, `Created tag ${tag.name}`, [{ type: 'tag', id: tag.id, op: 'create' }]);
  },
});

export const listTags = searchAction({
  ...base,
  id: 'tags.list',
  ref: 'M08.A02',
  title: 'List tags',
  description: 'List tags, optionally matching a name. Use tags.usageCounts for how often each is used.',
  text: (t) => [t.name],
  sort: (a, b) => a.name.localeCompare(b.name),
});

export const renameTag = updateAction({
  ...base,
  id: 'tags.rename',
  ref: 'M08.A03',
  title: 'Rename tag',
  description: 'Rename a tag everywhere it is applied.',
  fields: { name: z.string().trim().min(1).max(40) },
  example: { tagId: 'tag_0001', name: 'VIP customer' },
  apply(tag, { name }, ctx) {
    if (tag.name === name) return null;
    if (tagsOf(ctx).all().some((t) => t.id !== tag.id && t.name.toLowerCase() === name.toLowerCase())) conflict(`Tag "${name}" already exists; use tags.merge`);
    return { name };
  },
  summary: (t) => `Tag renamed to ${t.name}`,
});

export const setTagColor = updateAction({
  ...base,
  id: 'tags.setColor',
  ref: 'M08.A04',
  title: 'Set tag color',
  description: `Set a tag's color: ${COLORS.join(', ')}.`,
  fields: { color: colorSchema },
  example: { tagId: 'tag_0001', color: 'purple' },
  apply: (t, { color }) => (t.color === color ? null : { color }),
  summary: (t) => `Tag ${t.name} is ${t.color}`,
});

export const deleteUnusedTag = defineAction({
  id: 'tags.deleteUnused',
  ref: 'M08.A05',
  title: 'Delete unused tag',
  description: 'Permanently delete a tag that is not applied to any record. Remove or merge it first if it is in use.',
  kind: 'delete',
  risk: { destructive: true },
  input: z.object({ tagId: z.string() }),
  output: z.object({ deleted: z.boolean(), tagId: z.string() }),
  example: { tagId: 'tag_0004' },
  handler({ tagId }, ctx) {
    const tag = mustGet(tagsOf(ctx), tagId, 'tag');
    const used = usage(ctx, tagId).length;
    check(used === 0, `${tag.name} is applied to ${used} records; remove it or use tags.merge`);
    tagsOf(ctx).remove(tagId);
    return ok({ deleted: true, tagId }, `Deleted tag ${tag.name}`, [{ type: 'tag', id: tagId, op: 'delete' }]);
  },
});

const tagRecordsInput = z.object({
  tag: z.string().describe('Tag id or exact name'),
  recordType: recordTypeSchema,
  recordIds: z.array(z.string()).min(1).max(100).describe('One or more record ids of that type'),
});
const tagRecordsOutput = z.object({ tag: z.string(), changed: z.array(z.string()), unchanged: z.array(z.string()) });

export const applyTag = defineAction({
  id: 'tags.apply',
  ref: 'M08.A06',
  title: 'Apply tag to record',
  description: 'Apply a tag to one or more records of the same type (e.g. 5 leads). Records that already have it are left as they are.',
  kind: 'link',
  input: tagRecordsInput,
  output: tagRecordsOutput,
  example: { tag: 'VIP', recordType: 'contact', recordIds: ['con_0002'] },
  async handler({ tag, recordType, recordIds }, ctx) {
    const t = resolveTag(ctx, tag);
    const existing = new Set(usage(ctx, t.id).filter((g) => g.recordType === recordType).map((g) => g.recordId));
    const changed: string[] = [];
    const affected: AffectedRecord[] = [];
    for (const recordId of new Set(recordIds)) {
      if (existing.has(recordId)) continue;
      await ensureRecord(ctx, recordType, recordId);
      const g = taggingsOf(ctx).insert({ id: ctx.ids.next('tgg'), tagId: t.id, recordType, recordId, createdAt: now(ctx) });
      changed.push(recordId);
      affected.push({ type: 'tagging', id: g.id, op: 'link' });
    }
    return ok({ tag: t.name, changed, unchanged: recordIds.filter((id) => !changed.includes(id)) }, `Tagged ${changed.length} ${recordType}(s) as ${t.name}`, affected);
  },
});

export const removeTag = defineAction({
  id: 'tags.remove',
  ref: 'M08.A07',
  title: 'Remove tag from record',
  description: 'Remove a tag from one or more records. The tag itself is kept.',
  kind: 'link',
  input: tagRecordsInput,
  output: tagRecordsOutput,
  example: { tag: 'VIP', recordType: 'contact', recordIds: ['con_0001'] },
  handler({ tag, recordType, recordIds }, ctx) {
    const t = resolveTag(ctx, tag);
    const ids = new Set(recordIds);
    const removed = usage(ctx, t.id).filter((g) => g.recordType === recordType && ids.has(g.recordId));
    for (const g of removed) taggingsOf(ctx).remove(g.id);
    const changed = removed.map((g) => g.recordId);
    return ok(
      { tag: t.name, changed, unchanged: recordIds.filter((id) => !changed.includes(id)) },
      `Removed ${t.name} from ${changed.length} ${recordType}(s)`,
      removed.map((g) => ({ type: 'tagging', id: g.id, op: 'unlink' as const })),
    );
  },
});

export const listTaggedRecords = defineAction({
  id: 'tags.listRecords',
  ref: 'M08.A08',
  title: 'List records with tag',
  description: 'List the records that carry a tag, optionally only one record type. Returns record ids to use with other modules.',
  kind: 'read',
  input: z.object({ tag: z.string().describe('Tag id or exact name'), recordType: recordTypeSchema.optional() }),
  output: z.object({ tag: z.string(), items: z.array(taggingSchema), total: z.number().int() }),
  example: { tag: 'VIP' },
  handler({ tag, recordType }, ctx) {
    const t = resolveTag(ctx, tag);
    const items = usage(ctx, t.id).filter((g) => !recordType || g.recordType === recordType);
    return ok({ tag: t.name, items, total: items.length }, `${items.length} records tagged ${t.name}`);
  },
});

export const mergeTags = defineAction({
  id: 'tags.merge',
  ref: 'M08.A09',
  title: 'Merge tags',
  description: 'Move every use of one tag onto another and delete the first. Irreversible.',
  kind: 'update',
  risk: { destructive: true },
  input: z.object({ fromTag: z.string().describe('Tag to remove'), intoTag: z.string().describe('Tag to keep') }),
  output: z.object({ kept: tagSchema, moved: z.number().int() }),
  example: { fromTag: 'tag_0003', intoTag: 'tag_0001' },
  handler({ fromTag, intoTag }, ctx) {
    const from = resolveTag(ctx, fromTag);
    const into = resolveTag(ctx, intoTag);
    check(from.id !== into.id, 'Pick two different tags');
    const keys = new Set(usage(ctx, into.id).map((g) => `${g.recordType}:${g.recordId}`));
    let moved = 0;
    for (const g of usage(ctx, from.id)) {
      if (keys.has(`${g.recordType}:${g.recordId}`)) taggingsOf(ctx).remove(g.id);
      else {
        taggingsOf(ctx).update(g.id, { tagId: into.id });
        moved++;
      }
    }
    tagsOf(ctx).remove(from.id);
    return ok({ kept: into, moved }, `Merged ${from.name} into ${into.name} (${moved} records moved)`, [
      { type: 'tag', id: from.id, op: 'delete' },
      { type: 'tag', id: into.id, op: 'update' },
    ]);
  },
});

export const tagUsageCounts = defineAction({
  id: 'tags.usageCounts',
  ref: 'M08.A10',
  title: 'View tag usage counts',
  description: 'How many records carry each tag, by record type, most used first. Unused tags show 0.',
  kind: 'read',
  input: z.object({}),
  output: z.object({ items: z.array(z.object({ tagId: z.string(), name: z.string(), total: z.number().int(), byType: z.record(z.string(), z.number().int()) })) }),
  example: {},
  handler(_input, ctx) {
    const items = tagsOf(ctx)
      .all()
      .map((t) => {
        const uses = usage(ctx, t.id);
        const byType: Record<string, number> = {};
        for (const g of uses) byType[g.recordType] = (byType[g.recordType] ?? 0) + 1;
        return { tagId: t.id, name: t.name, total: uses.length, byType };
      })
      .sort((a, b) => b.total - a.total);
    return ok({ items }, items.map((i) => `${i.name}: ${i.total}`).join(', ') || 'No tags');
  },
});
