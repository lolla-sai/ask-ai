import { z } from 'zod';
import { ActionError, defineAction, ok } from '@ask-ai/action-kit';
import { archiveAction, getAction, searchAction, updateAction } from '../../shared/actions';
import { check, conflict, mustGet, now } from '../../shared/kit';
import { lookup } from '../../shared/refs';
import { fill, placeholders, templateSchema, templatesOf, variableSchema, type Template } from './entity';

const base = { noun: 'template', rows: templatesOf, schema: templateSchema, label: (t: Template) => t.name, idKey: 'templateId' };
const autoVariables = (subject: string | null, body: string) =>
  placeholders(subject, body).map((name) => ({ name, required: true, defaultValue: null, description: null }));

export const createTemplate = defineAction({
  id: 'templates.create',
  ref: 'M14.A01',
  title: 'Create message template',
  description: 'Create a reusable email or SMS template. Use {{placeholders}} such as {{contact.firstName}}; they become required variables automatically.',
  kind: 'create',
  input: z.object({
    name: z.string().trim().min(1),
    channel: z.enum(['email', 'sms']),
    subject: z.string().trim().optional().describe('Email only'),
    body: z.string().trim().min(1),
  }),
  output: templateSchema,
  example: { name: 'Demo follow-up', channel: 'email', subject: 'Great meeting you, {{contact.firstName}}', body: 'Hi {{contact.firstName}}, thanks for your time today.' },
  handler(input, ctx) {
    check(input.channel === 'email' ? input.subject : !input.subject, input.channel === 'email' ? 'Email templates need a subject' : 'SMS templates have no subject');
    if (templatesOf(ctx).all().some((t) => !t.archivedAt && t.name.toLowerCase() === input.name.toLowerCase())) conflict(`Template "${input.name}" already exists`);
    const at = now(ctx);
    const subject = input.subject ?? null;
    const tpl = templatesOf(ctx).insert({
      id: ctx.ids.next('tpl'), name: input.name, channel: input.channel, subject, body: input.body,
      variables: autoVariables(subject, input.body), version: 1,
      versions: [{ version: 1, subject, body: input.body, savedAt: at, savedBy: ctx.actor.id }],
      createdAt: at, updatedAt: at, archivedAt: null,
    });
    return ok(tpl, `Created ${tpl.channel} template ${tpl.name} with variables ${tpl.variables.map((v) => v.name).join(', ') || 'none'}`, [{ type: 'template', id: tpl.id, op: 'create' }]);
  },
});

export const getTemplate = getAction({ ...base, id: 'templates.get', ref: 'M14.A02', title: 'Get template', description: 'Fetch a template with its content, variables and version history.', example: 'tpl_0001' });

export const searchTemplates = searchAction({
  ...base,
  id: 'templates.search',
  ref: 'M14.A03',
  title: 'Search templates',
  description: 'Find message templates by name or content, optionally by channel (email/sms).',
  archivable: true,
  text: (t) => [t.name, t.subject, t.body],
  filters: { channel: z.enum(['email', 'sms']).optional() },
  match: (t, f) => !f.channel || t.channel === f.channel,
  example: { query: 'reminder' },
});

export const updateTemplateContent = updateAction({
  ...base,
  id: 'templates.updateContent',
  ref: 'M14.A04',
  title: 'Update template content',
  description: 'Change the subject and/or body. Saves a new version (earlier ones can be restored). New placeholders are added as required variables.',
  fields: { subject: z.string().trim().optional(), body: z.string().trim().min(1).optional() },
  example: { templateId: 'tpl_0002', body: 'Hi {{contact.firstName}}, any questions about {{interest}}? Reply here anytime.' },
  apply(t, { subject, body }, ctx) {
    check(!t.archivedAt, `${t.name} is archived`);
    const nextSubject = t.channel === 'email' ? (subject ?? t.subject) : null;
    const nextBody = body ?? t.body;
    if (nextSubject === t.subject && nextBody === t.body) return null;
    const known = new Set(t.variables.map((v) => v.name));
    const version = t.version + 1;
    return {
      subject: nextSubject,
      body: nextBody,
      version,
      variables: [...t.variables, ...autoVariables(nextSubject, nextBody).filter((v) => !known.has(v.name))],
      versions: [...t.versions, { version, subject: nextSubject, body: nextBody, savedAt: now(ctx), savedBy: ctx.actor.id }],
    };
  },
  summary: (t) => `${t.name} saved as version ${t.version}`,
});

