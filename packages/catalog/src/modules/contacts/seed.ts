import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { contactsOf, defaultPreferences, ID_PREFIX, type Contact } from './entity';

/**
 * Demo people. Ids are sequential, so other modules' seeds can refer to them:
 * con_0001–0003 are customers (two Sarahs make ambiguity visible),
 * con_0004–0009 are leads' contacts, con_0010 is a customer with an overdue invoice.
 */
export function seedContacts(ctx: ActionContext) {
  type Seed = Pick<Contact, 'firstName' | 'lastName' | 'email' | 'phone'> & { ownerId?: string; daysAgo: number; smsOff?: boolean };
  const people: Seed[] = [
    { firstName: 'Sarah', lastName: 'Chen', email: 'sarah@acme.io', phone: '+1 415 555 0101', ownerId: 'usr_0002', daysAgo: 120 },
    { firstName: 'Sarah', lastName: 'Patel', email: 'sarah.p@globex.com', phone: '+1 212 555 0142', ownerId: 'usr_0003', daysAgo: 90 },
    { firstName: 'Marcus', lastName: 'Webb', email: 'marcus@initech.com', phone: null, daysAgo: 60 },
    { firstName: 'James', lastName: 'Miller', email: 'james.miller@example.com', phone: '+1 646 555 0110', daysAgo: 9 },
    { firstName: 'Aisha', lastName: 'Khan', email: 'aisha.khan@example.com', phone: '+1 312 555 0123', daysAgo: 8 },
    { firstName: 'Tom', lastName: 'Becker', email: 'tom.becker@example.com', phone: '+1 503 555 0134', daysAgo: 6 },
    { firstName: 'Lena', lastName: 'Fischer', email: 'lena.fischer@example.com', phone: '+1 617 555 0145', daysAgo: 5 },
    { firstName: 'Ravi', lastName: 'Iyer', email: 'ravi.iyer@example.com', phone: '+1 408 555 0156', daysAgo: 3, smsOff: true },
    { firstName: 'Maria', lastName: 'Garcia', email: 'maria.garcia@example.com', phone: '+1 305 555 0167', daysAgo: 1 },
    { firstName: 'Ben', lastName: 'Carter', email: 'ben@carterco.com', phone: '+1 720 555 0178', ownerId: 'usr_0002', daysAgo: 200 },
  ];

  const contacts = contactsOf(ctx);
  for (const { daysAgo, ownerId, smsOff, ...person } of people) {
    const at = daysFromNow(ctx, -daysAgo);
    contacts.insert({
      ...person,
      id: ctx.ids.next(ID_PREFIX),
      ownerId: ownerId ?? null,
      preferences: { ...defaultPreferences, sms: !smsOff },
      mergedIntoId: null,
      createdAt: at,
      updatedAt: at,
      archivedAt: null,
    });
  }
}
