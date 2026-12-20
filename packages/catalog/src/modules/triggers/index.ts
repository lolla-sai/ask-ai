import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedTriggers } from './seed';

/** M17 Event Triggers. */
export default defineModule({
  id: 'triggers',
  ref: 'M17',
  name: 'Event Triggers',
  description: 'Connect incoming events to workflow execution.',
  synonyms: ['trigger', 'event', 'when', 'on event', 'webhook', 'fire', 'start automation'],
  actions: [
    a.createTrigger, a.getTrigger, a.listTriggers, a.setTriggerEventType, a.updateTriggerConditions,
    a.bindTriggerWorkflow, a.enableTrigger, a.disableTrigger, a.testTrigger, a.triggerFiringHistory,
  ],
  seed: seedTriggers,
});