export const archiveTemplate = archiveAction({ ...base, id: 'templates.archive', ref: 'M14.A05', title: 'Archive template', description: 'Archive a template so it can no longer be used for new messages.', example: { templateId: 'tpl_0003' } });

export const duplicateTemplate = defineAction({
  id: 'templates.duplicate',
  ref: 'M14.A06',
  title: 'Duplicate template',
  description: 'Copy a template (current content and variables) under a new name, starting at version 1.',
  kind: 'create',
  input: z.object({ templateId: z.string(), name: z.string().trim().min(1).optional() }),
  output: templateSchema,
  example: { templateId: 'tpl_0001', name: 'Invoice reminder (friendly)' },
  handler({ templateId, name }, ctx) {
    const src = mustGet(templatesOf(ctx), templateId, 'template');
    const copyName = name ?? `${src.name} (copy)`;
    if (templatesOf(ctx).all().some((t) => !t.archivedAt && t.name.toLowerCase() === copyName.toLowerCase())) conflict(`Template "${copyName}" already exists`);
    const at = now(ctx);
    const copy = templatesOf(ctx).insert({ ...src, id: ctx.ids.next('tpl'), name: copyName, version: 1, versions: [{ version: 1, subject: src.subject, body: src.body, savedAt: at, savedBy: ctx.actor.id }], createdAt: at, updatedAt: at, archivedAt: null });
    return ok(copy, `Duplicated ${src.name} as ${copy.name}`, [{ type: 'template', id: copy.id, op: 'create' }]);
  },
});

export const defineTemplateVariables = updateAction({
  ...base,
  id: 'templates.defineVariables',
  ref: 'M14.A07',
  title: 'Define template variables',
  description: 'Set the variables a template accepts: which are required, defaults and descriptions. Replaces the list for the names given; others are kept.',
  fields: { variables: z.array(variableSchema.partial({ required: true, defaultValue: true, description: true })).min(1) },
  example: { templateId: 'tpl_0002', variables: [{ name: 'interest', required: false, defaultValue: 'our plans' }] },
  apply(t, { variables }) {
    const given = new Map(variables.map((v) => [v.name, { name: v.name, required: v.required ?? true, defaultValue: v.defaultValue ?? null, description: v.description ?? null }]));
    const kept = t.variables.filter((v) => !given.has(v.name));
    return { variables: [...kept, ...given.values()] };
  },
  summary: (t) => `${t.name} variables: ${t.variables.map((v) => `${v.name}${v.required ? '*' : ''}`).join(', ')}`,
});

export const validateTemplateVariables = defineAction({
  id: 'templates.validateVariables',
  ref: 'M14.A08',
  title: 'Validate template variables',
  description: 'Check that every {{placeholder}} in the template is defined and every defined variable is used. Required variables with no default must be supplied when rendering.',
  kind: 'read',
  input: z.object({ templateId: z.string() }),
  output: z.object({ valid: z.boolean(), used: z.array(z.string()), undefinedPlaceholders: z.array(z.string()), unusedVariables: z.array(z.string()), mustSupply: z.array(z.string()) }),
  example: { templateId: 'tpl_0001' },
  handler({ templateId }, ctx) {
    const t = mustGet(templatesOf(ctx), templateId, 'template');
    const used = placeholders(t.subject, t.body);
    const defined = new Set(t.variables.map((v) => v.name));
    const undefinedPlaceholders = used.filter((u) => !defined.has(u));
    const unusedVariables = [...defined].filter((d) => !used.includes(d));
    const mustSupply = t.variables.filter((v) => v.required && v.defaultValue === null && used.includes(v.name)).map((v) => v.name);
    const valid = undefinedPlaceholders.length === 0;
    return ok({ valid, used, undefinedPlaceholders, unusedVariables, mustSupply }, valid ? `${t.name} is valid; supply ${mustSupply.join(', ') || 'nothing'}` : `${t.name} uses undefined placeholders: ${undefinedPlaceholders.join(', ')}`);
  },
});

