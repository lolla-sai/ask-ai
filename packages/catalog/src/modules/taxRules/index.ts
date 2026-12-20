import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedTaxRules } from './seed';

/** M34 Tax Rules. */
export default defineModule({
  id: 'taxRules',
  ref: 'M34',
  name: 'Tax Rules',
  description: 'Configure tax calculations for simulated sales.',
  synonyms: ['tax', 'sales tax', 'vat', 'gst', 'tax rate', 'tax exempt', 'tax category', 'tax inclusive'],
  actions: [
    a.createTaxRule, a.getTaxRule, a.listTaxRules, a.setTaxRate, a.setTaxRegion,
    a.setProductTaxCategory, a.setTaxInclusive, a.recordTaxExemption, a.calculateTax, a.deactivateTaxRule,
  ],
  seed: seedTaxRules,
});
