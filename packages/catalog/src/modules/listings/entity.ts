import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const directorySchema = z.enum(['google', 'yelp', 'facebook', 'apple_maps', 'bing']);
export const listingAddressSchema = z.object({ line1: z.string(), city: z.string(), state: z.string().nullable(), postalCode: z.string(), country: z.string() });
export const dayHoursSchema = z.object({ day: z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']), open: z.string().nullable(), close: z.string().nullable() });

const profile = {
  name: z.string(),
  address: listingAddressSchema.nullable(),
  phone: z.string().nullable(),
  hours: z.array(dayHoursSchema),
  categories: z.array(z.string()),
  website: z.string().nullable(),
};
export const profileSchema = z.object(profile);

/**
 * One business profile on one directory. What was last pushed is kept as `published`
 * (JSON snapshot), so sync status is derived by comparing it with the current profile.
 */
export const listingSchema = z.object({
  id: z.string(),
  directory: directorySchema,
  ...profile,
  status: z.enum(['draft', 'published']),
  published: profileSchema.nullable(),
  publishedAt: isoDate.nullable(),
  ...timestamps,
});
export type Listing = z.infer<typeof listingSchema>;

export const listingsOf = table<Listing>('business_listings');
