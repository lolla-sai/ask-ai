import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedInvoices } from './seed';

/** M28 Invoices. */
export default defineModule({
  id: 'invoices',
  ref: 'M28',
  name: 'Invoices',
  description: 'Issue invoices and track outstanding balances.',
  synonyms: ['invoice', 'bill', 'billing', 'overdue', 'outstanding balance', 'unpaid', 'accounts receivable', 'payment reminder', 'dunning', 'owes money', 'owed', 'still owe'],
  actions: [
    a.createInvoice, a.getInvoice, a.searchInvoices, a.addInvoiceLineItem, a.updateDraftInvoice,
    a.setInvoiceDueDate, a.issueInvoice, a.sendInvoiceReminder, a.voidInvoice, a.listOverdueInvoices,
  ],
  seed: seedInvoices,
});
