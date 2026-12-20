import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { reviewRequestsOf, reviewsOf } from './entity';

/**
 * rrq_0001 Ben (draft) · rrq_0002 Sarah Chen (sent, awaiting review) · rrq_0003 Marcus (completed → rev_0001).
 * rev_0001 Marcus 5★ google (answered) · rev_0002 Tom 2★ google (unanswered) · rev_0003 Walk-in 4★ yelp (draft reply).
 */
export function seedReviews(ctx: ActionContext) {
  const at = daysFromNow(ctx, -6);
  const req = (contactId: string, status: 'draft' | 'sent' | 'completed', reviewId: string | null) =>
    reviewRequestsOf(ctx).insert({ id: ctx.ids.next('rrq'), contactId, channel: 'email', platform: 'google', status, messageId: null, sentAt: status === 'draft' ? null : at, reviewId, createdAt: at, updatedAt: at });
  req('con_0010', 'draft', null);
  req('con_0001', 'sent', null);
  req('con_0003', 'completed', 'rev_0001');
  const none = { draft: null, published: null, publishedAt: null, authorId: null };
  reviewsOf(ctx).insert({ id: ctx.ids.next('rev'), platform: 'google', contactId: 'con_0003', reviewerName: 'Marcus Webb', rating: 5, text: 'Great onboarding.', requestId: 'rrq_0003', receivedAt: daysFromNow(ctx, -4), response: { draft: null, published: 'Thanks Marcus!', publishedAt: daysFromNow(ctx, -3), authorId: 'usr_0004' } });
  reviewsOf(ctx).insert({ id: ctx.ids.next('rev'), platform: 'google', contactId: 'con_0006', reviewerName: 'Tom Becker', rating: 2, text: 'Support took two days to reply.', requestId: null, receivedAt: daysFromNow(ctx, -2), response: none });
  reviewsOf(ctx).insert({ id: ctx.ids.next('rev'), platform: 'yelp', contactId: null, reviewerName: 'J. Doe', rating: 4, text: 'Solid product.', requestId: null, receivedAt: daysFromNow(ctx, -1), response: { ...none, draft: 'Thank you for the kind words!', authorId: 'usr_0004' } });
}
