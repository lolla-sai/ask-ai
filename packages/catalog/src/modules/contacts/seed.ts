import type { ActionContext } from '@ask-ai/action-kit';
import { contactsOf, ID_PREFIX, type Contact } from './entity';

/** Small, deliberate demo data: two Sarahs make ambiguity visible. */
export function seedContacts(ctx: ActionContext) {
  const now = ctx.clock.now().toISOString();
  const people: Array<Pick<Contact, 'firstName' | 'lastName' | 'email' | 'phone'>> = [
    { firstName: 'Sarah', lastName: 'Chen', email: 'sarah@acme.io', phone: '+1 415 555 0101' },
    { firstName: 'Sarah', lastName: 'Patel', email: 'sarah.p@globex.com', phone: '+1 212 555 0142' },
    { firstName: 'Marcus', lastName: 'Webb', email: 'marcus@initech.com', phone: null },
  ];

  const contacts = contactsOf(ctx);
  for (const person of people) {
    contacts.insert({
      ...person,
      id: ctx.ids.next(ID_PREFIX),
      ownerId: null,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    });
  }
}
