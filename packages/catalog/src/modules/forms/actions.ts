import { z } from 'zod';
import { ActionError, defineAction, ok, type ActionContext, type AffectedRecord } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, conflict, dateInput, limitInput, mustGet, now, reorder } from '../../shared/kit';
import { lookup, perform } from '../../shared/refs';
import { formFieldTypeSchema, formSchema, formsOf, submissionSchema, submissionsOf, type Form, type FormField } from './entity';

const base = { noun: 'form', rows: formsOf, schema: formSchema, label: (f: Form) => f.name, idKey: 'formId' };
const toKey = (label: string) => label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const fieldInput = { label: z.string().trim().min(1), type: formFieldTypeSchema.default('text'), required: z.boolean().default(false), options: z.array(z.string()).default([]) };

function newField(ctx: ActionContext, f: { label: string; type: FormField['type']; required: boolean; options: string[] }): FormField {
  return { id: ctx.ids.next('ffd'), key: toKey(f.label), label: f.label, type: f.type, required: f.required, options: f.options, validation: {} };
}
function fieldOf(form: Form, fieldId: string) {
  const f = form.fields.find((x) => x.id === fieldId || x.key === fieldId);
  check(f, `${form.name} has no field ${fieldId}`, { fields: form.fields.map((x) => `${x.id} ${x.key}`) });
  return f;
}

export const createForm = defineAction({
  id: 'forms.create',
  ref: 'M18.A01',
  title: 'Create form',
  description: 'Create a draft form. Without fields it starts with First name (required) and Email (required). Publish it to collect responses.',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), fields: z.array(z.object(fieldInput)).optional() }),
  output: formSchema,
  example: { name: 'Webinar sign-up', fields: [{ label: 'First name', required: true }, { label: 'Email', type: 'email', required: true }, { label: 'Company' }] },
  handler({ name, fields }, ctx) {
    if (formsOf(ctx).all().some((f) => f.name.toLowerCase() === name.toLowerCase())) conflict(`Form "${name}" already exists`);
    const specs = fields ?? [{ label: 'First name', type: 'text' as const, required: true, options: [] }, { label: 'Email', type: 'email' as const, required: true, options: [] }];
    const at = now(ctx);
    const form = formsOf(ctx).insert({ id: ctx.ids.next('frm'), name, status: 'draft', fields: specs.map((s) => newField(ctx, s)), publishedAt: null, createdAt: at, updatedAt: at });
    return ok(form, `Created form ${form.name} with fields ${form.fields.map((f) => f.label).join(', ')}`, [{ type: 'form', id: form.id, op: 'create' }]);
  },
});

export const getForm = getAction({ ...base, id: 'forms.get', ref: 'M18.A02', title: 'Get form definition', description: 'Fetch a form with its ordered fields, types and validation rules.', example: 'frm_0001' });

export const listForms = searchAction({
  ...base,
  id: 'forms.list',
  ref: 'M18.A03',
  title: 'List forms',
  description: 'List forms by name and status.',
  text: (f) => [f.name],
  filters: { status: z.enum(['draft', 'published']).optional() },
  match: (f, i) => !i.status || f.status === i.status,
});

export const addFormField = updateAction({
  ...base,
  id: 'forms.addField',
  ref: 'M18.A04',
  title: 'Add form field',
  description: 'Add a field (text, email, phone, number, textarea, dropdown, checkbox) at the end of a form.',
  fields: fieldInput,
  example: { formId: 'frm_0001', label: 'Budget', type: 'number' },
  apply(form, input, ctx) {
    const f = newField(ctx, input);
    if (form.fields.some((x) => x.key === f.key)) conflict(`${form.name} already has a field "${f.key}"`);
    check(f.type !== 'dropdown' || f.options.length, 'A dropdown needs options');
    return { fields: [...form.fields, f] };
  },
  summary: (f) => `${f.name} fields: ${f.fields.map((x) => x.label).join(', ')}`,
});

export const updateFormField = updateAction({
  ...base,
  id: 'forms.updateField',
  ref: 'M18.A05',
  title: 'Update form field',
  description: "Change a field's label, required flag or dropdown options (by field id or key).",
  fields: { fieldId: z.string(), label: z.string().trim().min(1).optional(), required: z.boolean().optional(), options: z.array(z.string()).optional() },
  example: { formId: 'frm_0001', fieldId: 'message', required: true },
  apply(form, { fieldId, ...patch }) {
    const field = fieldOf(form, fieldId);
    const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    return { fields: form.fields.map((f) => (f === field ? { ...f, ...set } : f)) };
  },
  summary: (f) => `Updated a field on ${f.name}`,
});

export const reorderFormFields = updateAction({
  ...base,
  id: 'forms.reorderFields',
  ref: 'M18.A06',
  title: 'Reorder form fields',
  description: 'Set the order of all fields by listing every field id in the new order.',
  fields: { order: z.array(z.string()).min(1) },
  example: { formId: 'frm_0001', order: ['ffd_0002', 'ffd_0001', 'ffd_0003', 'ffd_0004'] },
  apply: (form, { order }) => ({ fields: reorder(form.fields, order, 'field') }),
  summary: (f) => `${f.name} fields: ${f.fields.map((x) => x.label).join(', ')}`,
});

