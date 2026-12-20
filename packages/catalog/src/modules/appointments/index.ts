import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedAppointments } from './seed';

/** M21 Appointments. */
export default defineModule({
  id: 'appointments',
  ref: 'M21',
  name: 'Appointments',
  description: 'Manage booked meetings and their outcomes.',
  synonyms: ['appointment', 'meeting', 'booking', 'demo', 'call', 'book a time', 'reschedule', 'no-show', 'consultation'],
  actions: [
    a.createAppointment, a.getAppointment, a.searchAppointments, a.rescheduleAppointment, a.cancelAppointment,
    a.assignAppointmentHost, a.addAppointmentAttendee, a.removeAppointmentAttendee, a.markAttendeeNoShow, a.markAppointmentCompleted,
  ],
  seed: seedAppointments,
});
