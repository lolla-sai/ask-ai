import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedReports } from './seed';

/** M50 Reports. */
export default defineModule({
  id: 'reports',
  ref: 'M50',
  name: 'Reports',
  description: 'Query business metrics and manage saved reports.',
  synonyms: ['report', 'metrics', 'analytics', 'dashboard', 'kpi', 'revenue', 'how many', 'trend', 'compare periods', 'breakdown', 'export'],
  actions: [
    a.createSavedReport, a.getReportDefinition, a.listSavedReports, a.updateReportFilters, a.setReportDateRange,
    a.setReportGrouping, a.runReport, a.compareReportPeriods, a.exportReportResults, a.scheduleReportDelivery,
  ],
  seed: seedReports,
});
