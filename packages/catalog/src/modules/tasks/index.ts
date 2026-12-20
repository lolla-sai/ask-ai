import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedTasks } from './seed';

/** M06 Tasks. */
export default defineModule({
  id: 'tasks',
  ref: 'M06',
  name: 'Tasks',
  description: 'Organize work, deadlines, and assignments.',
  synonyms: ['task', 'to-do', 'todo', 'follow-up', 'follow up', 'reminder', 'due date', 'action item', 'callback'],
  actions: [
    a.createTask, a.getTask, a.searchTasks, a.updateTaskDescription, a.assignTaskOwner,
    a.setTaskDueDate, a.setTaskPriority, a.completeTask, a.reopenTask, a.cancelTask,
  ],
  seed: seedTasks,
});
