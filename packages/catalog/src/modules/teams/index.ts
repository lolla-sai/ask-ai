import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedTeams } from './seed';

/** M49 Teams. */
export default defineModule({
  id: 'teams',
  ref: 'M49',
  name: 'Teams',
  description: 'Organize users and shared work allocation.',
  synonyms: ['team', 'group', 'squad', 'workload', 'capacity', 'round robin', 'available reps', 'assignment'],
  actions: [
    a.createTeam, a.getTeam, a.listTeams, a.renameTeam, a.addTeamMember,
    a.removeTeamMember, a.assignTeamManager, a.setAssignmentStrategy, a.getTeamWorkload, a.archiveTeam,
  ],
  seed: seedTeams,
});
