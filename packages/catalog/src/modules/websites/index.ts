import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedWebsites } from './seed';

/** M35 Websites. */
export default defineModule({
  id: 'websites',
  ref: 'M35',
  name: 'Websites',
  description: 'Manage sites and their page collections.',
  synonyms: ['website', 'site', 'domain', 'web page', 'navigation', 'menu', 'home page', 'site seo'],
  actions: [
    a.createWebsite, a.getWebsite, a.listWebsites, a.renameWebsite, a.addWebsitePage,
    a.setWebsiteHomePage, a.updateSiteNavigation, a.setSiteSeoDefaults, a.publishWebsite, a.unpublishWebsite,
  ],
  seed: seedWebsites,
});
