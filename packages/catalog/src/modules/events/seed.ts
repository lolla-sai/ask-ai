import type { ActionContext } from '@ask-ai/action-kit';
import { atHour, daysFromNow } from '../../shared/kit';
import { eventsOf, registrationsOf } from './entity';

/** evt_0001 Growth workshop (capacity 3: two registered, one waitlisted), evt_0002 Customer meetup (next month). */
export function seedEvents(ctx: ActionContext) {
  const at = daysFromNow(ctx, -14);
  eventsOf(ctx).insert({ id: ctx.ids.next('evt'), title: 'Growth workshop', description: 'Hands-on session', startAt: atHour(ctx, 5, 16), endAt: atHour(ctx, 5, 18), location: 'HQ', capacity: 3, status: 'scheduled', createdAt: at, updatedAt: at });
  eventsOf(ctx).insert({ id: ctx.ids.next('evt'), title: 'Customer meetup', description: null, startAt: atHour(ctx, 30, 18), endAt: atHour(ctx, 30, 20), location: 'Rooftop bar', capacity: 50, status: 'scheduled', createdAt: at, updatedAt: at });
  for (const [contactId, status] of [['con_0001', 'registered'], ['con_0002', 'registered'], ['con_0010', 'waitlisted']] as const) {
    registrationsOf(ctx).insert({ id: ctx.ids.next('reg'), eventId: 'evt_0001', contactId, status, registeredAt: at, checkedInAt: null, cancelledAt: null });
  }
}
