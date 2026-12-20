import { z } from 'zod';
import { ActionError, defineAction, ok } from '@ask-ai/action-kit';
import { contactSchema, contactsOf, defaultPreferences, fullName, ID_PREFIX, type Contact } from '../entity';
import { activeUser } from '../../../shared/refs';

export const createContact = defineAction({
  id: 'contacts.create',
  ref: 'M01.A01',
  title: 'Create contact',
  description:
    'Create a new person record with a name and optional email, phone and owner. ' +
    'Fails if another active contact already uses the email. ' +
    'Not for prospects being qualified (use leads.create) or businesses (use companies.create).',
  kind: 'create',
  input: z.object({
    firstName: z.string().trim().min(1).describe('Given name'),
    lastName: z.string().trim().min(1).optional().describe('Family name'),
    email: z.email().optional(),
    phone: z.string().trim().min(5).optional(),
    ownerId: z.string().optional().describe('User id of the contact owner'),
  }),
  output: contactSchema,
  example: { firstName: 'Sarah', lastName: 'Lee', email: 'sarah.lee@acme.io' },

  async handler(input, ctx) {
    const contacts = contactsOf(ctx);
    const email = input.email?.toLowerCase();

    // A real business rule, so the handler can fail meaningfully.
    if (email && contacts.all().some((c) => c.email === email && c.archivedAt === null)) {
      throw new ActionError('CONFLICT', `A contact with ${email} already exists`, { email });
    }

    if (input.ownerId) await activeUser(ctx, input.ownerId);

    const now = ctx.clock.now().toISOString();
    const contact: Contact = {
      id: ctx.ids.next(ID_PREFIX),
      firstName: input.firstName,
      lastName: input.lastName ?? null,
      email: email ?? null,
      phone: input.phone ?? null,
      ownerId: input.ownerId ?? null,
      preferences: { ...defaultPreferences },
      mergedIntoId: null,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    contacts.insert(contact);

    return ok(contact, `Created contact ${fullName(contact)} (${contact.id})`, [
      { type: 'contact', id: contact.id, op: 'create' },
    ]);
  },
});
