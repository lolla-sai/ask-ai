import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { bookingPagesOf, DEFAULT_INTAKE } from './entity';

/** bkp_0001 /book-a-demo (published, cal_0001), bkp_0002 /support (draft, no calendar yet),
 * bkp_0003 /onboarding (draft, ready to publish). */
export function seedBookingPages(ctx: ActionContext) {
  const at = daysFromNow(ctx, -60);
  const base = { description: null, intakeFields: DEFAULT_INTAKE, confirmationMessage: "You're booked!", redirectUrl: null, createdAt: at, updatedAt: at };
  bookingPagesOf(ctx).insert({ ...base, id: ctx.ids.next('bkp'), title: 'Book a demo', slug: 'book-a-demo', calendarId: 'cal_0001', status: 'published', publishedAt: at });
  bookingPagesOf(ctx).insert({ ...base, id: ctx.ids.next('bkp'), title: 'Support call', slug: 'support', calendarId: null, status: 'draft', publishedAt: null });
  bookingPagesOf(ctx).insert({ ...base, id: ctx.ids.next('bkp'), title: 'Onboarding session', slug: 'onboarding', calendarId: 'cal_0002', status: 'draft', publishedAt: null });
}
