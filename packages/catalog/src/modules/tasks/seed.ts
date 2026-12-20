import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { tasksOf, type Task } from './entity';

export function seedTasks(ctx: ActionContext) {
  const rows: Array<[string, Task['status'], Task['priority'], string, number, Task['related']]> = [
    ['Send proposal to Acme', 'open', 'high', 'usr_0002', 2, { recordType: 'opportunity', recordId: 'opp_0001' }],
    ['Call Aisha about demo', 'open', 'normal', 'usr_0002', -1, { recordType: 'lead', recordId: 'led_0002' }],
    ['Prepare Globex onboarding plan', 'completed', 'normal', 'usr_0003', -3, { recordType: 'opportunity', recordId: 'opp_0002' }],
    ['Review support backlog', 'open', 'low', 'usr_0004', 5, null],
  ];
  for (const [title, status, priority, ownerId, due, related] of rows) {
    const at = daysFromNow(ctx, -7);
    tasksOf(ctx).insert({
      id: ctx.ids.next('tsk'), title, description: null, status, priority, ownerId, related,
      dueAt: daysFromNow(ctx, due),
      completedAt: status === 'completed' ? daysFromNow(ctx, -3) : null,
      cancelReason: null, createdAt: at, updatedAt: at,
    });
  }
}
