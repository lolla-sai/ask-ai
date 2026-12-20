import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { coursesOf, type Course } from './entity';

/**
 * crs_0001 Customer onboarding (published; sections csec_0001 Basics, csec_0002 Automation; Emma teaches)
 * crs_0002 Advanced reporting (draft, ready to publish: csec_0003) · crs_0003 Power user (draft, csec_0004).
 */
export function seedCourses(ctx: ActionContext) {
  const at = daysFromNow(ctx, -100);
  const rows: Array<[string, string | null, string[], Course['status']]> = [
    ['Customer onboarding', 'usr_0004', ['Basics', 'Automation'], 'published'],
    ['Advanced reporting', null, ['Dashboards'], 'draft'],
    ['Power user', 'usr_0004', ['Shortcuts'], 'draft'],
  ];
  for (const [title, instructorId, sections, status] of rows) {
    coursesOf(ctx).insert({
      id: ctx.ids.next('crs'), title, description: null, instructorId, sections: sections.map((t) => ({ id: ctx.ids.next('csec'), title: t })), prerequisiteIds: [],
      status, publishedAt: status === 'published' ? at : null, archivedAt: null, createdAt: at, updatedAt: at,
    });
  }
}
