import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const platformSchema = z.enum(['google', 'facebook', 'yelp', 'internal']);

/** An ask for a review. Sending goes through the Email or SMS module. */
export const reviewRequestSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  channel: z.enum(['email', 'sms']),
  platform: platformSchema,
  status: z.enum(['draft', 'sent', 'cancelled', 'completed']),
  messageId: z.string().nullable(),
  sentAt: isoDate.nullable(),
  reviewId: z.string().nullable(),
  ...timestamps,
});
export type ReviewRequest = z.infer<typeof reviewRequestSchema>;

/** A received review; the response (draft, then published) belongs to it: JSON on the row. */
export const reviewSchema = z.object({
  id: z.string(),
  platform: platformSchema,
  contactId: z.string().nullable(),
  reviewerName: z.string(),
  rating: z.number().int().min(1).max(5),
  text: z.string(),
  requestId: z.string().nullable(),
  receivedAt: isoDate,
  response: z.object({ draft: z.string().nullable(), published: z.string().nullable(), publishedAt: isoDate.nullable(), authorId: z.string().nullable() }),
});
export type Review = z.infer<typeof reviewSchema>;

export const reviewRequestsOf = table<ReviewRequest>('review_requests');
export const reviewsOf = table<Review>('reviews');
