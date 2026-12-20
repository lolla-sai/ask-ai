import { z } from 'zod';
import { updateAction } from '../../../shared/actions';
import { activeUser } from '../../../shared/refs';
import { contactSchema, contactsOf, fullName } from '../entity';

export const assignContactOwner = updateAction({
  id: 'contacts.assignOwner',
  ref: 'M01.A07',
  title: 'Assign contact owner',
  description:
    'Make an active user the owner of a contact. Use users.list or teams.getWorkload to pick the user. ' +
    'Not for leads (leads.assignOwner) or deals (opportunities.assignOwner).',
  noun: 'contact',
  rows: contactsOf,
  schema: contactSchema,
  label: fullName,
  idKey: 'contactId',
  fields: { ownerId: z.string().describe('User id, e.g. usr_0002') },
  example: { contactId: 'con_0001', ownerId: 'usr_0002' },
  async apply(contact, { ownerId }, ctx) {
    if (contact.ownerId === ownerId) return null;
    await activeUser(ctx, ownerId);
    return { ownerId };
  },
  summary: (c) => `${fullName(c)} is now owned by ${c.ownerId}`,
});
