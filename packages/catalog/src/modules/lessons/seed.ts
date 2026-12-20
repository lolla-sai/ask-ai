import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { lessonsOf, type Lesson } from './entity';

/**
 * crs_0001: les_0001 Welcome (video med_0005), les_0002 Contacts & tags, les_0003 Workflows (draft) ·
 * crs_0002: les_0004 Dashboards 101 (published) · crs_0003: les_0005 Shortcuts (published).
 */
export function seedLessons(ctx: ActionContext) {
  const at = daysFromNow(ctx, -90);
  const rows: Array<[string, string, number, string, string[], Lesson['status'], number | null]> = [
    ['crs_0001', 'csec_0001', 1, 'Welcome to OurCo', ['med_0005'], 'published', null],
    ['crs_0001', 'csec_0001', 2, 'Contacts and tags', [], 'published', null],
    ['crs_0001', 'csec_0002', 1, 'Your first workflow', [], 'draft', 3],
    ['crs_0002', 'csec_0003', 1, 'Dashboards 101', [], 'published', null],
    ['crs_0003', 'csec_0004', 1, 'Keyboard shortcuts', [], 'published', null],
  ];
  for (const [courseId, sectionId, position, title, mediaIds, status, drip] of rows) {
    lessonsOf(ctx).insert({
      id: ctx.ids.next('les'), courseId, sectionId, position, title, content: `${title} — lesson text.`, mediaIds, durationMinutes: 10,
      release: drip ? { type: 'days_after_enrollment', days: drip, date: null } : { type: 'immediate', days: null, date: null },
      completion: { type: 'mark_complete', minPercent: null }, status, createdAt: at, updatedAt: at,
    });
  }
}
