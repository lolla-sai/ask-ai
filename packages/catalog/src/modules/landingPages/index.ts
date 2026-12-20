import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedLandingPages } from './seed';

/** M37 Landing Pages. */
export default defineModule({
  id: 'landingPages',
  ref: 'M37',
  name: 'Landing Pages',
  description: 'Build and publish individual conversion pages.',
  synonyms: ['landing page', 'squeeze page', 'opt-in page', 'page section', 'headline', 'hero', 'page builder'],
  actions: [
    a.createLandingPage, a.getLandingPage, a.searchLandingPages, a.updateLandingPageContent, a.addPageSection,
    a.reorderPageSections, a.attachFormToPage, a.setPageSeo, a.publishLandingPage, a.unpublishLandingPage,
  ],
  seed: seedLandingPages,
});
