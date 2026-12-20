import type { ActionContext } from '@ask-ai/action-kit';
import { now } from '../../shared/kit';
import { DEFAULT_STAGES, pipelinesOf } from './entity';

/** pip_0001 Sales (stg_0001 New … stg_0004 Negotiation), pip_0002 Renewals (stg_0005–0006, empty). */
export function seedPipelines(ctx: ActionContext) {
  const at = now(ctx);
  const pipelines: Array<[string, Array<[string, number]>]> = [
    ['Sales', DEFAULT_STAGES],
    ['Renewals', [['Upcoming', 50], ['Committed', 90]]],
  ];
  for (const [name, stages] of pipelines) {
    pipelinesOf(ctx).insert({
      id: ctx.ids.next('pip'),
      name,
      stages: stages.map(([stageName, winProbability]) => ({ id: ctx.ids.next('stg'), name: stageName, winProbability })),
      createdAt: at,
      updatedAt: at,
      archivedAt: null,
    });
  }
}
