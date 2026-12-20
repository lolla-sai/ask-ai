import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedListings } from './seed';

/** M46 Business Listings. */
export default defineModule({
  id: 'listings',
  ref: 'M46',
  name: 'Business Listings',
  description: 'Manage business profiles in simulated directories.',
  synonyms: ['listing', 'business profile', 'google business', 'directory', 'yelp', 'local seo', 'opening hours', 'nap', 'citations'],
  actions: [
    a.createListing, a.getListing, a.searchListings, a.updateListingName, a.updateListingAddress,
    a.updateListingPhone, a.setListingHours, a.setListingCategories, a.publishListing, a.listingSyncStatus,
  ],
  seed: seedListings,
});
