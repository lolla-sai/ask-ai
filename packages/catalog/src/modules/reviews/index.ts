import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedReviews } from './seed';

/** M45 Reviews. */
export default defineModule({
  id: 'reviews',
  ref: 'M45',
  name: 'Reviews',
  description: 'Collect and respond to customer reviews.',
  synonyms: ['review', 'rating', 'stars', 'testimonial', 'feedback', 'reputation', 'google review', 'review request', 'respond to review'],
  actions: [
    a.createReviewRequest, a.sendReviewRequest, a.cancelReviewRequest, a.listReviewRequests, a.recordReview,
    a.searchReviews, a.getReview, a.draftReviewResponse, a.publishReviewResponse, a.ratingSummary,
  ],
  seed: seedReviews,
});
