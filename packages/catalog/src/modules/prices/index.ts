import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedPrices } from './seed';

/** M26 Prices. */
export default defineModule({
  id: 'prices',
  ref: 'M26',
  name: 'Prices',
  description: 'Define product prices and billing intervals.',
  synonyms: ['price', 'pricing', 'cost', 'rate', 'billing interval', 'monthly', 'yearly', 'trial', 'plan price'],
  actions: [
    a.createPrice, a.getPrice, a.listPrices, a.updatePriceLabel, a.setPriceAmount,
    a.setPriceCurrency, a.setBillingInterval, a.setTrialPeriod, a.setDefaultPrice, a.archivePrice,
  ],
  seed: seedPrices,
});
