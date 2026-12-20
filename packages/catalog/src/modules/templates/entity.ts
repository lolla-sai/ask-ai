import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const variableSchema = z.object({
  name: z.string().describe('Placeholder name as used in {{…}}, e.g. contact.firstName'),
  required: z.boolean(),
  defaultValue: z.string().nullable(),
  description: z.string().nullable(),
});

/**
 * Variables and saved versions belong to the template and are always read with it,
 * so both are JSON arrays on the row. Versions are capped by how often people edit.
 */
export const templateSchema = z.object({
  id: z.string(),
  name: z.string(),
  channel: z.enum(['email', 'sms']),
  subject: z.string().nullable(),
  body: z.string(),
  variables: z.array(variableSchema),
  version: z.number().int(),
  versions: z.array(z.object({ version: z.number().int(), subject: z.string().nullable(), body: z.string(), savedAt: isoDate, savedBy: z.string() })),
  ...timestamps,
  archivedAt: isoDate.nullable(),
});
export type Template = z.infer<typeof templateSchema>;

export const templatesOf = table<Template>('message_templates');

const PLACEHOLDER = /\{\{\s*([\w.]+)\s*\}\}/g;

/** Placeholder names used in a text, in order of first use. */
export const placeholders = (...texts: Array<string | null>) => [...new Set(texts.flatMap((t) => [...(t ?? '').matchAll(PLACEHOLDER)].map((m) => m[1]!)))];

/** Replace {{name}} with values; unknown names are left as they are. */
export const fill = (text: string, values: Record<string, string>) => text.replace(PLACEHOLDER, (whole, name: string) => values[name] ?? whole);
