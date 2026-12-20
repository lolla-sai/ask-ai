import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { recordMessage } from '../conversations/entity';
import { emailsOf, FROM_ADDRESS, type Email } from './entity';

/**
 * Lead outreach (James, Lena never replied; Ravi did) and invoice history:
 * Sarah Chen (con_0001) was reminded about inv_0001 two days ago — "exclude customers reminded
 * this week" should drop her; Ben Carter's reminder was 10 days ago. Sarah Patel asked a question.
 */
export function seedEmails(ctx: ActionContext) {
  type Seed = [contactId: string, address: string, direction: Email['direction'], daysAgo: number, subject: string, body: string, category?: string, relatedId?: string, templateId?: string];
  const rows: Seed[] = [
    ['con_0004', 'james.miller@example.com', 'outbound', 7, 'Thanks for your interest', 'Hi James, thanks for signing up via Facebook. Here is an overview of the Starter plan.', 'follow_up'],
    ['con_0007', 'lena.fischer@example.com', 'outbound', 4, 'Your course questions', 'Hi Lena, happy to walk you through our online courses.', 'follow_up'],
    ['con_0008', 'ravi.iyer@example.com', 'inbound', 2, 'Enterprise pricing', 'Could you share enterprise pricing for 50 seats?'],
    ['con_0008', 'ravi.iyer@example.com', 'outbound', 1, 'Re: Enterprise pricing', 'Hi Ravi, attached is our enterprise pricing.', 'follow_up'],
    ['con_0001', 'sarah@acme.io', 'outbound', 2, 'Reminder: invoice INV-0001 is overdue', 'Hi Sarah, a friendly reminder that invoice INV-0001 is overdue.', 'invoice_reminder', 'inv_0001', 'tpl_0001'],
    ['con_0010', 'ben@carterco.com', 'outbound', 10, 'Reminder: invoice INV-0004 is overdue', 'Hi Ben, a friendly reminder that invoice INV-0004 is overdue.', 'invoice_reminder', 'inv_0004', 'tpl_0001'],
    ['con_0002', 'sarah.p@globex.com', 'inbound', 1, 'Question about my invoice', 'Hi, can you confirm the due date on my latest invoice?'],
  ];
  for (const [contactId, address, direction, daysAgo, subject, body, category, relatedId, templateId] of rows) {
    const at = daysFromNow(ctx, -daysAgo);
    const conversationId = recordMessage(ctx, { contactId, channel: 'email', direction, at, preview: subject });
    emailsOf(ctx).insert({
      id: ctx.ids.next('eml'), contactId, conversationId, direction, subject, body,
      to: direction === 'outbound' ? address : FROM_ADDRESS,
      status: direction === 'outbound' ? 'delivered' : 'received',
      templateId: templateId ?? null, category: category ?? null, relatedId: relatedId ?? null,
      scheduledAt: null, sentAt: at, deliveredAt: at, openedAt: null, failureReason: null, createdAt: at, updatedAt: at,
    });
  }

  // eml_0008: a welcome email for Maria (new lead) scheduled for tomorrow.
  const at = daysFromNow(ctx, 0);
  emailsOf(ctx).insert({
    id: ctx.ids.next('eml'), contactId: 'con_0009', conversationId: null, direction: 'outbound', to: 'maria.garcia@example.com',
    subject: 'Welcome aboard, Maria!', body: 'Hi Maria,\n\nWelcome! Reply to this email any time.', status: 'scheduled',
    templateId: 'tpl_0003', category: 'welcome', relatedId: null, scheduledAt: daysFromNow(ctx, 1),
    sentAt: null, deliveredAt: null, openedAt: null, failureReason: null, createdAt: at, updatedAt: at,
  });
}
