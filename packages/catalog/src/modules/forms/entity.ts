import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const formFieldTypeSchema = z.enum(['text', 'email', 'phone', 'number', 'textarea', 'dropdown', 'checkbox']);

export const formFieldSchema = z.object({
  id: z.string(),
  key: z.string(),
  label: z.string(),
  type: formFieldTypeSchema,
  required: z.boolean(),
  options: z.array(z.string()),
  validation: z.object({ minLength: z.number().int().optional(), maxLength: z.number().int().optional(), pattern: z.string().optional() }),
});
export type FormField = z.infer<typeof formFieldSchema>;

/** Fields are an ordered part of the form: JSON on the row. Submissions are unbounded: their own collection. */
export const formSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(['draft', 'published']),
  fields: z.array(formFieldSchema),
  publishedAt: isoDate.nullable(),
  ...timestamps,
});
export type Form = z.infer<typeof formSchema>;

export const submissionSchema = z.object({
  id: z.string(),
  formId: z.string(),
  contactId: z.string().nullable(),
  data: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  submittedAt: isoDate,
});
export type Submission = z.infer<typeof submissionSchema>;

export const formsOf = table<Form>('forms');
export const submissionsOf = table<Submission>('form_submissions');
