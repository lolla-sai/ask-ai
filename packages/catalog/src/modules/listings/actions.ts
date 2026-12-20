import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, updateAction } from '../../shared/actions';
import { check, conflict, mustGet, now } from '../../shared/kit';
import { dayHoursSchema, directorySchema, listingAddressSchema, listingSchema, listingsOf, type Listing } from './entity';

const base = { noun: 'listing', rows: listingsOf, schema: listingSchema, label: (l: Listing) => `${l.name} on ${l.directory}`, idKey: 'listingId' };
const phoneSchema = z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, 'A phone number like +1 415 555 0100');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const profileOf = (l: Listing) => ({ name: l.name, address: l.address, phone: l.phone, hours: l.hours, categories: l.categories, website: l.website });

/** Problems a directory would reject or flag. */
function issues(l: Listing) {
  const out: string[] = [];
  if (!l.address) out.push('Missing address');
  if (!l.phone) out.push('Missing phone number');
  if (!l.categories.length) out.push('At least one category is required');
  if (!l.hours.length) out.push('Business hours not set');
  return out;
}

export const createListing = defineAction({
  id: 'listings.create',
  ref: 'M46.A01',
  title: 'Create business listing',
  description: 'Create a draft business profile for a directory (Google, Yelp, Facebook, Apple Maps, Bing). Copies details from another listing if given.',
  kind: 'create',
  input: z.object({ directory: directorySchema, name: z.string().trim().min(1).optional(), copyFromListingId: z.string().optional() }),
  output: listingSchema,
  example: { directory: 'bing', copyFromListingId: 'lst_0001' },
  handler({ directory, name, copyFromListingId }, ctx) {
    const src = copyFromListingId ? mustGet(listingsOf(ctx), copyFromListingId, 'listing') : null;
    check(src || name, 'Give a name or a listing to copy from');
    if (listingsOf(ctx).all().some((l) => l.directory === directory && l.name === (name ?? src!.name))) conflict(`There is already a ${directory} listing for ${name ?? src!.name}`);
    const at = now(ctx);
    const l = listingsOf(ctx).insert({
      id: ctx.ids.next('lst'), directory, ...(src ? profileOf(src) : { address: null, phone: null, hours: [], categories: [], website: null }), name: name ?? src!.name,
      status: 'draft', published: null, publishedAt: null, createdAt: at, updatedAt: at,
    });
    return ok(l, `Created ${directory} listing for ${l.name}`, [{ type: 'listing', id: l.id, op: 'create' }]);
  },
});

export const getListing = getAction({ ...base, id: 'listings.get', ref: 'M46.A02', title: 'Get listing details', description: 'Fetch a business listing: name, address, phone, hours, categories, website and publication status.', example: 'lst_0001' });

export const searchListings = searchAction({
  ...base,
  id: 'listings.search',
  ref: 'M46.A03',
  title: 'Search business listings',
  description: 'Find listings by name, directory, status, or out of sync with the directory.',
  text: (l) => [l.name, l.address?.city],
  filters: { directory: directorySchema.optional(), status: z.enum(['draft', 'published']).optional(), outOfSync: z.boolean().optional() },
  match: (l, f) => (!f.directory || l.directory === f.directory) && (!f.status || l.status === f.status) && (!f.outOfSync || (l.status === 'published' && JSON.stringify(profileOf(l)) !== JSON.stringify(l.published))),
});

export const updateListingName = updateAction({
  ...base,
  id: 'listings.updateName',
  ref: 'M46.A04',
  title: 'Update listing name',
  description: 'Change the business name on a listing (publish to push it to the directory).',
  fields: { name: z.string().trim().min(1) },
  example: { listingId: 'lst_0001', name: 'OurCo CRM' },
  apply: (l, { name }) => (l.name === name ? null : { name }),
  summary: (l) => `Listing name: ${l.name}`,
});

export const updateListingAddress = updateAction({
  ...base,
  id: 'listings.updateAddress',
  ref: 'M46.A05',
  title: 'Update listing address',
  description: 'Change the street address on a listing.',
  fields: { address: listingAddressSchema },
  example: { listingId: 'lst_0001', address: { line1: '500 Howard St', city: 'San Francisco', state: 'CA', postalCode: '94105', country: 'US' } },
  apply: (_l, { address }) => ({ address }),
  summary: (l) => `${l.name} address: ${l.address?.line1}, ${l.address?.city}`,
});