export const setFormValidation = updateAction({
  ...base,
  id: 'forms.setValidationRules',
  ref: 'M18.A07',
  title: 'Set form validation rules',
  description: 'Set rules for one field: required, minLength, maxLength and a regex pattern. Submissions that break them are rejected.',
  fields: { fieldId: z.string(), required: z.boolean().optional(), minLength: z.number().int().min(0).optional(), maxLength: z.number().int().positive().optional(), pattern: z.string().optional() },
  example: { formId: 'frm_0001', fieldId: 'message', minLength: 10, maxLength: 1000 },
  apply(form, { fieldId, required, ...rules }) {
    const field = fieldOf(form, fieldId);
    if (rules.pattern) { try { new RegExp(rules.pattern); } catch { throw new ActionError('VALIDATION', 'pattern is not a valid regex'); } }
    const set = Object.fromEntries(Object.entries(rules).filter(([, v]) => v !== undefined));
    return { fields: form.fields.map((f) => (f === field ? { ...f, required: required ?? f.required, validation: { ...f.validation, ...set } } : f)) };
  },
  summary: (f) => `Updated validation on ${f.name}`,
});

export const publishForm = transitionAction({
  ...base,
  id: 'forms.publish',
  ref: 'M18.A08',
  title: 'Publish form',
  description: 'Make a form live so people can submit it. It needs an email or phone field so responses can become contacts.',
  risk: { external: true },
  from: ['draft'],
  to: 'published',
  example: { formId: 'frm_0002' },
  guard: (form) => check(form.fields.some((f) => f.type === 'email' || f.type === 'phone'), `${form.name} needs an email or phone field`),
  extra: (_f, _i, ctx) => ({ publishedAt: now(ctx) }),
  summary: (f) => `Published form ${f.name}`,
});

function validate(form: Form, data: Record<string, string | number | boolean>) {
  const errors: string[] = [];
  for (const f of form.fields) {
    const v = data[f.key];
    if (v === undefined || v === '') {
      if (f.required) errors.push(`${f.label} is required`);
      continue;
    }
    const s = String(v);
    if (f.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) errors.push(`${f.label} must be an email`);
    if (f.type === 'number' && Number.isNaN(Number(v))) errors.push(`${f.label} must be a number`);
    if (f.type === 'dropdown' && !f.options.includes(s)) errors.push(`${f.label} must be one of ${f.options.join(', ')}`);
    if (f.validation.minLength !== undefined && s.length < f.validation.minLength) errors.push(`${f.label} is too short`);
    if (f.validation.maxLength !== undefined && s.length > f.validation.maxLength) errors.push(`${f.label} is too long`);
    if (f.validation.pattern && !new RegExp(f.validation.pattern).test(s)) errors.push(`${f.label} has the wrong format`);
  }
  const unknown = Object.keys(data).filter((k) => !form.fields.some((f) => f.key === k));
  if (unknown.length) errors.push(`Unknown fields: ${unknown.join(', ')}`);
  return errors;
}

export const submitForm = defineAction({
  id: 'forms.submit',
  ref: 'M18.A09',
  title: 'Submit simulated form response',
  description: 'Simulate someone filling in a published form (for testing). Data is keyed by field key. Matches or creates the contact by email.',
  kind: 'create',
  input: z.object({ formId: z.string(), data: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])) }),
  output: submissionSchema,
  example: { formId: 'frm_0001', data: { first_name: 'Chris', email: 'chris@example.com', message: 'Interested in a demo for my team' } },
  async handler({ formId, data }, ctx) {
    const form = mustGet(formsOf(ctx), formId, 'form');
    check(form.status === 'published', `${form.name} is not published`);
    const errors = validate(form, data);
    if (errors.length) throw new ActionError('VALIDATION', errors.join('; '), { errors });

    const affected: AffectedRecord[] = [];
    const email = form.fields.find((f) => f.type === 'email');
    let contactId: string | null = null;
    if (email && data[email.key]) {
      const address = String(data[email.key]).toLowerCase();
      const found = (await lookup(ctx, 'contacts.search', { query: address })).items as Array<{ id: string; email: string | null }>;
      contactId = found.find((c) => c.email === address)?.id ?? null;
      if (!contactId) {
        const first = data.first_name ?? data.name ?? address.split('@')[0];
        const created = await perform(ctx, 'contacts.create', { firstName: String(first), lastName: data.last_name ? String(data.last_name) : undefined, email: address, phone: data.phone ? String(data.phone) : undefined });
        contactId = String(created.id);
        affected.push({ type: 'contact', id: contactId, op: 'create' });
      }
    }
    const sub = submissionsOf(ctx).insert({ id: ctx.ids.next('fsb'), formId, contactId, data, submittedAt: now(ctx) });
    affected.push({ type: 'form_submission', id: sub.id, op: 'create' });
    return ok(sub, `Recorded ${form.name} submission${contactId ? ` from ${contactId}` : ''}`, affected);
  },
});

export const listFormSubmissions = defineAction({
  id: 'forms.listSubmissions',
  ref: 'M18.A10',
  title: 'List form submissions',
  description: 'Responses to a form, newest first, optionally since a date or for one contact.',
  kind: 'read',
  input: z.object({ formId: z.string(), since: dateInput.optional(), contactId: z.string().optional(), limit: limitInput }),
  output: z.object({ items: z.array(submissionSchema), total: z.number().int() }),
  example: { formId: 'frm_0001' },
  handler({ formId, since, contactId, limit }, ctx) {
    const form = mustGet(formsOf(ctx), formId, 'form');
    const items = submissionsOf(ctx).all().filter((s) => s.formId === formId && (!since || s.submittedAt >= since) && (!contactId || s.contactId === contactId)).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    return ok({ items: items.slice(0, limit), total: items.length }, `${items.length} submissions to ${form.name}`);
  },
});
