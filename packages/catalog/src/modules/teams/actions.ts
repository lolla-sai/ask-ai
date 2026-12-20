import { z } from 'zod';
import { ActionError, defineAction, ok } from '@ask-ai/action-kit';
import { archiveAction, getAction, searchAction, updateAction } from '../../shared/actions';
import { check, conflict, mustGet, now } from '../../shared/kit';
import { activeUser } from '../../shared/refs';
import { strategySchema, teamMembersOf, teamSchema, teamsOf, type Team } from './entity';

const base = { noun: 'team', rows: teamsOf, schema: teamSchema, label: (t: Team) => t.name, idKey: 'teamId' };
const memberIds = (ctx: Parameters<typeof teamsOf>[0], teamId: string) =>
  teamMembersOf(ctx).all().filter((m) => m.teamId === teamId).map((m) => m.userId);

export const createTeam = defineAction({
  id: 'teams.create',
  ref: 'M49.A01',
  title: 'Create team',
  description: 'Create a team of users with an optional manager, initial members and assignment strategy (default round_robin).',
  kind: 'create',
  input: z.object({
    name: z.string().trim().min(1),
    managerId: z.string().optional(),
    memberIds: z.array(z.string()).default([]),
    assignmentStrategy: strategySchema.default('round_robin'),
  }),
  output: teamSchema.extend({ memberIds: z.array(z.string()) }),
  example: { name: 'Inbound Sales', memberIds: ['usr_0002', 'usr_0003'] },
  async handler(input, ctx) {
    if (teamsOf(ctx).all().some((t) => !t.archivedAt && t.name.toLowerCase() === input.name.toLowerCase())) conflict(`Team ${input.name} already exists`);
    for (const id of new Set([...input.memberIds, ...(input.managerId ? [input.managerId] : [])])) await activeUser(ctx, id);
    const at = now(ctx);
    const team = teamsOf(ctx).insert({ id: ctx.ids.next('tem'), name: input.name, managerId: input.managerId ?? null, assignmentStrategy: input.assignmentStrategy, createdAt: at, updatedAt: at, archivedAt: null });
    for (const userId of new Set(input.memberIds)) teamMembersOf(ctx).insert({ id: ctx.ids.next('tmm'), teamId: team.id, userId, joinedAt: at });
    return ok({ ...team, memberIds: [...new Set(input.memberIds)] }, `Created team ${team.name} with ${input.memberIds.length} members`, [{ type: 'team', id: team.id, op: 'create' }]);
  },
});

export const getTeam = defineAction({
  id: 'teams.get',
  ref: 'M49.A02',
  title: 'Get team details',
  description: 'Fetch a team with its manager, strategy and member list (ids and names).',
  kind: 'read',
  input: z.object({ teamId: z.string() }),
  output: teamSchema.extend({ members: z.array(z.object({ userId: z.string(), name: z.string(), status: z.string() })) }),
  example: { teamId: 'tem_0001' },
  handler({ teamId }, ctx) {
    const team = mustGet(teamsOf(ctx), teamId, 'team');
    const users = ctx.store.collection<{ id: string; name: string; status: string }>('users');
    const members = memberIds(ctx, teamId).map((id) => ({ userId: id, name: users.get(id)?.name ?? id, status: users.get(id)?.status ?? 'unknown' }));
    return ok({ ...team, members }, `${team.name}: ${members.map((m) => m.name).join(', ') || 'no members'}`);
  },
});

export const listTeams = searchAction({
  ...base,
  id: 'teams.list',
  ref: 'M49.A03',
  title: 'List teams',
  description: 'List teams by name, optionally only those a given user belongs to.',
  archivable: true,
  text: (t) => [t.name],
  filters: { memberId: z.string().optional().describe('Only teams with this user') },
  match: (t, f, ctx) => !f.memberId || memberIds(ctx, t.id).includes(f.memberId),
});

export const renameTeam = updateAction({
  ...base,
  id: 'teams.rename',
  ref: 'M49.A04',
  title: 'Rename team',
  description: 'Change a team name.',
  fields: { name: z.string().trim().min(1) },
  example: { teamId: 'tem_0001', name: 'Sales — West' },
  apply: (t, { name }) => (t.name === name ? null : { name }),
  summary: (t) => `Team renamed to ${t.name}`,
});

const membership = (id: string, ref: string, title: string, description: string, add: boolean) =>
  defineAction({
    id,
    ref,
    title,
    description,
    kind: 'link',
    risk: add ? {} : { destructive: true },
    input: z.object({ teamId: z.string(), userId: z.string() }),
    output: z.object({ teamId: z.string(), memberIds: z.array(z.string()) }),
    example: { teamId: 'tem_0001', userId: 'usr_0006' },
    async handler({ teamId, userId }, ctx) {
      const team = mustGet(teamsOf(ctx), teamId, 'team');
      check(!team.archivedAt, `${team.name} is archived`);
      const existing = teamMembersOf(ctx).all().find((m) => m.teamId === teamId && m.userId === userId);
      if (add && !existing) {
        await activeUser(ctx, userId);
        teamMembersOf(ctx).insert({ id: ctx.ids.next('tmm'), teamId, userId, joinedAt: now(ctx) });
      }
      if (!add && existing) {
        check(team.managerId !== userId, `${userId} manages ${team.name}; assign another manager first`);
        teamMembersOf(ctx).remove(existing.id);
      }
      const changed = add ? !existing : Boolean(existing);
      return ok(
        { teamId, memberIds: memberIds(ctx, teamId) },
        changed ? `${add ? 'Added' : 'Removed'} ${userId} ${add ? 'to' : 'from'} ${team.name}` : `No change: ${userId} ${add ? 'is already' : 'is not'} in ${team.name}`,
        changed ? [{ type: 'team_member', id: `${teamId}:${userId}`, op: add ? 'link' : 'unlink' }] : [],
      );
    },
  });

