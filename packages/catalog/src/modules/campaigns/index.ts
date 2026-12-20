import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedCampaigns } from './seed';

/** M15 Campaigns. */
export default defineModule({
  id: 'campaigns',
  ref: 'M15',
  name: 'Campaigns',
  description: 'Coordinate audience-based outreach campaigns.',
  synonyms: ['campaign', 'blast', 'broadcast', 'drip', 'sequence', 'outreach', 'promotion', 'newsletter send', 'open rate'],
  actions: [
    a.createCampaign, a.getCampaign, a.listCampaigns, a.setCampaignAudience, a.addCampaignStep,
    a.setCampaignSchedule, a.launchCampaign, a.pauseCampaign, a.resumeCampaign, a.campaignPerformance,
  ],
  seed: seedCampaigns,
});
