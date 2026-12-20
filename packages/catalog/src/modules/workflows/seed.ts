import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { workflowRunsOf, workflowsOf } from './entity';

/** wfl_0001 New lead welcome (published, with runs), wfl_0002 Re-engagement (draft, incomplete). */
export function seedWorkflows(ctx: ActionContext) {
  const at = daysFromNow(ctx, -30);
  workflowsOf(ctx).insert({
    id: ctx.ids.next('wfl'), name: 'New lead welcome', description: 'Text new leads, then create a call task', status: 'published', version: 1, publishedAt: at,
    steps: [
      { id: ctx.ids.next('wfs'), type: 'send_sms', config: { templateId: 'tpl_0002' } },
      { id: ctx.ids.next('wfs'), type: 'create_task', config: { title: 'Call new lead', dueInDays: 1 } },
    ],
    createdAt: at, updatedAt: at,
  });
  workflowsOf(ctx).insert({
    id: ctx.ids.next('wfl'), name: 'Re-engagement', description: null, status: 'draft', version: 0, publishedAt: null,
    steps: [
      { id: ctx.ids.next('wfs'), type: 'wait', config: { days: 3 } },
      { id: ctx.ids.next('wfs'), type: 'send_email', config: { templateId: 'tpl_0003' } },
    ],
    createdAt: at, updatedAt: at,
  });
  const runs: Array<[string, 'completed' | 'failed', number, string | null]> = [
    ['con_0004', 'completed', 9, null],
    ['con_0005', 'completed', 8, null],
    ['con_0007', 'completed', 5, null],
    ['con_0009', 'failed', 1, 'send_sms: contact opted out of SMS'],
  ];
  for (const [contactId, status, daysAgo, error] of runs) {
    const startedAt = daysFromNow(ctx, -daysAgo);
    workflowRunsOf(ctx).insert({ id: ctx.ids.next('wfr'), workflowId: 'wfl_0001', version: 1, status, trigger: 'lead.created', contactId, stepsCompleted: status === 'completed' ? 2 : 0, error, startedAt, finishedAt: startedAt });
  }
}