export const renderTemplate = defineAction({
  id: 'templates.render',
  ref: 'M14.A09',
  title: 'Render template with sample data',
  description:
    'Fill a template with values and return the final subject and body. Give contactId to fill contact.* fields automatically, ' +
    'plus data for anything else (e.g. {"invoice.number":"INV-0001"}). Fails listing the missing required variables.',
  kind: 'read',
  input: z.object({
    templateId: z.string(),
    contactId: z.string().optional(),
    data: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
  }),
  output: z.object({ templateId: z.string(), channel: z.enum(['email', 'sms']), subject: z.string().nullable(), body: z.string(), values: z.record(z.string(), z.string()) }),
  example: { templateId: 'tpl_0001', contactId: 'con_0001', data: { 'invoice.number': 'INV-0001', 'invoice.balanceDue': '1200.00', 'invoice.currency': 'USD', 'invoice.dueDate': '2026-12-01' } },
  async handler({ templateId, contactId, data }, ctx) {
    const t = mustGet(templatesOf(ctx), templateId, 'template');
    check(!t.archivedAt, `${t.name} is archived`);
    const values: Record<string, string> = {};
    for (const v of t.variables) if (v.defaultValue !== null) values[v.name] = v.defaultValue;
    if (contactId) {
      const c = await lookup(ctx, 'contacts.get', { contactId });
      for (const [k, v] of Object.entries(c)) if (typeof v === 'string') values[`contact.${k}`] = v;
      values['contact.name'] = [c.firstName, c.lastName].filter(Boolean).join(' ');
    }
    const sender = ctx.store.collection<{ id: string; name: string; email: string }>('users').get(ctx.actor.id);
    if (sender) Object.assign(values, { 'sender.name': sender.name, 'sender.email': sender.email });
    for (const [k, v] of Object.entries(data)) values[k] = String(v);

    const used = placeholders(t.subject, t.body);
    const missing = used.filter((name) => values[name] === undefined && t.variables.find((v) => v.name === name)?.required !== false);
    if (missing.length) throw new ActionError('VALIDATION', `Missing values for ${missing.join(', ')}`, { missing });
    const subject = t.subject === null ? null : fill(t.subject, values);
    const body = fill(t.body, values);
    return ok({ templateId, channel: t.channel, subject, body, values: Object.fromEntries(used.map((u) => [u, values[u] ?? ''])) }, `Rendered ${t.name}: ${subject ?? body.slice(0, 60)}`);
  },
});

export const restoreTemplateVersion = updateAction({
  ...base,
  id: 'templates.restoreVersion',
  ref: 'M14.A10',
  title: 'Restore template version',
  description: 'Bring back the content of an earlier version. It is saved as a new version, so nothing is lost.',
  fields: { version: z.number().int().min(1) },
  example: { templateId: 'tpl_0001', version: 1 },
  apply(t, { version }, ctx) {
    const old = t.versions.find((v) => v.version === version);
    check(old, `${t.name} has no version ${version}`, { versions: t.versions.map((v) => v.version) });
    const next = t.version + 1;
    return { subject: old.subject, body: old.body, version: next, versions: [...t.versions, { version: next, subject: old.subject, body: old.body, savedAt: now(ctx), savedBy: ctx.actor.id }] };
  },
  summary: (t) => `${t.name} restored as version ${t.version}`,
});
