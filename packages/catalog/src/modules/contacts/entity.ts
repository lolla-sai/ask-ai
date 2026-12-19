import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';

/** The stored shape of a contact. Output schemas build on this. */
export const contactSchema = z.object({
  id: z.string(),
  firstName: z.string(),
  lastName: z.string().nullable(),
  email: z.email().nullable(),
  phone: z.string().nullable(),
  ownerId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  archivedAt: z.iso.datetime().nullable(),
});
export type Contact = z.infer<typeof contactSchema>;

export const ID_PREFIX = 'con';

/** Typed access to this module's collection. */
export const contactsOf = (ctx: ActionContext) => ctx.store.collection<Contact>('contacts');

export const fullName = (c: Pick<Contact, 'firstName' | 'lastName'>) =>
  [c.firstName, c.lastName].filter(Boolean).join(' ');
