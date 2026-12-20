import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { responsesOf, surveysOf } from './entity';

/** srv_0001 Customer satisfaction (published: sq_0001 rating, sq_0002 yes/no, sq_0003 text), srv_0002 Product feedback (draft: sq_0004). */
export function seedSurveys(ctx: ActionContext) {
  const at = daysFromNow(ctx, -20);
  surveysOf(ctx).insert({
    id: ctx.ids.next('srv'), name: 'Customer satisfaction', status: 'published', publishedAt: at, closedAt: null, createdAt: at, updatedAt: at,
    questions: [
      { id: ctx.ids.next('sq'), text: 'How satisfied are you?', type: 'rating', required: true, options: ['1', '2', '3', '4', '5'], branching: [] },
      { id: ctx.ids.next('sq'), text: 'Would you recommend us?', type: 'yes_no', required: true, options: ['yes', 'no'], branching: [] },
      { id: ctx.ids.next('sq'), text: 'Anything we could do better?', type: 'text', required: false, options: [], branching: [] },
    ],
  });
  surveysOf(ctx).insert({
    id: ctx.ids.next('srv'), name: 'Product feedback', status: 'draft', publishedAt: null, closedAt: null, createdAt: at, updatedAt: at,
    questions: [{ id: ctx.ids.next('sq'), text: 'How would you rate the product?', type: 'rating', required: true, options: ['1', '2', '3', '4', '5'], branching: [] }],
  });
  const answers: Array<[string, number, string, string]> = [['con_0001', 5, 'yes', 'Fast support'], ['con_0010', 3, 'no', 'Billing was confusing'], ['con_0003', 4, 'yes', '']];
  for (const [contactId, rating, rec, text] of answers) {
    responsesOf(ctx).insert({ id: ctx.ids.next('srp'), surveyId: 'srv_0001', contactId, answers: { sq_0001: String(rating), sq_0002: rec, ...(text ? { sq_0003: text } : {}) }, submittedAt: daysFromNow(ctx, -10) });
  }
}
