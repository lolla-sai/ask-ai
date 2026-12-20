import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { segmentation } from '../../shared/messaging';
import { recordMessage } from '../conversations/entity';
import { FROM_NUMBER, smsOf, type Sms } from './entity';

/**
 * Lead outreach so "who has gone quiet" has a real answer (see leads seed):
 * James (con_0004) and Lena (con_0007) never replied; Aisha, Tom and Ravi did.
 */
export function seedSms(ctx: ActionContext) {
  const rows: Array<[contactId: string, phone: string, direction: Sms['direction'], daysAgo: number, body: string, status?: Sms['status']]> = [
    ['con_0004', '+1 646 555 0110', 'outbound', 4, 'Hi James, thanks for your interest in the Starter plan! Got 10 minutes this week?'],
    ['con_0005', '+1 312 555 0123', 'outbound', 7, 'Hi Aisha, want to see a quick demo of the Growth plan?'],
    ['con_0005', '+1 312 555 0123', 'inbound', 6, "Yes please, let's book a demo."],
    ['con_0006', '+1 503 555 0134', 'outbound', 5, 'Hi Tom, happy to help with your website redesign. Any questions?'],
    ['con_0006', '+1 503 555 0134', 'inbound', 2, 'Can you send me pricing?'],
    ['con_0007', '+1 617 555 0145', 'outbound', 1, 'Reminder: your free course trial starts Monday!', 'scheduled'],
  ];
  for (const [contactId, phone, direction, daysAgo, body, status] of rows) {
    const at = daysFromNow(ctx, -daysAgo);
    const scheduled = status === 'scheduled';
    const conversationId = scheduled ? null : recordMessage(ctx, { contactId, channel: 'sms', direction, at, preview: body });
    smsOf(ctx).insert({
      id: ctx.ids.next('sms'), contactId, conversationId, direction, body,
      to: direction === 'outbound' ? phone : FROM_NUMBER,
      status: status ?? (direction === 'outbound' ? 'delivered' : 'received'),
      segments: segmentation(body).segments, templateId: null,
      scheduledAt: scheduled ? daysFromNow(ctx, 2) : null,
      sentAt: scheduled ? null : at, deliveredAt: scheduled ? null : at, failureReason: null,
      createdAt: at, updatedAt: at,
    });
  }
}
