import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { check, mustGet } from '../../../shared/kit';
import { contactsOf, fullName, RELATIONSHIP_PREFIX, relationshipSchema, relationshipsOf } from '../entity';

export const addContactRelationship = defineAction({
  id: 'contacts.addRelationship',
  ref: 'M01.A09',
  title: 'Add contact relationship',
  description:
    'Record how two contacts are related, e.g. "spouse", "assistant", "referred by". Repeating the same pair and ' +
    'type changes nothing. Not for contact ↔ company links (use companies.linkContact).',
  kind: 'link',
  input: z.object({
    contactId: z.string(),
    relatedContactId: z.string(),
    type: z.string().trim().min(2).toLowerCase().describe('Relationship, e.g. "assistant"'),
  }),
  output: relationshipSchema,
  example: { contactId: 'con_0001', relatedContactId: 'con_0003', type: 'referred by' },

  handler({ contactId, relatedContactId, type }, ctx) {
    check(contactId !== relatedContactId, 'A contact cannot be related to itself');
    const a = mustGet(contactsOf(ctx), contactId, 'contact');
    const b = mustGet(contactsOf(ctx), relatedContactId, 'contact');
    const rels = relationshipsOf(ctx);
    const existing = rels.all().find((r) => r.contactId === contactId && r.relatedContactId === relatedContactId && r.type === type);
    if (existing) return ok(existing, `${fullName(a)} is already linked to ${fullName(b)} as ${type}`);

    const rel = rels.insert({
      id: ctx.ids.next(RELATIONSHIP_PREFIX),
      contactId,
      relatedContactId,
      type,
      createdAt: ctx.clock.now().toISOString(),
    });
    return ok(rel, `${fullName(a)} → ${fullName(b)}: ${type}`, [{ type: 'contact_relationship', id: rel.id, op: 'link' }]);
  },
});
