import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction } from '../../shared/actions';
import { check, conflict, dateInput, inRange, mustGet, now } from '../../shared/kit';
import { activeContact, perform } from '../../shared/refs';
import { platformSchema, reviewRequestSchema, reviewRequestsOf, reviewSchema, reviewsOf, type Review } from './entity';

const LINKS: Record<string, string> = { google: 'https://g.page/r/ourco/review', facebook: 'https://facebook.com/ourco/reviews', yelp: 'https://yelp.com/writeareview/biz/ourco', internal: 'https://ourco.com/review' };
const stars = (r: Pick<Review, 'rating'>) => `${r.rating}★`;

export const createReviewRequest = defineAction({
  id: 'reviews.createRequest',
  ref: 'M45.A01',
  title: 'Create review request',
  description: 'Prepare a request asking a contact to review you on a platform, by email or SMS. Send it with reviews.sendRequest.',
  kind: 'create',
  input: z.object({ contactId: z.string(), channel: z.enum(['email', 'sms']).default('email'), platform: platformSchema.default('google') }),
  output: reviewRequestSchema,
  example: { contactId: 'con_0009', platform: 'google' },
  async handler(input, ctx) {
    const contact = await activeContact(ctx, input.contactId);
    const open = reviewRequestsOf(ctx).all().find((r) => r.contactId === contact.id && (r.status === 'draft' || r.status === 'sent') && r.platform === input.platform);
    if (open) conflict(`${contact.name} already has an open ${input.platform} review request (${open.id})`);
    const at = now(ctx);
    const r = reviewRequestsOf(ctx).insert({ id: ctx.ids.next('rrq'), contactId: contact.id, channel: input.channel, platform: input.platform, status: 'draft', messageId: null, sentAt: null, reviewId: null, createdAt: at, updatedAt: at });
    return ok(r, `Review request for ${contact.name} (${r.platform} via ${r.channel}) ready to send`, [{ type: 'review_request', id: r.id, op: 'create' }]);
  },
});

export const sendReviewRequest = defineAction({
  id: 'reviews.sendRequest',
  ref: 'M45.A02',
  title: 'Send review request',
  description: 'Send a drafted review request by its channel (email uses the Review request template). Respects contact opt-outs.',
  kind: 'external',
  risk: { external: true },
  input: z.object({ requestId: z.string() }),
  output: reviewRequestSchema,
  example: { requestId: 'rrq_0001' },
  async handler({ requestId }, ctx) {
    const r = mustGet(reviewRequestsOf(ctx), requestId, 'review request');
    if (r.status === 'sent') return ok(r, `${r.id} was already sent`);
    check(r.status === 'draft', `${r.id} is ${r.status}`);
    const link = LINKS[r.platform];
    const msg =
      r.channel === 'email'
        ? await perform(ctx, 'email.send', { contactId: r.contactId, templateId: 'tpl_0004', data: { 'review.link': link }, category: 'review_request', relatedId: r.id })
        : await perform(ctx, 'sms.send', { contactId: r.contactId, body: `Thanks for choosing us! Would you leave a quick review? ${link}` });
    const next = reviewRequestsOf(ctx).update(r.id, { status: 'sent', messageId: String(msg.id), sentAt: now(ctx), updatedAt: now(ctx) });
    return ok(next, `Sent ${r.platform} review request to ${r.contactId} by ${r.channel}`, [{ type: 'review_request', id: r.id, op: 'update' }, { type: r.channel === 'email' ? 'email' : 'sms', id: String(msg.id), op: 'create' }]);
  },
});

export const cancelReviewRequest = defineAction({
  id: 'reviews.cancelRequest',
  ref: 'M45.A03',
  title: 'Cancel unsent review request',
  description: 'Cancel a review request that has not been sent yet.',
  kind: 'transition',
  input: z.object({ requestId: z.string() }),
  output: reviewRequestSchema,
  example: { requestId: 'rrq_0001' },
  handler({ requestId }, ctx) {
    const r = mustGet(reviewRequestsOf(ctx), requestId, 'review request');
    if (r.status === 'cancelled') return ok(r, `${r.id} was already cancelled`);
    check(r.status === 'draft', `${r.id} was already ${r.status}; it cannot be unsent`);
    const next = reviewRequestsOf(ctx).update(r.id, { status: 'cancelled', updatedAt: now(ctx) });
    return ok(next, `Cancelled review request ${r.id}`, [{ type: 'review_request', id: r.id, op: 'update' }]);
  },
});

