import { z } from 'zod';
import { ActionError, type ActionContext } from '@ask-ai/action-kit';
import { check } from './kit';

/**
 * Cross-module lookups. A module checks another module's record through that
 * module's public `get` action (ctx.call), never by importing its code, so the
 * other module's validation and error messages apply.
 *
 * Read-only joins over many rows (reports, workload, timelines) read the owning
 * module's collection by name instead, like a SQL join. Writes to another
 * module's data always go through its actions.
 */

export async function lookup(ctx: ActionContext, actionId: string, input: unknown): Promise<Record<string, unknown>> {
  const result = await ctx.call(actionId, input);
  if (!result.ok) throw new ActionError(result.error.code, result.error.message, result.error.details);
  return result.data as Record<string, unknown>;
}

/** Run another module's write action and fail this one with the same error if it fails. */
export const perform = lookup;

const contactRef = z.object({
  id: z.string(),
  firstName: z.string(),
  lastName: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  archivedAt: z.string().nullable(),
  preferences: z.object({ email: z.boolean(), sms: z.boolean(), calls: z.boolean() }),
});
export type ContactRef = z.infer<typeof contactRef> & { name: string };

/** The contact must exist and not be archived. */
export async function activeContact(ctx: ActionContext, contactId: string): Promise<ContactRef> {
  const contact = contactRef.parse(await lookup(ctx, 'contacts.get', { contactId }));
  const name = [contact.firstName, contact.lastName].filter(Boolean).join(' ');
  check(!contact.archivedAt, `Contact ${name} is archived; restore it first`);
  return { ...contact, name };
}

const userRef = z.object({ id: z.string(), name: z.string(), email: z.string(), status: z.string() });
export type UserRef = z.infer<typeof userRef>;

/** The user must exist and be active (owners, hosts, assignees). */
export async function activeUser(ctx: ActionContext, userId: string): Promise<UserRef> {
  const user = userRef.parse(await lookup(ctx, 'users.get', { userId }));
  check(user.status === 'active', `${user.name} is ${user.status}; pick an active user`);
  return user;
}

// ---------- polymorphic record references (notes, tags, tasks, custom fields) ----------

export const recordTypes = [
  'contact',
  'company',
  'lead',
  'opportunity',
  'task',
  'appointment',
  'invoice',
  'quote',
  'order',
  'ticket',
  'product',
] as const;
export type RecordType = (typeof recordTypes)[number];
export const recordTypeSchema = z.enum(recordTypes);

const getters: Record<RecordType, [actionId: string, idKey: string]> = {
  contact: ['contacts.get', 'contactId'],
  company: ['companies.get', 'companyId'],
  lead: ['leads.get', 'leadId'],
  opportunity: ['opportunities.get', 'opportunityId'],
  task: ['tasks.get', 'taskId'],
  appointment: ['appointments.get', 'appointmentId'],
  invoice: ['invoices.get', 'invoiceId'],
  quote: ['quotes.get', 'quoteId'],
  order: ['orders.get', 'orderId'],
  ticket: ['tickets.get', 'ticketId'],
  product: ['products.get', 'productId'],
};

/** Collection names, for read-only joins over a record type. */
export const recordCollections: Record<RecordType, string> = {
  contact: 'contacts',
  company: 'companies',
  lead: 'leads',
  opportunity: 'opportunities',
  task: 'tasks',
  appointment: 'appointments',
  invoice: 'invoices',
  quote: 'quotes',
  order: 'orders',
  ticket: 'tickets',
  product: 'products',
};

export const recordRef = {
  recordType: recordTypeSchema.describe('Kind of record'),
  recordId: z.string().describe('Id of that record, e.g. con_0001'),
};

/** Check a polymorphic reference points at a real record. */
export async function ensureRecord(ctx: ActionContext, recordType: RecordType, recordId: string) {
  const [actionId, idKey] = getters[recordType];
  return lookup(ctx, actionId, { [idKey]: recordId });
}
