import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedMemberships } from './seed';

/** M44 Memberships. */
export default defineModule({
  id: 'memberships',
  ref: 'M44',
  name: 'Memberships',
  description: 'Manage access packages spanning courses and communities.',
  synonyms: ['membership', 'member', 'access plan', 'tier', 'entitlement', 'members area', 'paywall', 'access'],
  actions: [
    a.createMembershipPlan, a.getMembershipPlan, a.listMembershipPlans, a.updatePlanDescription, a.addPlanEntitlement,
    a.removePlanEntitlement, a.grantMembership, a.setMembershipExpiry, a.revokeMembership, a.checkMemberAccess,
  ],
  seed: seedMemberships,
});
