import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedWorkflows } from './seed';

/** M16 Workflows. */
export default defineModule({
  id: 'workflows',
  ref: 'M16',
  name: 'Workflows',
  description: 'Build and operate multi-step automations.',
  synonyms: ['workflow', 'automation', 'automate', 'sequence', 'journey', 'rule', 'when this then that', 'runs'],
  actions: [
    a.createWorkflow, a.getWorkflow, a.listWorkflows, a.addWorkflowStep, a.updateWorkflowStep,
    a.removeWorkflowStep, a.validateWorkflow, a.publishWorkflow, a.pauseWorkflow, a.workflowExecutionHistory,
  ],
  seed: seedWorkflows,
});
