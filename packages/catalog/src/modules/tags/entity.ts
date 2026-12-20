import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { recordTypeSchema } from '../../shared/refs';

export const tagSchema = z.object({ id: z.string(), name: z.string(), color: z.string(), ...timestamps });
export type Tag = z.infer<typeof tagSchema>;

/**
 * Tag ↔ record is many-to-many and queried from both sides ("tags on this contact",
 * "contacts with this tag"), so it is a join collection, not an array on either side.
 */
export const taggingSchema = z.object({ id: z.string(), tagId: z.string(), recordType: recordTypeSchema, recordId: z.string(), createdAt: isoDate });
export type Tagging = z.infer<typeof taggingSchema>;

export const tagsOf = table<Tag>('tags');
export const taggingsOf = table<Tagging>('taggings');

export const COLORS = ['gray', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'] as const;
