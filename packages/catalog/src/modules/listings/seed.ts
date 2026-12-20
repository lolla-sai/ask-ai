import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { listingsOf } from './entity';

const ADDRESS = { line1: '1 Market St', city: 'San Francisco', state: 'CA', postalCode: '94105', country: 'US' };
const HOURS = (['mon', 'tue', 'wed', 'thu', 'fri'] as const).map((day) => ({ day, open: '09:00', close: '17:00' }));

/** lst_0001 Google (published, in sync) · lst_0002 Yelp (published, phone changed since → out of sync) · lst_0003 Facebook (draft, no hours or category). */
export function seedListings(ctx: ActionContext) {
  const at = daysFromNow(ctx, -90);
  const profile = { name: 'OurCo', address: ADDRESS, phone: '+1 415 555 0100', hours: HOURS, categories: ['Software company'], website: 'https://ourco.com' };
  listingsOf(ctx).insert({ id: ctx.ids.next('lst'), directory: 'google', ...profile, status: 'published', published: profile, publishedAt: at, createdAt: at, updatedAt: at });
  listingsOf(ctx).insert({ id: ctx.ids.next('lst'), directory: 'yelp', ...profile, phone: '+1 415 555 0123', status: 'published', published: profile, publishedAt: at, createdAt: at, updatedAt: at });
  listingsOf(ctx).insert({ id: ctx.ids.next('lst'), directory: 'facebook', ...profile, hours: [], categories: [], status: 'draft', published: null, publishedAt: null, createdAt: at, updatedAt: at });
}
