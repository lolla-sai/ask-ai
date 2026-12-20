import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, updateAction } from '../../shared/actions';
import { mustGet, now } from '../../shared/kit';
import { ensureRecord, recordRef, recordTypeSchema } from '../../shared/refs';
import { noteSchema, notesOf, type Note } from './entity';

const base = { noun: 'note', rows: notesOf, schema: noteSchema, label: (n: Note) => `"${n.body.slice(0, 40)}"`, idKey: 'noteId' };

export const createNote = defineAction({
  id: 'notes.create',
  ref: 'M07.A01',
  title: 'Create note',
  description: 'Write a note, optionally attached to a record (contact, lead, deal, ticket…). Not for to-dos (tasks.create).',
  kind: 'create',
  input: z.object({ body: z.string().trim().min(1), recordType: recordTypeSchema.optional(), recordId: z.string().optional() }),
  output: noteSchema,
  example: { body: 'Prefers calls after 4pm.', recordType: 'contact', recordId: 'con_0001' },
  async handler({ body, recordType, recordId }, ctx) {
    if (recordType && recordId) await ensureRecord(ctx, recordType, recordId);
    const at = now(ctx);
    const note = notesOf(ctx).insert({
      id: ctx.ids.next('nte'),
      body,
      authorId: ctx.actor.id,
      pinned: false,
      links: recordType && recordId ? [{ recordType, recordId }] : [],
      revisions: [{ version: 1, body, editedAt: at, editedBy: ctx.actor.id }],
      createdAt: at,
      updatedAt: at,
    });
    return ok(note, `Created note ${note.id}${recordId ? ` on ${recordType} ${recordId}` : ''}`, [{ type: 'note', id: note.id, op: 'create' }]);
  },
});

export const getNote = getAction({ ...base, id: 'notes.get', ref: 'M07.A02', title: 'Get note', description: 'Fetch one note by id with its attachments.', example: 'nte_0001' });

export const searchNotes = searchAction({
  ...base,
  id: 'notes.search',
  ref: 'M07.A03',
  title: 'Search notes',
  description: 'Find notes by text, by the record they are attached to, or pinned only. Pinned notes come first.',
  text: (n) => [n.body],
  filters: { recordType: recordTypeSchema.optional(), recordId: z.string().optional(), pinned: z.boolean().optional() },
  match: (n, f) =>
    (!f.recordId || n.links.some((l) => l.recordId === f.recordId)) &&
    (!f.recordType || n.links.some((l) => l.recordType === f.recordType)) &&
    (f.pinned === undefined || n.pinned === f.pinned),
  sort: (a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt),
  example: { recordId: 'con_0001' },
});

export const updateNote = updateAction({
  ...base,
  id: 'notes.update',
  ref: 'M07.A04',
  title: 'Update note',
  description: 'Replace the text of a note. The previous text is kept in its revision history.',
  fields: { body: z.string().trim().min(1) },
  example: { noteId: 'nte_0001', body: 'Prefers calls after 5pm ET.' },
  apply(n, { body }, ctx) {
    if (n.body === body) return null;
    return { body, revisions: [...n.revisions, { version: n.revisions.length + 1, body, editedAt: now(ctx), editedBy: ctx.actor.id }] };
  },
  summary: (n) => `Updated note ${n.id} (version ${n.revisions.length})`,
});

export const deleteNote = defineAction({
  id: 'notes.delete',
  ref: 'M07.A05',
  title: 'Delete note',
  description: 'Permanently delete a note and its history. Irreversible. To only remove it from one record, use notes.detach.',
  kind: 'delete',
  risk: { destructive: true },
  input: z.object({ noteId: z.string() }),
  output: z.object({ deleted: z.boolean(), noteId: z.string() }),
  example: { noteId: 'nte_0002' },
  handler({ noteId }, ctx) {
    mustGet(notesOf(ctx), noteId, 'note');
    notesOf(ctx).remove(noteId);
    return ok({ deleted: true, noteId }, `Deleted note ${noteId}`, [{ type: 'note', id: noteId, op: 'delete' }]);
  },
});

export const attachNote = updateAction({
  ...base,
  id: 'notes.attach',
  ref: 'M07.A06',
  title: 'Attach note to record',
  description: 'Attach an existing note to another record, so it shows on that record too.',
  kind: 'link',
  fields: recordRef,
  example: { noteId: 'nte_0001', recordType: 'company', recordId: 'cmp_0001' },
  async apply(n, { recordType, recordId }, ctx) {
    if (n.links.some((l) => l.recordType === recordType && l.recordId === recordId)) return null;
    await ensureRecord(ctx, recordType, recordId);
    return { links: [...n.links, { recordType, recordId }] };
  },
  summary: (n) => `Note ${n.id} is on ${n.links.map((l) => `${l.recordType} ${l.recordId}`).join(', ')}`,
});

export const detachNote = updateAction({
  ...base,
  id: 'notes.detach',
  ref: 'M07.A07',
  title: 'Detach note from record',
  description: 'Remove a note from one record. The note itself is kept.',
  kind: 'link',
  fields: recordRef,
  example: { noteId: 'nte_0001', recordType: 'contact', recordId: 'con_0001' },
  apply(n, { recordType, recordId }) {
    const links = n.links.filter((l) => !(l.recordType === recordType && l.recordId === recordId));
    return links.length === n.links.length ? null : { links };
  },
  summary: (n) => `Note ${n.id} is on ${n.links.map((l) => `${l.recordType} ${l.recordId}`).join(', ') || 'no records'}`,
});

const pin = (id: string, ref: string, title: string, pinned: boolean) =>
  updateAction({
    ...base,
    id,
    ref,
    title,
    description: pinned ? 'Pin a note so it shows first on its records.' : 'Unpin a pinned note.',
    fields: {},
    example: { noteId: pinned ? 'nte_0002' : 'nte_0001' },
    apply: (n) => (n.pinned === pinned ? null : { pinned }),
    summary: (n) => `Note ${n.id} ${pinned ? 'pinned' : 'unpinned'}`,
  });
export const pinNote = pin('notes.pin', 'M07.A08', 'Pin note', true);
export const unpinNote = pin('notes.unpin', 'M07.A09', 'Unpin note', false);

export const noteRevisions = defineAction({
  id: 'notes.revisions',
  ref: 'M07.A10',
  title: 'View note revision history',
  description: 'Every saved version of a note, oldest first, with who edited it and when.',
  kind: 'read',
  input: z.object({ noteId: z.string() }),
  output: z.object({ noteId: z.string(), revisions: noteSchema.shape.revisions }),
  example: { noteId: 'nte_0001' },
  handler({ noteId }, ctx) {
    const n = mustGet(notesOf(ctx), noteId, 'note');
    return ok({ noteId, revisions: n.revisions }, `${n.revisions.length} versions of note ${noteId}`);
  },
});
