import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedFunnels } from './seed';

/** M36 Funnels. */
export default defineModule({
  id: 'funnels',
  ref: 'M36',
  name: 'Funnels',
  description: 'Configure ordered journeys toward conversion.',
  synonyms: ['funnel', 'sales funnel', 'journey', 'conversion path', 'opt-in', 'upsell', 'drop-off', 'conversion rate'],
  actions: [
    a.createFunnel, a.getFunnel, a.listFunnels, a.addFunnelStep, a.reorderFunnelSteps,
    a.removeFunnelStep, a.linkLandingPageToStep, a.setFunnelGoal, a.publishFunnel, a.funnelMetrics,
  ],
  seed: seedFunnels,
});
