import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { dateInput, inRange } from '../../../shared/kit';
import { contactSchema, contactsOf, fullName } from '../entity';

export const searchContacts = defineAction({
  id: 'contacts.search',
  ref: 'M01.A03',
  title: 'Search contacts',
  description:
    'Find contacts whose name, email or phone contains the query (case-insensitive), optionally by owner or ' +
    'creation date. Returns several matches when a name is ambiguous. Not for leads (use leads.search).',
  kind: 'read',
  input: z.object({
    query: z.string().trim().optional().describe('Text to match; omit to list all'),
    ownerId: z.string().optional().describe('Only contacts owned by this user id'),
    unowned: z.boolean().optional().describe('Only contacts without an owner'),
    createdAfter: dateInput.optional(),
    createdBefore: dateInput.optional(),
    includeArchived: z.boolean().default(false),
    limit: z.number().int().min(1).max(100).default(20),
  }),
  output: z.object({
    items: z.array(contactSchema),
    total: z.number().int(),
  }),
  example: { query: 'sarah' },

  handler({ query, ownerId, unowned, createdAfter, createdBefore, includeArchived, limit }, ctx) {
    const q = query?.toLowerCase();
    const matches = contactsOf(ctx)
      .all()
      .filter((c) => includeArchived || c.archivedAt === null)
      .filter((c) => !q || [fullName(c), c.email, c.phone].some((v) => v?.toLowerCase().includes(q)))
      .filter((c) => !ownerId || c.ownerId === ownerId)
      .filter((c) => !unowned || c.ownerId === null)
      .filter((c) => inRange(c.createdAt, createdAfter, createdBefore));

    return ok(
      { items: matches.slice(0, limit), total: matches.length },
      `${matches.length} contact${matches.length === 1 ? '' : 's'} found`,
    );
  },
});
