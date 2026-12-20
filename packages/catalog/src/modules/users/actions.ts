import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, transitionAction, updateAction } from '../../shared/actions';
import { check, conflict, dateInput, limitInput, mustGet, now } from '../../shared/kit';
import { activeAdmins, audit, auditEventSchema, auditOf, PERMISSIONS, roleSchema, userSchema, usersOf, type User } from './entity';

const base = { noun: 'user', rows: usersOf, schema: userSchema, label: (u: User) => u.name, idKey: 'userId' };

export const inviteUser = defineAction({
  id: 'users.invite',
  ref: 'M48.A01',
  title: 'Invite user',
  description: 'Invite a new teammate by email with one or more roles. Sends an invitation email (externally visible). Fails if the email is already a user.',
  kind: 'create',
  risk: { external: true },
  input: z.object({
    name: z.string().trim().min(1),
    email: z.email().toLowerCase(),
    roles: z.array(roleSchema).min(1).default(['sales']),
    title: z.string().trim().optional(),
  }),
  output: userSchema,
  example: { name: 'Jordan Lee', email: 'jordan@ourco.com', roles: ['sales'] },
  handler(input, ctx) {
    if (usersOf(ctx).all().some((u) => u.email === input.email)) conflict(`${input.email} is already a user`);
    const at = now(ctx);
    const user = usersOf(ctx).insert({
      id: ctx.ids.next('usr'),
      name: input.name,
      email: input.email,
      title: input.title ?? null,
      phone: null,
      timezone: 'UTC',
      roles: input.roles,
      status: 'invited',
      deactivatedAt: null,
      createdAt: at,
      updatedAt: at,
    });
    audit(ctx, user.id, 'invited', `Invited as ${input.roles.join(', ')}`);
    return ok(user, `Invited ${user.name} <${user.email}> as ${user.roles.join(', ')}`, [{ type: 'user', id: user.id, op: 'create' }]);
  },
});

export const getUser = getAction({
  ...base,
  id: 'users.get',
  ref: 'M48.A02',
  title: 'Get user profile',
  description: "Fetch a platform user (staff member) by id: name, email, roles and status. Not for customers (contacts.get).",
  example: 'usr_0002',
});

export const listUsers = searchAction({
  ...base,
  id: 'users.list',
  ref: 'M48.A03',
  title: 'List users',
  description: 'List staff users, optionally by name/email text, role or status. Use it to find a rep, host or assignee id.',
  text: (u) => [u.name, u.email, u.title],
  filters: { role: roleSchema.optional(), status: z.enum(['invited', 'active', 'deactivated']).optional() },
  match: (u, f) => (!f.role || u.roles.includes(f.role)) && (!f.status || u.status === f.status),
  example: { role: 'sales', status: 'active' },
});

export const updateUserProfile = updateAction({
  ...base,
  id: 'users.updateProfile',
  ref: 'M48.A04',
  title: 'Update user profile',
  description: "Change a user's name, job title, phone or timezone. Not for roles (users.assignRole / users.revokeRole).",
  fields: {
    name: z.string().trim().min(1).optional(),
    title: z.string().trim().optional(),
    phone: z.string().trim().min(5).optional(),
    timezone: z.string().trim().min(1).optional().describe('IANA timezone, e.g. America/New_York'),
  },
  example: { userId: 'usr_0002', title: 'Senior Account Executive' },
  apply(_u, input, ctx) {
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    if (!Object.keys(patch).length) return null;
    audit(ctx, _u.id, 'profile_updated', Object.keys(patch).join(', '));
    return patch;
  },
  summary: (u) => `Updated profile of ${u.name}`,
});

export const assignUserRole = updateAction({
  ...base,
  id: 'users.assignRole',
  ref: 'M48.A05',
  title: 'Assign user role',
  description: 'Add a role to a user (admin, manager, sales, support, marketing). Their permissions become the union of their roles.',
  fields: { role: roleSchema },
  example: { userId: 'usr_0003', role: 'manager' },
  apply(user, { role }, ctx) {
    if (user.roles.includes(role)) return null;
    audit(ctx, user.id, 'role_assigned', role);
    return { roles: [...user.roles, role] };
  },
  summary: (u) => `${u.name} now has roles: ${u.roles.join(', ')}`,
});