export const updateListingPhone = updateAction({
  ...base,
  id: 'listings.updatePhone',
  ref: 'M46.A06',
  title: 'Update listing phone',
  description: 'Change the phone number shown on a listing.',
  fields: { phone: phoneSchema },
  example: { listingId: 'lst_0002', phone: '+1 415 555 0199' },
  apply: (l, { phone }) => (l.phone === phone ? null : { phone }),
  summary: (l) => `${l.name} phone: ${l.phone}`,
});

export const setListingHours = updateAction({
  ...base,
  id: 'listings.setHours',
  ref: 'M46.A07',
  title: 'Set listing business hours',
  description: 'Set opening hours per weekday (days left out are closed).',
  fields: { hours: z.array(z.object({ day: dayHoursSchema.shape.day, open: hhmm, close: hhmm })).max(7) },
  example: { listingId: 'lst_0003', hours: [{ day: 'mon', open: '09:00', close: '17:00' }, { day: 'tue', open: '09:00', close: '17:00' }] },
  apply(_l, { hours }) {
    for (const h of hours) check(h.open < h.close, `${h.day}: open must be before close`);
    const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
    return { hours: days.map((day) => hours.find((h) => h.day === day) ?? { day, open: null, close: null }) };
  },
  summary: (l) => `${l.name} hours: ${l.hours.filter((h) => h.open).map((h) => `${h.day} ${h.open}-${h.close}`).join(', ') || 'closed'}`,
});

export const setListingCategories = updateAction({
  ...base,
  id: 'listings.setCategories',
  ref: 'M46.A08',
  title: 'Set listing categories',
  description: 'Set the business categories a directory files the listing under (first is primary).',
  fields: { categories: z.array(z.string().trim().min(1)).min(1).max(10) },
  example: { listingId: 'lst_0003', categories: ['Software company', 'Marketing agency'] },
  apply: (_l, { categories }) => ({ categories: [...new Set(categories)] }),
  summary: (l) => `${l.name} categories: ${l.categories.join(', ')}`,
});

export const publishListing = defineAction({
  id: 'listings.publish',
  ref: 'M46.A09',
  title: 'Publish listing to simulated directory',
  description: 'Push the current listing details to its directory. Fails listing what is missing (address, phone, category, hours).',
  kind: 'external',
  risk: { external: true },
  input: z.object({ listingId: z.string() }),
  output: listingSchema,
  example: { listingId: 'lst_0002' },
  handler({ listingId }, ctx) {
    const l = mustGet(listingsOf(ctx), listingId, 'listing');
    const problems = issues(l);
    check(!problems.length, `${l.directory} would reject ${l.name}: ${problems.join('; ')}`, { issues: problems });
    const next = listingsOf(ctx).update(l.id, { status: 'published', published: profileOf(l), publishedAt: now(ctx), updatedAt: now(ctx) });
    return ok(next, `Published ${l.name} to ${l.directory}`, [{ type: 'listing', id: l.id, op: 'update' }]);
  },
});

export const listingSyncStatus = defineAction({
  id: 'listings.syncStatus',
  ref: 'M46.A10',
  title: 'Get listing sync status',
  description: 'Whether the directory shows the current details: in_sync, out_of_sync (with the fields that differ), not_published, plus any problems. Without listingId, checks every listing.',
  kind: 'read',
  input: z.object({ listingId: z.string().optional() }),
  output: z.object({ items: z.array(z.object({ listingId: z.string(), directory: z.string(), name: z.string(), status: z.enum(['in_sync', 'out_of_sync', 'not_published']), changedFields: z.array(z.string()), issues: z.array(z.string()), lastPublishedAt: z.string().nullable() })) }),
  example: {},
  handler({ listingId }, ctx) {
    const rows = listingId ? [mustGet(listingsOf(ctx), listingId, 'listing')] : listingsOf(ctx).all();
    const items = rows.map((l) => {
      const cur = profileOf(l) as Record<string, unknown>;
      const changedFields = l.published ? Object.keys(cur).filter((k) => JSON.stringify(cur[k]) !== JSON.stringify((l.published as Record<string, unknown>)[k])) : [];
      const status = !l.published ? 'not_published' as const : changedFields.length ? 'out_of_sync' as const : 'in_sync' as const;
      return { listingId: l.id, directory: l.directory, name: l.name, status, changedFields, issues: issues(l), lastPublishedAt: l.publishedAt };
    });
    return ok({ items }, items.map((i) => `${i.directory}: ${i.status}${i.changedFields.length ? ` (${i.changedFields.join(', ')} changed)` : ''}${i.issues.length ? `, ${i.issues.length} issues` : ''}`).join('; '));
  },
});
