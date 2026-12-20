import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedSubscriptions } from './seed';

/** M30 Subscriptions. */
export default defineModule({
  id: 'subscriptions',
  ref: 'M30',
  name: 'Subscriptions',
  description: 'Manage recurring customer billing agreements.',
  synonyms: ['subscription', 'recurring billing', 'plan', 'renewal', 'seats', 'trial', 'pause billing', 'cancel plan', 'upgrade', 'downgrade', 'mrr'],
  actions: [
    a.createSubscription, a.getSubscription, a.searchSubscriptions, a.changeSubscriptionPlan, a.updateSubscriptionQuantity,
    a.setSubscriptionTrialEnd, a.pauseSubscription, a.resumeSubscription, a.cancelSubscription, a.previewNextInvoice,
  ],
  seed: seedSubscriptions,
});
