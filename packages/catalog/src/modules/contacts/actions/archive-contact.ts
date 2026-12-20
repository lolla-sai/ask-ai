import { archiveAction } from '../../../shared/actions';
import { contactSchema, contactsOf, fullName } from '../entity';

export const archiveContact = archiveAction({
  id: 'contacts.archive',
  ref: 'M01.A05',
  title: 'Archive contact',
  description:
    'Archive (soft-delete) a contact so it no longer appears in searches or audiences. History is kept and it ' +
    'can still be fetched by id. Not for duplicates (use contacts.merge).',
  noun: 'contact',
  rows: contactsOf,
  schema: contactSchema,
  label: fullName,
  idKey: 'contactId',
  example: { contactId: 'con_0003' },
});
