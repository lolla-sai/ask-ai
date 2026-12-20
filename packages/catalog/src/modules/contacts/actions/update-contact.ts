import { z } from 'zod';
import { conflict } from '../../../shared/kit';
import { updateAction } from '../../../shared/actions';
import { contactSchema, contactsOf, fullName } from '../entity';

export const updateContact = updateAction({
  id: 'contacts.update',
  ref: 'M01.A04',
  title: 'Update contact details',
  description:
    "Change a contact's name, email or phone. Only the fields given change. Fails if the new email belongs to " +
    'another active contact. Not for owner (contacts.assignOwner) or opt-ins (contacts.setPreferences).',
  noun: 'contact',
  rows: contactsOf,
  schema: contactSchema,
  label: fullName,
  idKey: 'contactId',
  fields: {
    firstName: z.string().trim().min(1).optional(),
    lastName: z.string().trim().min(1).optional(),
    email: z.email().toLowerCase().optional(),
    phone: z.string().trim().min(5).optional(),
  },
  example: { contactId: 'con_0001', phone: '+1 415 555 0199' },
  apply(contact, input, ctx) {
    const others = contactsOf(ctx).all().filter((c) => c.id !== contact.id && c.archivedAt === null);
    if (input.email && others.some((c) => c.email === input.email)) {
      conflict(`Another contact already uses ${input.email}`, { email: input.email });
    }
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return Object.keys(patch).length ? patch : null;
  },
  summary: (c) => `Updated contact ${fullName(c)}`,
});
