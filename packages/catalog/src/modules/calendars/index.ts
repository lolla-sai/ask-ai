import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedCalendars } from './seed';

/** M20 Calendars. */
export default defineModule({
  id: 'calendars',
  ref: 'M20',
  name: 'Calendars',
  description: 'Configure calendars used for appointment booking.',
  synonyms: ['calendar', 'meeting type', 'event type', 'host', 'duration', 'buffer', 'timezone', 'round robin calendar'],
  actions: [
    a.createCalendar, a.getCalendar, a.listCalendars, a.updateCalendarDetails, a.setCalendarTimezone,
    a.assignCalendarHost, a.setAppointmentDuration, a.setBookingBuffer, a.setCalendarVisibility, a.archiveCalendar,
  ],
  seed: seedCalendars,
});
