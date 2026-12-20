import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedEvents } from './seed';

/** M24 Events. */
export default defineModule({
  id: 'events',
  ref: 'M24',
  name: 'Events',
  description: 'Manage group sessions and registrations.',
  synonyms: ['event', 'webinar', 'workshop', 'class', 'session', 'registration', 'rsvp', 'waitlist', 'check-in', 'attendees'],
  actions: [
    a.createEvent, a.getEvent, a.searchEvents, a.updateEventDetails, a.setEventCapacity,
    a.registerAttendee, a.cancelRegistration, a.addToWaitlist, a.promoteWaitlisted, a.checkInAttendee,
  ],
  seed: seedEvents,
});
