import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const fieldRecordTypes = ['contact', 'company', 'lead', 'opportunity', 'ticket'] as const;
export const fieldRecordTypeSchema = z.enum(fieldRecordTypes);
export const fieldTypeSchema = z.enum(['text', 'number', 'date', 'dropdown', 'checkbox']);

/** Field definition. Options and validation are part of the definition, so they are JSON on the row. */
export const customFieldSchema = z.object({
  id: z.string(),
  recordType: fieldRecordTypeSchema,
  key: z.string(),
  label: z.string(),
  type: fieldTypeSchema,
  helpText: z.string().nullable(),
  required: z.boolean(),
  validation: z.object({ min: z.number().optional(), max: z.number().optional(), maxLength: z.number().int().optional(), pattern: z.string().optional() }),
  options: z.array(z.object({ value: z.string(), label: z.string(), retired: z.boolean() })),
  ...timestamps,
  archivedAt: isoDate.nullable(),
});
export type CustomField = z.infer<typeof customFieldSchema>;

/**
 * Values are one row per (field, record): unbounded, and queried by field ("everyone with
 * Industry = Retail") as well as by record, so they are a separate collection (EAV style).
 */
export const fieldValueSchema = z.object({
  id: z.string(),
  fieldId: z.string(),
  recordType: fieldRecordTypeSchema,
  recordId: z.string(),
  value: z.union([z.string(), z.number(), z.boolean()]).nullable(),
  updatedAt: isoDate,
});
export type FieldValue = z.infer<typeof fieldValueSchema>;

export const customFieldsOf = table<CustomField>('custom_fields');
export const fieldValuesOf = table<FieldValue>('custom_field_values');
