import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { check, mustGet } from '../../../shared/kit';
import { contactSchema, contactsOf, fullName } from '../entity';

export const mergeContacts = defineAction({
  id: 'contacts.merge',
  ref: 'M01.A06',
  title: 'Merge duplicate contacts',
  description:
    'Merge a duplicate contact into the one to keep: empty fields on the kept contact are filled from the ' +
    'duplicate, the stricter communication preferences win, and the duplicate is archived with mergedIntoId set. ' +
    'Irreversible. Use contacts.search first to find both ids.',
  kind: 'update',
  risk: { destructive: true },
  input: z.object({
    keepContactId: z.string().describe('Contact to keep'),
    duplicateContactId: z.string().describe('Contact to merge in and archive'),
  }),
  output: contactSchema,
  example: { keepContactId: 'con_0001', duplicateContactId: 'con_0003' },

  handler({ keepContactId, duplicateContactId }, ctx) {
    check(keepContactId !== duplicateContactId, 'Pick two different contacts to merge');
    const contacts = contactsOf(ctx);
    const keep = mustGet(contacts, keepContactId, 'contact');
    const dupe = mustGet(contacts, duplicateContactId, 'contact');
    check(!keep.archivedAt, `${fullName(keep)} is archived; keep an active contact`);
    check(!dupe.mergedIntoId, `${fullName(dupe)} was already merged into ${dupe.mergedIntoId}`);

    const now = ctx.clock.now().toISOString();
    const kept = contacts.update(keep.id, {
      lastName: keep.lastName ?? dupe.lastName,
      email: keep.email ?? dupe.email,
      phone: keep.phone ?? dupe.phone,
      ownerId: keep.ownerId ?? dupe.ownerId,
      preferences: {
        email: keep.preferences.email && dupe.preferences.email,
        sms: keep.preferences.sms && dupe.preferences.sms,
        calls: keep.preferences.calls && dupe.preferences.calls,
      },
      updatedAt: now,
    });
    contacts.update(dupe.id, { archivedAt: now, mergedIntoId: keep.id, updatedAt: now });

    return ok(kept, `Merged ${fullName(dupe)} (${dupe.id}) into ${fullName(kept)} (${kept.id})`, [
      { type: 'contact', id: kept.id, op: 'update' },
      { type: 'contact', id: dupe.id, op: 'archive' },
    ]);
  },
});
