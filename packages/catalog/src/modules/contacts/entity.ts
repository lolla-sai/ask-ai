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
  /** Channels the person agreed to be contacted on. SMS STOP and email unsubscribes turn these off. */
  preferences: z.object({ email: z.boolean(), sms: z.boolean(), calls: z.boolean() }),
  /** Set when this record was merged into another (it is archived at the same time). */
  mergedIntoId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  archivedAt: z.iso.datetime().nullable(),
});
export type Contact = z.infer<typeof contactSchema>;

export const ID_PREFIX = 'con';
export const RELATIONSHIP_PREFIX = 'rel';

/** Person ↔ person link ("spouse", "assistant"…). Many-to-many, so its own collection. */
export const relationshipSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  relatedContactId: z.string(),
  type: z.string(),
  createdAt: z.iso.datetime(),
});
export type Relationship = z.infer<typeof relationshipSchema>;

export const defaultPreferences = { email: true, sms: true, calls: true };

/** Typed access to this module's collection. */
export const contactsOf = (ctx: Pick<ActionContext, 'store'>) => ctx.store.collection<Contact>('contacts');
export const relationshipsOf = (ctx: Pick<ActionContext, 'store'>) =>
  ctx.store.collection<Relationship>('contact_relationships');

export const fullName = (c: Pick<Contact, 'firstName' | 'lastName'>) =>
  [c.firstName, c.lastName].filter(Boolean).join(' ');