export const listReviewRequests = searchAction({
  noun: 'review request', rows: reviewRequestsOf, schema: reviewRequestSchema, label: (r) => r.id,
  id: 'reviews.listRequests',
  ref: 'M45.A04',
  title: 'List review requests',
  description: 'List review requests by contact, status, platform or send date (e.g. sent but not yet reviewed).',
  text: (r) => [r.id],
  filters: { contactId: z.string().optional(), status: reviewRequestSchema.shape.status.optional(), platform: platformSchema.optional(), sentAfter: dateInput.optional(), sentBefore: dateInput.optional() },
  match: (r, f) => (!f.contactId || r.contactId === f.contactId) && (!f.status || r.status === f.status) && (!f.platform || r.platform === f.platform) && ((!f.sentAfter && !f.sentBefore) || inRange(r.sentAt, f.sentAfter, f.sentBefore)),
  example: { status: 'sent' },
});

export const recordReview = defineAction({
  id: 'reviews.record',
  ref: 'M45.A05',
  title: 'Record simulated customer review',
  description: 'Record a review received on a platform (simulated import). Linked to the contact and completes their open request on that platform.',
  kind: 'create',
  input: z.object({ platform: platformSchema, rating: z.number().int().min(1).max(5), text: z.string().trim().default(''), contactId: z.string().optional(), reviewerName: z.string().trim().optional() }),
  output: reviewSchema,
  example: { platform: 'google', rating: 5, text: 'Fantastic support team!', contactId: 'con_0003' },
  async handler(input, ctx) {
    const contact = input.contactId ? await activeContact(ctx, input.contactId) : null;
    check(contact || input.reviewerName, 'Give a contactId or a reviewerName');
    const request = contact ? reviewRequestsOf(ctx).all().find((r) => r.contactId === contact.id && r.platform === input.platform && r.status === 'sent') : undefined;
    const rv = reviewsOf(ctx).insert({
      id: ctx.ids.next('rev'), platform: input.platform, contactId: contact?.id ?? null, reviewerName: input.reviewerName ?? contact!.name, rating: input.rating, text: input.text,
      requestId: request?.id ?? null, receivedAt: now(ctx), response: { draft: null, published: null, publishedAt: null, authorId: null },
    });
    if (request) reviewRequestsOf(ctx).update(request.id, { status: 'completed', reviewId: rv.id, updatedAt: now(ctx) });
    return ok(rv, `${stars(rv)} ${rv.platform} review from ${rv.reviewerName}${request ? ` (completes ${request.id})` : ''}`, [{ type: 'review', id: rv.id, op: 'create' }]);
  },
});

export const searchReviews = searchAction({
  noun: 'review', rows: reviewsOf, schema: reviewSchema, label: (r) => `${stars(r)} ${r.reviewerName}`,
  id: 'reviews.search',
  ref: 'M45.A06',
  title: 'Search reviews',
  description: 'Find reviews by text, platform, rating range, contact, date, or those still without a published response.',
  text: (r) => [r.text, r.reviewerName],
  filters: {
    platform: platformSchema.optional(),
    minRating: z.number().int().min(1).max(5).optional(),
    maxRating: z.number().int().min(1).max(5).optional(),
    contactId: z.string().optional(),
    unanswered: z.boolean().optional(),
    receivedAfter: dateInput.optional(),
  },
  match: (r, f) =>
    (!f.platform || r.platform === f.platform) && (!f.minRating || r.rating >= f.minRating) && (!f.maxRating || r.rating <= f.maxRating) &&
    (!f.contactId || r.contactId === f.contactId) && (!f.unanswered || !r.response.published) && inRange(r.receivedAt, f.receivedAfter, undefined),
  sort: (a, b) => b.receivedAt.localeCompare(a.receivedAt),
  example: { maxRating: 3, unanswered: true },
});

