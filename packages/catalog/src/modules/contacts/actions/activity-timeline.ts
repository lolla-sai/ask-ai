import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { dateInput, mustGet } from '../../../shared/kit';
import { contactsOf, fullName } from '../entity';

type Loose = Record<string, unknown> & { id: string };
const s = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * Where a contact's activity lives. Read-only join over other modules' collections:
 * each entry says how to find rows for the contact and how to describe them.
 */
const sources: Array<{ collection: string; type: string; at: (r: Loose) => string; text: (r: Loose) => string; of?: (r: Loose, id: string) => boolean }> = [
  { collection: 'leads', type: 'lead', at: (r) => s(r.createdAt), text: (r) => `Lead (${s(r.status)}) from ${s(r.source) || 'unknown source'}` },
  { collection: 'opportunities', type: 'opportunity', at: (r) => s(r.updatedAt), text: (r) => `Deal "${s(r.name)}" ${s(r.status)}, value ${String(r.value)}` },
  { collection: 'sms_messages', type: 'sms', at: (r) => s(r.sentAt) || s(r.createdAt), text: (r) => `SMS ${s(r.direction)} (${s(r.status)}): ${s(r.body).slice(0, 80)}` },
  { collection: 'emails', type: 'email', at: (r) => s(r.sentAt) || s(r.createdAt), text: (r) => `Email ${s(r.direction)} (${s(r.status)}): ${s(r.subject)}` },
  { collection: 'appointments', type: 'appointment', at: (r) => s(r.startAt), text: (r) => `Appointment "${s(r.title)}" (${s(r.status)})` },
  { collection: 'tasks', type: 'task', at: (r) => s(r.createdAt), text: (r) => `Task "${s(r.title)}" (${s(r.status)})`, of: (r, id) => (r.related as Loose | null)?.recordId === id },
  { collection: 'invoices', type: 'invoice', at: (r) => s(r.issuedAt) || s(r.createdAt), text: (r) => `Invoice ${s(r.number)} (${s(r.status)}) total ${String(r.total)}` },
  { collection: 'tickets', type: 'ticket', at: (r) => s(r.createdAt), text: (r) => `Ticket ${s(r.number)} "${s(r.subject)}" (${s(r.status)})` },
  { collection: 'form_submissions', type: 'form_submission', at: (r) => s(r.submittedAt), text: (r) => `Submitted form ${s(r.formId)}` },
  { collection: 'notes', type: 'note', at: (r) => s(r.createdAt), text: (r) => `Note: ${s(r.body).slice(0, 80)}`, of: (r, id) => ((r.links as Loose[] | undefined) ?? []).some((l) => l.recordId === id) },
];

const entrySchema = z.object({ at: z.string(), type: z.string(), recordId: z.string(), text: z.string() });

export const contactTimeline = defineAction({
  id: 'contacts.timeline',
  ref: 'M01.A10',
  title: 'View contact activity timeline',
  description:
    "A contact's recent activity across modules, newest first: leads, deals, SMS, email, appointments, tasks, " +
    'invoices, tickets, form submissions and notes. Use it to answer "what happened with X" or "when did they last reply".',
  kind: 'read',
  input: z.object({
    contactId: z.string(),
    since: dateInput.optional().describe('Only activity at or after this date'),
    types: z.array(z.string()).optional().describe('Only these entry types, e.g. ["sms","email"]'),
    limit: z.number().int().min(1).max(100).default(25),
  }),
  output: z.object({ contactId: z.string(), name: z.string(), items: z.array(entrySchema), total: z.number().int() }),
  example: { contactId: 'con_0004', limit: 10 },

  handler({ contactId, since, types, limit }, ctx) {
    const contact = mustGet(contactsOf(ctx), contactId, 'contact');
    const entries = sources
      .filter((src) => !types || types.includes(src.type))
      .flatMap((src) =>
        ctx.store
          .collection<Loose>(src.collection)
          .all()
          .filter((r) => (src.of ? src.of(r, contactId) : r.contactId === contactId))
          .map((r) => ({ at: src.at(r), type: src.type, recordId: r.id, text: src.text(r) })),
      )
      .filter((e) => e.at && (!since || e.at >= since))
      .sort((a, b) => b.at.localeCompare(a.at));

    const name = fullName(contact);
    return ok({ contactId, name, items: entries.slice(0, limit), total: entries.length }, `${entries.length} activity entries for ${name}`);
  },
});
