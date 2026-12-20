import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const strategySchema = z.enum(['round_robin', 'least_busy', 'manual']);

export const teamSchema = z.object({
  id: z.string(),
  name: z.string(),
  managerId: z.string().nullable(),
  /** How new work is spread across members; teams.getWorkload suggests the next assignee. */
  assignmentStrategy: strategySchema,
  ...timestamps,
  archivedAt: isoDate.nullable(),
});
export type Team = z.infer<typeof teamSchema>;

/** Users ↔ teams is many-to-many and queried both ways, so it is a join collection. */
export const teamMemberSchema = z.object({ id: z.string(), teamId: z.string(), userId: z.string(), joinedAt: isoDate });
export type TeamMember = z.infer<typeof teamMemberSchema>;

export const teamsOf = table<Team>('teams');
export const teamMembersOf = table<TeamMember>('team_members');
