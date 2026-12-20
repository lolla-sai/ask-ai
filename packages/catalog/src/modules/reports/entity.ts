import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';
import { ruleSchema } from '../../shared/rules';

/**
 * Report sources: each maps to another module's collection (read-only join), the date
 * field used for the date range, and the fields that can be summed or grouped.
 */
export const SOURCES = {
  contacts: { collection: 'contacts', date: 'createdAt', numeric: [], groups: ['ownerId', 'source'] },
  leads: { collection: 'leads', date: 'createdAt', numeric: ['estimatedValue', 'score'], groups: ['status', 'source', 'ownerId', 'campaignId'] },
  opportunities: { collection: 'opportunities', date: 'createdAt', numeric: ['value'], groups: ['status', 'stageId', 'pipelineId', 'ownerId'] },
  invoices: { collection: 'invoices', date: 'issuedAt', numeric: ['total', 'subtotal', 'taxTotal'], groups: ['status', 'currency', 'contactId'] },
  payments: { collection: 'payments', date: 'paidAt', numeric: ['amount'], groups: ['status', 'method', 'currency'] },
  orders: { collection: 'orders', date: 'createdAt', numeric: ['total', 'discountTotal', 'taxTotal'], groups: ['status', 'couponCode', 'contactId'] },
  subscriptions: { collection: 'subscriptions', date: 'createdAt', numeric: ['quantity'], groups: ['status', 'priceId', 'productId'] },
  tickets: { collection: 'tickets', date: 'createdAt', numeric: [], groups: ['status', 'priority', 'ownerId', 'channel'] },
  appointments: { collection: 'appointments', date: 'startAt', numeric: [], groups: ['status', 'hostId', 'calendarId'] },
  tasks: { collection: 'tasks', date: 'createdAt', numeric: [], groups: ['status', 'ownerId', 'priority'] },
  emails: { collection: 'emails', date: 'createdAt', numeric: [], groups: ['status', 'direction', 'category'] },
  reviews: { collection: 'reviews', date: 'receivedAt', numeric: ['rating'], groups: ['platform', 'rating'] },
  enrollments: { collection: 'enrollments', date: 'enrolledAt', numeric: [], groups: ['status', 'courseId'] },
} as const;
export type Source = keyof typeof SOURCES;
export const sourceSchema = z.enum(Object.keys(SOURCES) as [Source, ...Source[]]);

export const metricSchema = z.object({ op: z.enum(['count', 'sum', 'avg', 'min', 'max']), field: z.string().nullable().describe('Numeric field for sum/avg/min/max') });
export const dateRangeSchema = z.object({
  preset: z.enum(['last_7_days', 'last_30_days', 'last_90_days', 'this_month', 'last_month', 'this_quarter', 'this_year', 'all_time', 'custom']),
  from: isoDate.nullable(),
  to: isoDate.nullable(),
});

export const reportSchema = z.object({
  id: z.string(),
  name: z.string(),
  source: sourceSchema,
  metric: metricSchema,
  filters: z.array(ruleSchema),
  groupBy: z.string().nullable(),
  dateRange: dateRangeSchema,
  schedule: z.object({ frequency: z.enum(['daily', 'weekly', 'monthly']), recipients: z.array(z.string()), nextRunAt: isoDate, format: z.enum(['csv', 'summary']) }).nullable(),
  ownerId: z.string(),
  lastRunAt: isoDate.nullable(),
  ...timestamps,
});
export type Report = z.infer<typeof reportSchema>;

export const reportsOf = table<Report>('saved_reports');