export const revokeUserRole = updateAction({
  ...base,
  id: 'users.revokeRole',
  ref: 'M48.A06',
  title: 'Revoke user role',
  description: 'Remove a role from a user. A user keeps at least one role, and the last active admin cannot lose the admin role.',
  risk: { destructive: true },
  fields: { role: roleSchema },
  example: { userId: 'usr_0003', role: 'manager' },
  apply(user, { role }, ctx) {
    if (!user.roles.includes(role)) return null;
    check(user.roles.length > 1, `${user.name} must keep at least one role; assign another role first`);
    check(role !== 'admin' || activeAdmins(ctx).length > 1, 'Cannot remove the last active admin');
    audit(ctx, user.id, 'role_revoked', role);
    return { roles: user.roles.filter((r) => r !== role) };
  },
  summary: (u) => `${u.name} now has roles: ${u.roles.join(', ')}`,
});

export const deactivateUser = transitionAction({
  ...base,
  id: 'users.deactivate',
  ref: 'M48.A07',
  title: 'Deactivate user',
  description: 'Block a user from signing in. Their records keep them as owner until reassigned. You cannot deactivate yourself or the last admin.',
  risk: { destructive: true },
  from: ['active', 'invited'],
  to: 'deactivated',
  example: { userId: 'usr_0006' },
  guard(user, _i, ctx) {
    check(user.id !== ctx.actor.id, 'You cannot deactivate your own account');
    check(!user.roles.includes('admin') || activeAdmins(ctx).length > 1, 'Cannot deactivate the last active admin');
    audit(ctx, user.id, 'deactivated', '');
  },
  extra: (_u, _i, ctx) => ({ deactivatedAt: now(ctx) }),
  summary: (u) => `Deactivated ${u.name}`,
});

export const reactivateUser = transitionAction({
  ...base,
  id: 'users.reactivate',
  ref: 'M48.A08',
  title: 'Reactivate user',
  description: 'Restore sign-in for a deactivated user with their previous roles.',
  from: ['deactivated'],
  to: 'active',
  example: { userId: 'usr_0007' },
  guard: (user, _i, ctx) => audit(ctx, user.id, 'reactivated', ''),
  extra: () => ({ deactivatedAt: null }),
  summary: (u) => `Reactivated ${u.name}`,
});

export const listUserPermissions = defineAction({
  id: 'users.permissions',
  ref: 'M48.A09',
  title: 'List user permissions',
  description: "What a user is allowed to do, derived from their roles ('*' means everything).",
  kind: 'read',
  input: z.object({ userId: z.string() }),
  output: z.object({ userId: z.string(), roles: z.array(roleSchema), permissions: z.array(z.string()), active: z.boolean() }),
  example: { userId: 'usr_0004' },
  handler({ userId }, ctx) {
    const user = mustGet(usersOf(ctx), userId, 'user');
    const permissions = [...new Set(user.roles.flatMap((r) => PERMISSIONS[r]))].sort();
    return ok(
      { userId, roles: user.roles, permissions, active: user.status === 'active' },
      `${user.name} (${user.roles.join(', ')}): ${permissions.join(', ')}`,
    );
  },
});

export const userAuditActivity = defineAction({
  id: 'users.auditActivity',
  ref: 'M48.A10',
  title: 'View user audit activity',
  description: 'Account and access changes for a user (invites, role changes, deactivation), newest first, done to them or by them.',
  kind: 'read',
  input: z.object({ userId: z.string(), since: dateInput.optional(), limit: limitInput }),
  output: z.object({ items: z.array(auditEventSchema), total: z.number().int() }),
  example: { userId: 'usr_0002' },
  handler({ userId, since, limit }, ctx) {
    const user = mustGet(usersOf(ctx), userId, 'user');
    const items = auditOf(ctx)
      .all()
      .filter((e) => (e.userId === userId || e.actorId === userId) && (!since || e.at >= since))
      .sort((a, b) => b.at.localeCompare(a.at));
    return ok({ items: items.slice(0, limit), total: items.length }, `${items.length} audit events for ${user.name}`);
  },
});
