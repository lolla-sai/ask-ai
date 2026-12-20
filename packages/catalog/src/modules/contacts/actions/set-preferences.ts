import { z } from 'zod';
import { updateAction } from '../../../shared/actions';
import { contactSchema, contactsOf, fullName } from '../entity';

export const setContactPreferences = updateAction({
  id: 'contacts.setPreferences',
  ref: 'M01.A08',
  title: 'Set communication preferences',
  description:
    'Turn email, SMS or call permission on or off for a contact. Sending actions refuse channels that are off. ' +
    'Inbound STOP messages and unsubscribes call this automatically.',
  noun: 'contact',
  rows: contactsOf,
  schema: contactSchema,
  label: fullName,
  idKey: 'contactId',
  fields: {
    email: z.boolean().optional().describe('Allow marketing and transactional email'),
    sms: z.boolean().optional().describe('Allow text messages'),
    calls: z.boolean().optional().describe('Allow phone calls'),
  },
  example: { contactId: 'con_0002', sms: false },
  apply(contact, input) {
    const next = {
      email: input.email ?? contact.preferences.email,
      sms: input.sms ?? contact.preferences.sms,
      calls: input.calls ?? contact.preferences.calls,
    };
    const same = JSON.stringify(next) === JSON.stringify(contact.preferences);
    return same ? null : { preferences: next };
  },
  summary: (c) =>
    `${fullName(c)} preferences: email ${c.preferences.email ? 'on' : 'off'}, SMS ${c.preferences.sms ? 'on' : 'off'}, ` +
    `calls ${c.preferences.calls ? 'on' : 'off'}`,
});