export const addTeamMember = membership('teams.addMember', 'M49.A05', 'Add team member', 'Add an active user to a team.', true);
export const removeTeamMember = membership('teams.removeMember', 'M49.A06', 'Remove team member', "Remove a user from a team. The team's manager cannot be removed.", false);

export const assignTeamManager = updateAction({
  ...base,
  id: 'teams.assignManager',
  ref: 'M49.A07',
  title: 'Assign team manager',
  description: 'Make an active user the team manager. They are added as a member if they are not one.',
  fields: { userId: z.string() },
  example: { teamId: 'tem_0001', userId: 'usr_0002' },
  async apply(team, { userId }, ctx) {
    if (team.managerId === userId) return null;
    await activeUser(ctx, userId);
    if (!memberIds(ctx, team.id).includes(userId)) teamMembersOf(ctx).insert({ id: ctx.ids.next('tmm'), teamId: team.id, userId, joinedAt: now(ctx) });
    return { managerId: userId };
  },
  summary: (t) => `${t.managerId} now manages ${t.name}`,
});

export const setAssignmentStrategy = updateAction({
  ...base,
  id: 'teams.setAssignmentStrategy',
  ref: 'M49.A08',
  title: 'Set team assignment strategy',
  description: 'How new leads/tasks are spread across the team: round_robin, least_busy (fewest open items) or manual.',
  fields: { strategy: strategySchema },
  example: { teamId: 'tem_0001', strategy: 'least_busy' },
  apply: (t, { strategy }) => (t.assignmentStrategy === strategy ? null : { assignmentStrategy: strategy }),
  summary: (t) => `${t.name} now assigns work ${t.assignmentStrategy.replace('_', ' ')}`,
});

type Loose = Record<string, unknown>;
const OPEN_TICKET = ['new', 'open', 'pending', 'on_hold'];

export const getTeamWorkload = defineAction({
  id: 'teams.getWorkload',
  ref: 'M49.A09',
  title: 'Get team workload',
  description:
    "Open work per active team member — open tasks, open leads, open deals, open tickets and upcoming appointments — " +
    "and who should get the next assignment under the team's strategy. Use it to pick 'available' reps before assigning.",
  kind: 'read',
  input: z.object({ teamId: z.string() }),
  output: z.object({
    team: z.string(),
    strategy: strategySchema,
    members: z.array(z.object({ userId: z.string(), name: z.string(), openTasks: z.number(), openLeads: z.number(), openOpportunities: z.number(), openTickets: z.number(), upcomingAppointments: z.number(), total: z.number() })),
    nextAssigneeId: z.string().nullable(),
  }),
  example: { teamId: 'tem_0001' },
  handler({ teamId }, ctx) {
    const team = mustGet(teamsOf(ctx), teamId, 'team');
    const read = (name: string) => ctx.store.collection<Loose & { id: string }>(name).all();
    const [tasks, leads, opps, tickets, appts] = ['tasks', 'leads', 'opportunities', 'tickets', 'appointments'].map(read) as Loose[][];
    const at = now(ctx);
    const users = ctx.store.collection<{ id: string; name: string; status: string }>('users');
    const members = memberIds(ctx, teamId)
      .map((id) => users.get(id))
      .filter((u): u is { id: string; name: string; status: string } => u?.status === 'active')
      .map((u) => {
        const row = {
          userId: u.id,
          name: u.name,
          openTasks: tasks!.filter((t) => t.ownerId === u.id && t.status === 'open').length,
          openLeads: leads!.filter((l) => l.ownerId === u.id && ['new', 'contacted', 'qualified'].includes(String(l.status))).length,
          openOpportunities: opps!.filter((o) => o.ownerId === u.id && o.status === 'open').length,
          openTickets: tickets!.filter((t) => t.ownerId === u.id && OPEN_TICKET.includes(String(t.status))).length,
          upcomingAppointments: appts!.filter((a) => a.hostId === u.id && a.status === 'booked' && String(a.startAt) >= at).length,
        };
        return { ...row, total: row.openTasks + row.openLeads + row.openOpportunities + row.openTickets + row.upcomingAppointments };
      });
    if (team.assignmentStrategy === 'manual' && !members.length) throw new ActionError('PRECONDITION_FAILED', `${team.name} has no active members`);
    const next =
      team.assignmentStrategy === 'manual' ? null
      : team.assignmentStrategy === 'least_busy' ? [...members].sort((a, b) => a.total - b.total)[0]
      : [...members].sort((a, b) => a.openLeads - b.openLeads || a.userId.localeCompare(b.userId))[0];
    return ok(
      { team: team.name, strategy: team.assignmentStrategy, members, nextAssigneeId: next?.userId ?? null },
      `${team.name}: ${members.map((m) => `${m.name} ${m.total} open`).join(', ')}${next ? `; next: ${next.name}` : ''}`,
    );
  },
});

export const archiveTeam = archiveAction({
  ...base,
  id: 'teams.archive',
  ref: 'M49.A10',
  title: 'Archive team',
  description: 'Archive a team. Members keep their user accounts and records.',
  example: { teamId: 'tem_0002' },
});
