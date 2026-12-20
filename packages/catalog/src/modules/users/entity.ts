import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';
import { isoDate, table, timestamps } from '../../shared/kit';

export const roles = ['admin', 'manager', 'sales', 'support', 'marketing'] as const;
export const roleSchema = z.enum(roles);
export type Role = z.infer<typeof roleSchema>;

/** A platform user (staff member). Owners, hosts, assignees and authors all point here. */
export const userSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  title: z.string().nullable(),
  phone: z.string().nullable(),
  timezone: z.string(),
  /** A user can hold several roles; permissions are the union. Small and always read with the user: JSON on the row. */
  roles: z.array(roleSchema),
  status: z.enum(['invited', 'active', 'deactivated']),
  deactivatedAt: isoDate.nullable(),
  ...timestamps,
});
export type User = z.infer<typeof userSchema>;

/** Append-only log of account changes. Grows without bound, so its own collection. */
export const auditEventSchema = z.object({
  id: z.string(),
  userId: z.string(),
  actorId: z.string(),
  action: z.string(),
  detail: z.string(),
  at: isoDate,
});
export type AuditEvent = z.infer<typeof auditEventSchema>;

export const PERMISSIONS: Record<Role, string[]> = {
  admin: ['*'],
  manager: ['contacts:*', 'leads:*', 'opportunities:*', 'tasks:*', 'reports:*', 'teams:manage', 'users:read'],
  sales: ['contacts:*', 'leads:*', 'opportunities:*', 'tasks:*', 'appointments:*', 'quotes:*', 'messages:send'],
  support: ['contacts:read', 'tickets:*', 'conversations:*', 'messages:send', 'tasks:*'],
  marketing: ['contacts:read', 'campaigns:*', 'workflows:*', 'templates:*', 'smartLists:*', 'websites:*', 'funnels:*', 'blogs:*'],
};

export const usersOf = table<User>('users');
export const auditOf = table<AuditEvent>('user_audit_events');

export function audit(ctx: ActionContext, userId: string, action: string, detail: string) {
  auditOf(ctx).insert({ id: ctx.ids.next('aud'), userId, actorId: ctx.actor.id, action, detail, at: ctx.clock.now().toISOString() });
}

export const activeAdmins = (ctx: ActionContext) =>
  usersOf(ctx).all().filter((u) => u.status === 'active' && u.roles.includes('admin'));
