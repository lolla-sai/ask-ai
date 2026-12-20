import type { ActionContext } from '@ask-ai/action-kit';
import { now } from '../../shared/kit';
import { teamMembersOf, teamsOf } from './entity';

/** tem_0001 Sales (Priya, Diego, Olivia; managed by Priya), tem_0002 Support (Emma). */
export function seedTeams(ctx: ActionContext) {
  const at = now(ctx);
  const teams: Array<[string, string, string[], 'round_robin' | 'least_busy']> = [
    ['Sales', 'usr_0002', ['usr_0002', 'usr_0003', 'usr_0006'], 'least_busy'],
    ['Support', 'usr_0004', ['usr_0004'], 'round_robin'],
  ];
  for (const [name, managerId, members, strategy] of teams) {
    const id = ctx.ids.next('tem');
    teamsOf(ctx).insert({ id, name, managerId, assignmentStrategy: strategy, createdAt: at, updatedAt: at, archivedAt: null });
    for (const userId of members) teamMembersOf(ctx).insert({ id: ctx.ids.next('tmm'), teamId: id, userId, joinedAt: at });
  }
}