export const getReview = getAction({ noun: 'review', rows: reviewsOf, schema: reviewSchema, label: (r) => `${stars(r)} from ${r.reviewerName} on ${r.platform}`, idKey: 'reviewId', id: 'reviews.get', ref: 'M45.A07', title: 'Get review details', description: 'Fetch a review: rating, text, reviewer, platform and our response.', example: 'rev_0002' });

export const draftReviewResponse = defineAction({
  id: 'reviews.draftResponse',
  ref: 'M45.A08',
  title: 'Draft review response',
  description: 'Save a draft public reply to a review for approval. Write the text yourself; nothing is posted until reviews.publishResponse.',
  kind: 'draft',
  input: z.object({ reviewId: z.string(), text: z.string().trim().min(1).max(1500) }),
  output: reviewSchema,
  example: { reviewId: 'rev_0002', text: "Sorry to hear about the wait, Tom. We've added staff to our support team — please reach out so we can make it right." },
  handler({ reviewId, text }, ctx) {
    const r = mustGet(reviewsOf(ctx), reviewId, 'review');
    const next = reviewsOf(ctx).update(r.id, { response: { ...r.response, draft: text, authorId: ctx.actor.id } });
    return ok(next, `Drafted a reply to ${r.reviewerName}'s ${stars(r)} review`, [{ type: 'review', id: r.id, op: 'update' }]);
  },
});

export const publishReviewResponse = defineAction({
  id: 'reviews.publishResponse',
  ref: 'M45.A09',
  title: 'Publish review response',
  description: 'Post the drafted reply publicly on the review platform (simulated). Replaces an earlier published reply.',
  kind: 'external',
  risk: { external: true },
  input: z.object({ reviewId: z.string() }),
  output: reviewSchema,
  example: { reviewId: 'rev_0003' },
  handler({ reviewId }, ctx) {
    const r = mustGet(reviewsOf(ctx), reviewId, 'review');
    check(r.response.draft, `There is no draft reply for ${r.id}; use reviews.draftResponse first`);
    const next = reviewsOf(ctx).update(r.id, { response: { draft: null, published: r.response.draft, publishedAt: now(ctx), authorId: ctx.actor.id } });
    return ok(next, `Published reply to ${r.reviewerName} on ${r.platform}`, [{ type: 'review', id: r.id, op: 'update' }]);
  },
});

export const ratingSummary = defineAction({
  id: 'reviews.ratingSummary',
  ref: 'M45.A10',
  title: 'Get review rating summary',
  description: 'Average rating, count, star distribution and response rate, overall or per platform, optionally since a date.',
  kind: 'read',
  input: z.object({ platform: platformSchema.optional(), since: dateInput.optional() }),
  output: z.object({ count: z.number().int(), average: z.number(), distribution: z.record(z.string(), z.number().int()), responseRate: z.number(), byPlatform: z.record(z.string(), z.object({ count: z.number().int(), average: z.number() })) }),
  example: {},
  handler({ platform, since }, ctx) {
    const rows = reviewsOf(ctx).all().filter((r) => (!platform || r.platform === platform) && inRange(r.receivedAt, since, undefined));
    const avg = (xs: Review[]) => (xs.length ? Math.round((xs.reduce((t, r) => t + r.rating, 0) / xs.length) * 100) / 100 : 0);
    const distribution = Object.fromEntries([5, 4, 3, 2, 1].map((s) => [String(s), rows.filter((r) => r.rating === s).length]));
    const byPlatform = Object.fromEntries([...new Set(rows.map((r) => r.platform))].map((p) => { const xs = rows.filter((r) => r.platform === p); return [p, { count: xs.length, average: avg(xs) }]; }));
    const responseRate = rows.length ? Math.round((rows.filter((r) => r.response.published).length / rows.length) * 100) : 0;
    return ok({ count: rows.length, average: avg(rows), distribution, responseRate, byPlatform }, `${rows.length} reviews, average ${avg(rows)}★, ${responseRate}% answered`);
  },
});
