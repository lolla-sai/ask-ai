import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { enrollmentsOf, type Enrollment } from './entity';

/**
 * enr_0001 Sarah Chen in onboarding: 1/2 done · enr_0002 Sarah Patel: none done, enrolled 20 days ago (stalled)
 * enr_0003 Marcus suspended · enr_0004 Ben Carter: all done, ready for a certificate.
 */
export function seedEnrollments(ctx: ActionContext) {
  const rows: Array<[string, Enrollment['status'], number, string[]]> = [
    ['con_0001', 'active', -10, ['les_0001']],
    ['con_0002', 'active', -20, []],
    ['con_0003', 'suspended', -30, ['les_0001']],
    ['con_0010', 'active', -40, ['les_0001', 'les_0002']],
  ];
  for (const [contactId, status, day, done] of rows) {
    const at = daysFromNow(ctx, day);
    enrollmentsOf(ctx).insert({
      id: ctx.ids.next('enr'), contactId, courseId: 'crs_0001', status, source: 'manual', enrolledAt: at, expiresAt: null,
      completions: done.map((lessonId) => ({ lessonId, completedAt: daysFromNow(ctx, day + 2), score: null })), certificate: null,
      statusReason: status === 'suspended' ? 'Payment overdue' : null, createdAt: at, updatedAt: at,
    });
  }
}
