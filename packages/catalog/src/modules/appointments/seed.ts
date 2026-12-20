import type { ActionContext } from '@ask-ai/action-kit';
import { addMinutes, atHour, daysFromNow } from '../../shared/kit';
import { appointmentsOf, type Appointment } from './entity';

/**
 * apt_0001 Aisha (lead) demo with Priya, booked in 2 days — "exclude anyone with a booked appointment" drops her.
 * apt_0002 Sarah Chen, yesterday, still booked (to complete or mark no-show). apt_0003 Ravi with Diego in 3 days.
 */
export function seedAppointments(ctx: ActionContext) {
  const rows: Array<[string, string, string, number, number, Appointment['status'], string[]]> = [
    ['Sales demo with Aisha Khan', 'con_0005', 'usr_0002', 2, 10, 'booked', []],
    ['Sales demo with Sarah Chen', 'con_0001', 'usr_0002', -1, 14, 'booked', []],
    ['Enterprise walkthrough with Ravi Iyer', 'con_0008', 'usr_0003', 3, 14, 'booked', ['con_0002']],
    ['Sales demo with Tom Becker', 'con_0006', 'usr_0003', -3, 11, 'cancelled', []],
  ];
  for (const [title, contactId, hostId, day, hour, status, extra] of rows) {
    const startAt = atHour(ctx, day, hour);
    const at = daysFromNow(ctx, -5);
    appointmentsOf(ctx).insert({
      id: ctx.ids.next('apt'), calendarId: 'cal_0001', title, contactId, hostId, startAt, endAt: addMinutes(startAt, 30), status,
      attendees: [contactId, ...extra].map((c) => ({ contactId: c, status: 'invited' as const })),
      location: 'Video call', cancelReason: status === 'cancelled' ? 'Rescheduling later' : null, outcomeNotes: null, createdAt: at, updatedAt: at,
    });
  }
}
