import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedQuotes } from './seed';

/** M27 Quotes. */
export default defineModule({
  id: 'quotes',
  ref: 'M27',
  name: 'Quotes',
  description: 'Prepare proposed purchases for customer acceptance.',
  synonyms: ['quote', 'proposal', 'estimate', 'offer', 'pricing proposal', 'accept quote', 'expiry'],
  actions: [
    a.createQuote, a.getQuote, a.searchQuotes, a.addQuoteLineItem, a.updateQuoteLineItem,
    a.setQuoteExpiry, a.applyQuoteDiscount, a.sendQuote, a.recordQuoteAcceptance, a.convertQuoteToInvoice,
  ],
  seed: seedQuotes,
});
