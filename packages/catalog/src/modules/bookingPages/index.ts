import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedBookingPages } from './seed';

/** M23 Booking Pages. */
export default defineModule({
  id: 'bookingPages',
  ref: 'M23',
  name: 'Booking Pages',
  description: 'Configure the public booking experience.',
  synonyms: ['booking page', 'scheduling page', 'scheduling link', 'booking link', 'self-serve booking', 'intake questions'],
  actions: [
    a.createBookingPage, a.getBookingPage, a.listBookingPages, a.updateBookingPageContent, a.linkBookingCalendar,
    a.setBookingIntakeFields, a.setBookingConfirmation, a.setBookingRedirect, a.publishBookingPage, a.unpublishBookingPage,
  ],
  seed: seedBookingPages,
});
