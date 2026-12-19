import { z } from 'zod';
import { defineAction, fail, ok } from '@ask-ai/action-kit';
import { contactSchema, contactsOf, fullName } from '../entity';

export const getContact = defineAction({
  id: 'contacts.get',
  ref: 'M01.A02',
  title: 'Get contact details',
  description:
    'Fetch one contact by id, including archived ones. ' +
    'Use contacts.search first when you only have a name or email.',
  kind: 'read',
  input: z.object({
    contactId: z.string().describe('Contact id, e.g. con_0001'),
  }),
  output: contactSchema,
  example: { contactId: 'con_0001' },

  handler({ contactId }, ctx) {
    const contact = contactsOf(ctx).get(contactId);
    if (!contact) return fail('NOT_FOUND', `No contact with id ${contactId}`);
    return ok(contact, `Found ${fullName(contact)}`);
  },
});
