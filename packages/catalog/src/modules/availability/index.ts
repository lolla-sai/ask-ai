import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedAvailability } from './seed';

/** M22 Availability. */
export default defineModule({
  id: 'availability',
  ref: 'M22',
  name: 'Availability',
  description: 'Manage bookable time and scheduling constraints.',
  synonyms: ['availability', 'working hours', 'free slot', 'open time', 'schedule', 'out of office', 'time off', 'busy', 'conflict', 'when is free'],
  actions: [
    a.setWeeklyHours, a.getWeeklyHours, a.addDateOverride, a.removeDateOverride, a.blockTime,
    a.removeTimeBlock, a.setMinimumNotice, a.setMaximumHorizon, a.findAvailableSlots, a.checkSchedulingConflicts,
  ],
  seed: seedAvailability,
});
