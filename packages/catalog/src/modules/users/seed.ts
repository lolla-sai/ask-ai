import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { auditOf, usersOf, type Role, type User } from './entity';

/** usr_0001 is the signed-in admin (the API's actor). usr_0002/0003/0006 are sales reps. */
export function seedUsers(ctx: ActionContext) {
  const people: Array<[name: string, email: string, title: string, roles: Role[], status?: User['status']]> = [
    ['Alex Morgan', 'alex@ourco.com', 'Founder', ['admin']],
    ['Priya Shah', 'priya@ourco.com', 'Account Executive', ['sales']],
    ['Diego Ramos', 'diego@ourco.com', 'Account Executive', ['sales']],
    ['Emma Brooks', 'emma@ourco.com', 'Support Lead', ['support']],
    ['Noah Kim', 'noah@ourco.com', 'Marketing Manager', ['marketing']],
    ['Olivia Grant', 'olivia@ourco.com', 'Sales Development Rep', ['sales']],
    ['Sam Taylor', 'sam@ourco.com', 'Contractor', ['support'], 'deactivated'],
  ];
  const at = daysFromNow(ctx, -365);
  for (const [name, email, title, roles, status] of people) {
    const id = ctx.ids.next('usr');
    usersOf(ctx).insert({
      id, name, email, title, roles,
      phone: null,
      timezone: 'America/New_York',
      status: status ?? 'active',
      deactivatedAt: status === 'deactivated' ? daysFromNow(ctx, -30) : null,
      createdAt: at,
      updatedAt: at,
    });
    auditOf(ctx).insert({ id: ctx.ids.next('aud'), userId: id, actorId: 'usr_0001', action: 'invited', detail: roles.join(', '), at });
  }
}
