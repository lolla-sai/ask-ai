import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedUsers } from './seed';

/** M48 Users. */
export default defineModule({
  id: 'users',
  ref: 'M48',
  name: 'Users',
  description: 'Manage platform user accounts and access.',
  synonyms: ['staff', 'teammate', 'employee', 'rep', 'agent', 'role', 'permission', 'access', 'seat'],
  actions: [
    a.inviteUser, a.getUser, a.listUsers, a.updateUserProfile, a.assignUserRole,
    a.revokeUserRole, a.deactivateUser, a.reactivateUser, a.listUserPermissions, a.userAuditActivity,
  ],
  seed: seedUsers,
});
