import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { recordTypeSchema } from '../../shared/refs';

export const noteLinkSchema = z.object({ recordType: recordTypeSchema, recordId: z.string() });

/**
 * A note can be attached to a few records and keeps its own edit history.
 * Both lists are small and always read with the note, so they are JSON on the row.
 */
export const noteSchema = z.object({
  id: z.string(),
  body: z.string(),
  authorId: z.string(),
  pinned: z.boolean(),
  links: z.array(noteLinkSchema),
  revisions: z.array(z.object({ version: z.number().int(), body: z.string(), editedAt: isoDate, editedBy: z.string() })),
  ...timestamps,
});
export type Note = z.infer<typeof noteSchema>;

export const notesOf = table<Note>('notes');
