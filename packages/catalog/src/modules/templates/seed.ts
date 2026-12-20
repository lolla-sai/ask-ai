import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { placeholders, templatesOf } from './entity';

/** tpl_0001 Invoice reminder (email, 2 versions), tpl_0002 Lead follow-up (SMS), tpl_0003 Welcome (email), tpl_0004 Review request (email). */
export function seedTemplates(ctx: ActionContext) {
  const rows: Array<[string, 'email' | 'sms', string | null, string, Record<string, string>?]> = [
    ['Invoice reminder', 'email', 'Reminder: invoice {{invoice.number}} is overdue',
      'Hi {{contact.firstName}},\n\nThis is a friendly reminder that invoice {{invoice.number}} for {{invoice.balanceDue}} {{invoice.currency}} was due on {{invoice.dueDate}}. You can pay online using the link in the invoice.\n\nThanks,\n{{sender.name}}'],
    ['Lead follow-up', 'sms', null, 'Hi {{contact.firstName}}, just checking in about {{interest}}. Any questions? – {{sender.name}}', { interest: 'our plans' }],
    ['Welcome', 'email', 'Welcome aboard, {{contact.firstName}}!', 'Hi {{contact.firstName}},\n\nWelcome! Reply to this email any time.\n\n{{sender.name}}'],
    ['Review request', 'email', 'How did we do, {{contact.firstName}}?', 'Hi {{contact.firstName}}, would you leave us a quick review? {{review.link}}'],
  ];
  const at = daysFromNow(ctx, -90);
  for (const [name, channel, subject, body, defaults = {}] of rows) {
    const versions = [{ version: 1, subject, body: body.replace('friendly ', ''), savedAt: at, savedBy: 'usr_0005' }];
    if (name === 'Invoice reminder') versions.push({ version: 2, subject, body, savedAt: daysFromNow(ctx, -30), savedBy: 'usr_0001' });
    templatesOf(ctx).insert({
      id: ctx.ids.next('tpl'), name, channel, subject, body,
      variables: placeholders(subject, body).map((v) => ({ name: v, required: !(v in defaults) && !v.startsWith('sender.'), defaultValue: defaults[v] ?? null, description: null })),
      version: versions.length, versions, createdAt: at, updatedAt: at, archivedAt: null,
    });
  }
}
