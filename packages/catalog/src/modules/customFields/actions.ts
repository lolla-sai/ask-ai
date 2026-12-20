import { z } from 'zod';
import { ActionError, defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { archiveAction, getAction, searchAction, updateAction } from '../../shared/actions';
import { check, conflict, now } from '../../shared/kit';
import { ensureRecord } from '../../shared/refs';
import { customFieldSchema, customFieldsOf, fieldRecordTypeSchema, fieldTypeSchema, fieldValueSchema, fieldValuesOf, type CustomField } from './entity';

const base = { noun: 'custom field', rows: customFieldsOf, schema: customFieldSchema, label: (f: CustomField) => `${f.recordType}.${f.key}`, idKey: 'fieldId' };
const toKey = (label: string) => label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function resolveField(ctx: ActionContext, field: string, recordType?: string): CustomField {
  const all = customFieldsOf(ctx).all().filter((f) => !f.archivedAt);
  const found = all.find((f) => f.id === field) ?? all.find((f) => f.key === toKey(field) && (!recordType || f.recordType === recordType));
  if (!found) throw new ActionError('NOT_FOUND', `No active custom field "${field}"`, { fields: all.map((f) => `${f.recordType}.${f.key}`) });
  return found;
}

/** Coerce and validate a raw value against a field definition. */
function coerce(field: CustomField, raw: string | number | boolean | null): string | number | boolean | null {
  if (raw === null || raw === '') {
    check(!field.required, `${field.label} is required`);
    return null;
  }
  const v = field.validation;
  const bad = (msg: string): never => {
    throw new ActionError('VALIDATION', `${field.label}: ${msg}`);
  };
  switch (field.type) {
    case 'number': {
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (Number.isNaN(n)) bad('expected a number');
      if (v.min !== undefined && n < v.min) bad(`must be at least ${v.min}`);
      if (v.max !== undefined && n > v.max) bad(`must be at most ${v.max}`);
      return n;
    }
    case 'checkbox':
      return raw === true || raw === 'true' || raw === 'yes';
    case 'date': {
      const d = new Date(String(raw));
      if (Number.isNaN(d.getTime())) bad('expected a date like 2026-12-31');
      return d.toISOString().slice(0, 10);
    }
    case 'dropdown': {
      const opt = field.options.find((o) => o.value.toLowerCase() === String(raw).toLowerCase() || o.label.toLowerCase() === String(raw).toLowerCase());
      if (!opt || opt.retired) bad(`must be one of ${field.options.filter((o) => !o.retired).map((o) => o.label).join(', ')}`);
      return opt!.value;
    }
    default: {
      const s = String(raw);
      if (v.maxLength && s.length > v.maxLength) bad(`must be at most ${v.maxLength} characters`);
      if (v.pattern && !new RegExp(v.pattern).test(s)) bad(`does not match the required format`);
      return s;
    }
  }
}

export const createCustomField = defineAction({
  id: 'customFields.create',
  ref: 'M10.A01',
  title: 'Create custom field',
  description: 'Add a typed field (text, number, date, dropdown, checkbox) to contacts, companies, leads, deals or tickets. The key is derived from the label.',
  kind: 'create',
  input: z.object({
    recordType: fieldRecordTypeSchema,
    label: z.string().trim().min(1),
    type: fieldTypeSchema,
    helpText: z.string().trim().optional(),
    required: z.boolean().default(false),
    options: z.array(z.string().trim().min(1)).optional().describe('Dropdown choices'),
  }),
  output: customFieldSchema,
  example: { recordType: 'contact', label: 'Preferred language', type: 'dropdown', options: ['English', 'Spanish'] },
  handler(input, ctx) {
    const key = toKey(input.label);
    if (customFieldsOf(ctx).all().some((f) => !f.archivedAt && f.recordType === input.recordType && f.key === key)) conflict(`${input.recordType} already has a field "${key}"`);
    check(input.type !== 'dropdown' || input.options?.length, 'A dropdown needs at least one option');
    const at = now(ctx);
    const field = customFieldsOf(ctx).insert({
      id: ctx.ids.next('fld'),
      recordType: input.recordType,
      key,
      label: input.label,
      type: input.type,
      helpText: input.helpText ?? null,
      required: input.required,
      validation: {},
      options: (input.options ?? []).map((o) => ({ value: toKey(o), label: o, retired: false })),
      createdAt: at,
      updatedAt: at,
      archivedAt: null,
    });
    return ok(field, `Created ${field.type} field ${field.recordType}.${field.key}`, [{ type: 'custom_field', id: field.id, op: 'create' }]);
  },
});

export const getCustomField = getAction({ ...base, id: 'customFields.get', ref: 'M10.A02', title: 'Get field definition', description: 'Fetch a custom field definition: type, options, validation, help text.', example: 'fld_0001' });

export const listCustomFields = searchAction({
  ...base,
  id: 'customFields.listForModule',
  ref: 'M10.A03',
  title: 'List fields for module',
  description: 'List custom fields defined for a record type (contact, company, lead, opportunity, ticket).',
  archivable: true,
  text: (f) => [f.label, f.key],
  filters: { recordType: fieldRecordTypeSchema.optional() },
  match: (f, i) => !i.recordType || f.recordType === i.recordType,
  example: { recordType: 'contact' },
});

export const renameFieldLabel = updateAction({
  ...base,
  id: 'customFields.renameLabel',
  ref: 'M10.A04',
  title: 'Rename field label',
  description: 'Change the display label of a field. Its key (used in filters) stays the same.',
  fields: { label: z.string().trim().min(1) },
  example: { fieldId: 'fld_0001', label: 'Business industry' },
  apply: (f, { label }) => (f.label === label ? null : { label }),
  summary: (f) => `Field ${f.key} is labelled "${f.label}"`,
});

export const updateFieldHelpText = updateAction({
  ...base,
  id: 'customFields.updateHelpText',
  ref: 'M10.A05',
  title: 'Update field help text',
  description: 'Set the hint shown under a field.',
  fields: { helpText: z.string().trim() },
  example: { fieldId: 'fld_0001', helpText: 'The industry the customer operates in' },
  apply: (f, { helpText }) => (f.helpText === helpText ? null : { helpText }),
  summary: (f) => `Updated help text of ${f.label}`,
});

export const setFieldValidation = updateAction({
  ...base,
  id: 'customFields.setValidation',
  ref: 'M10.A06',
  title: 'Set field validation rules',
  description: 'Set whether a field is required and its limits: min/max for numbers, maxLength and a regex pattern for text.',
  fields: {
    required: z.boolean().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    maxLength: z.number().int().positive().optional(),
    pattern: z.string().optional().refine((p) => { try { if (p) new RegExp(p); return true; } catch { return false; } }, 'Invalid regex'),
  },
  example: { fieldId: 'fld_0002', min: 1, max: 10000 },
  apply(f, { required, ...rules }) {
    const set = Object.fromEntries(Object.entries(rules).filter(([, v]) => v !== undefined));
    check(!(set.min !== undefined || set.max !== undefined) || f.type === 'number', 'min/max apply to number fields');
    check(!(set.maxLength !== undefined || set.pattern !== undefined) || f.type === 'text', 'maxLength/pattern apply to text fields');
    return { required: required ?? f.required, validation: { ...f.validation, ...set } };
  },
  summary: (f) => `${f.label}: ${f.required ? 'required' : 'optional'} ${JSON.stringify(f.validation)}`,
});

export const addDropdownOption = updateAction({
  ...base,
  id: 'customFields.addOption',
  ref: 'M10.A07',
  title: 'Add dropdown option',
  description: 'Add a choice to a dropdown field (or un-retire it if it was retired).',
  fields: { option: z.string().trim().min(1) },
  example: { fieldId: 'fld_0001', option: 'Healthcare' },
  apply(f, { option }) {
    check(f.type === 'dropdown', `${f.label} is not a dropdown`);
    const value = toKey(option);
    const existing = f.options.find((o) => o.value === value);
    if (existing && !existing.retired) return null;
    return { options: existing ? f.options.map((o) => (o.value === value ? { ...o, retired: false } : o)) : [...f.options, { value, label: option, retired: false }] };
  },
  summary: (f) => `${f.label} options: ${f.options.filter((o) => !o.retired).map((o) => o.label).join(', ')}`,
});

export const retireDropdownOption = updateAction({
  ...base,
  id: 'customFields.retireOption',
  ref: 'M10.A08',
  title: 'Retire dropdown option',
  description: 'Stop offering a dropdown choice. Records that already have it keep their value.',
  risk: { destructive: true },
  fields: { option: z.string().trim().min(1) },
  example: { fieldId: 'fld_0001', option: 'Retail' },
  apply(f, { option }) {
    check(f.type === 'dropdown', `${f.label} is not a dropdown`);
    const opt = f.options.find((o) => o.value === toKey(option) || o.label.toLowerCase() === option.toLowerCase());
    check(opt, `${f.label} has no option "${option}"`);
    if (opt.retired) return null;
    check(f.options.filter((o) => !o.retired).length > 1, 'A dropdown needs at least one active option');
    return { options: f.options.map((o) => (o === opt ? { ...o, retired: true } : o)) };
  },
  summary: (f) => `${f.label} options: ${f.options.filter((o) => !o.retired).map((o) => o.label).join(', ')}`,
});

export const setFieldValue = defineAction({
  id: 'customFields.setValue',
  ref: 'M10.A09',
  title: 'Set record field value',
  description: "Set a custom field's value on a record, e.g. Industry = Retail on contact con_0001. The value is checked against the field type and rules; null clears it.",
  kind: 'update',
  input: z.object({
    field: z.string().describe('Field id or key, e.g. fld_0001 or "industry"'),
    recordId: z.string(),
    recordType: fieldRecordTypeSchema.optional().describe('Needed only when a key exists on several record types'),
    value: z.union([z.string(), z.number(), z.boolean()]).nullable(),
  }),
  output: fieldValueSchema,
  example: { field: 'industry', recordType: 'contact', recordId: 'con_0001', value: 'Retail' },
  async handler(input, ctx) {
    const field = resolveField(ctx, input.field, input.recordType);
    await ensureRecord(ctx, field.recordType, input.recordId);
    const value = coerce(field, input.value);
    const values = fieldValuesOf(ctx);
    const existing = values.all().find((v) => v.fieldId === field.id && v.recordId === input.recordId);
    const at = now(ctx);
    const row = existing
      ? values.update(existing.id, { value, updatedAt: at })
      : values.insert({ id: ctx.ids.next('fvl'), fieldId: field.id, recordType: field.recordType, recordId: input.recordId, value, updatedAt: at });
    return ok(row, `${field.label} on ${input.recordId} = ${String(value)}`, [{ type: 'custom_field_value', id: row.id, op: existing ? 'update' : 'create' }]);
  },
});

export const archiveCustomField = archiveAction({
  ...base,
  id: 'customFields.archive',
  ref: 'M10.A10',
  title: 'Archive custom field',
  description: 'Archive a field so it is hidden and no longer settable. Stored values are kept.',
  example: { fieldId: 'fld_0003' },
});
