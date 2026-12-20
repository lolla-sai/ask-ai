import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedOpportunities } from './seed';

/** M04 Opportunities. */
export default defineModule({
  id: 'opportunities',
  ref: 'M04',
  name: 'Opportunities',
  description: 'Track individual deals through the sales process.',
  synonyms: ['deal', 'opportunity', 'sale', 'revenue', 'won', 'lost', 'close date', 'deal value'],
  actions: [
    a.createOpportunity, a.getOpportunity, a.searchOpportunities, a.updateOpportunityValue, a.moveOpportunityStage,
    a.assignOpportunityOwner, a.setExpectedCloseDate, a.markOpportunityWon, a.markOpportunityLost, a.reopenOpportunity,
  ],
  seed: seedOpportunities,
});
