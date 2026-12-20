import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { formsOf, submissionsOf, type FormField } from './entity';

/** frm_0001 Contact us (published, fields ffd_0001–0004), frm_0002 Webinar registration (draft). */
export function seedForms(ctx: ActionContext) {
  const at = daysFromNow(ctx, -60);
  const field = (label: string, type: FormField['type'], required: boolean): FormField => ({ id: ctx.ids.next('ffd'), key: label.toLowerCase().replace(/\s+/g, '_'), label, type, required, options: [], validation: {} });
  formsOf(ctx).insert({ id: ctx.ids.next('frm'), name: 'Contact us', status: 'published', publishedAt: at, createdAt: at, updatedAt: at,
    fields: [field('First name', 'text', true), field('Email', 'email', true), field('Phone', 'phone', false), field('Message', 'textarea', false)] });
  formsOf(ctx).insert({ id: ctx.ids.next('frm'), name: 'Webinar registration', status: 'draft', publishedAt: null, createdAt: at, updatedAt: at,
    fields: [field('Full name', 'text', true), field('Email', 'email', true)] });
  for (const [contactId, name, email, daysAgo] of [['con_0007', 'Lena', 'lena.fischer@example.com', 5], ['con_0009', 'Maria', 'maria.garcia@example.com', 1]] as const) {
    submissionsOf(ctx).insert({ id: ctx.ids.next('fsb'), formId: 'frm_0001', contactId, data: { first_name: name, email, message: 'Tell me more about your plans' }, submittedAt: daysFromNow(ctx, -daysAgo) });
  }
}
