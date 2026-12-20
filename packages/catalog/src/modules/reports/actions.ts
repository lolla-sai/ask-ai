import { z } from 'zod';
import { defineAction, ok, type ActionContext } from '@ask-ai/action-kit';
import { getAction, searchAction, updateAction } from '../../shared/actions';
import { check, mustGet, now } from '../../shared/kit';
import { ruleSchema } from '../../shared/rules';
import { activeUser } from '../../shared/refs';
import { dateRangeSchema, metricSchema, reportSchema, reportsOf, SOURCES, sourceSchema, type Report } from './entity';
import { metricLabel, resolveRange, run, select, validate } from './engine';

const base = { noun: 'report', rows: reportsOf, schema: reportSchema, label: (r: Report) => r.name, idKey: 'reportId' };
const rangeInput = dateRangeSchema.partial({ from: true, to: true }).transform((r) => ({ preset: r.preset, from: r.from ?? null, to: r.to ?? null }));
const resultSchema = z.object({ reportId: z.string().nullable(), metric: z.string(), from: z.string().nullable(), to: z.string().nullable(), rowCount: z.number().int(), value: z.number(), groups: z.array(z.object({ key: z.string(), value: z.number(), count: z.number().int() })) });
const describeResult = (label: string, r: ReturnType<typeof run>) =>
  `${label}: ${r.value}${r.groups.length ? ` — ${r.groups.slice(0, 6).map((g) => `${g.key} ${g.value}`).join(', ')}` : ''} (${r.rowCount} rows${r.from ? ` from ${r.from.slice(0, 10)}` : ''})`;

/** Load a saved report, or use an ad-hoc definition. */
function definition(ctx: ActionContext, input: { reportId?: string; source?: Report['source']; metric?: Report['metric']; filters?: Report['filters']; groupBy?: string | null; dateRange?: Report['dateRange'] }) {
  if (input.reportId) {
    const r = mustGet(reportsOf(ctx), input.reportId, 'report');
    return { ...r, ...(input.dateRange && { dateRange: input.dateRange }) };
  }
  check(input.source, 'Give a reportId or a source');
  const def = { source: input.source, metric: input.metric ?? { op: 'count' as const, field: null }, filters: input.filters ?? [], groupBy: input.groupBy ?? null, dateRange: input.dateRange ?? { preset: 'last_30_days' as const, from: null, to: null } };
  validate(def);
  return def;
}
const adHoc = {
  reportId: z.string().optional().describe('A saved report; or describe one ad hoc with source/metric/filters/groupBy'),
  source: sourceSchema.optional(),
  metric: metricSchema.optional(),
  filters: z.array(ruleSchema).optional(),
  groupBy: z.string().nullable().optional(),
  dateRange: rangeInput.optional(),
};

export const createSavedReport = defineAction({
  id: 'reports.create',
  ref: 'M50.A01',
  title: 'Create saved report',
  description:
    'Save a report: a source (leads, opportunities, invoices, payments, orders, subscriptions, tickets, appointments, tasks, emails, reviews, enrollments, contacts), ' +
    'a metric (count, or sum/avg/min/max of a numeric field), filters, optional grouping and a date range.',
  kind: 'create',
  input: z.object({ name: z.string().trim().min(1), source: sourceSchema, metric: metricSchema.default({ op: 'count', field: null }), filters: z.array(ruleSchema).default([]), groupBy: z.string().optional(), dateRange: rangeInput.default({ preset: 'last_30_days', from: null, to: null }) }),
  output: reportSchema,
  example: { name: 'Won revenue by owner', source: 'opportunities', metric: { op: 'sum', field: 'value' }, filters: [{ field: 'status', op: 'eq', value: 'won' }], groupBy: 'ownerId', dateRange: { preset: 'this_year' } },
  handler(input, ctx) {
    validate({ source: input.source, metric: input.metric, groupBy: input.groupBy ?? null });
    const at = now(ctx);
    const r = reportsOf(ctx).insert({ id: ctx.ids.next('rpt'), name: input.name, source: input.source, metric: input.metric, filters: input.filters, groupBy: input.groupBy ?? null, dateRange: input.dateRange, schedule: null, ownerId: ctx.actor.id, lastRunAt: null, createdAt: at, updatedAt: at });
    return ok(r, `Saved report ${r.name} (${metricLabel(r)})`, [{ type: 'report', id: r.id, op: 'create' }]);
  },
});

export const getReportDefinition = getAction({ ...base, id: 'reports.get', ref: 'M50.A02', title: 'Get report definition', description: 'Fetch a saved report: source, metric, filters, grouping, date range and delivery schedule.', example: 'rpt_0001' });

export const listSavedReports = searchAction({
  ...base,
  id: 'reports.list',
  ref: 'M50.A03',
  title: 'List saved reports',
  description: 'List saved reports by name, source or owner, or only scheduled ones.',
  text: (r) => [r.name],
  filters: { source: sourceSchema.optional(), ownerId: z.string().optional(), scheduledOnly: z.boolean().optional() },
  match: (r, f) => (!f.source || r.source === f.source) && (!f.ownerId || r.ownerId === f.ownerId) && (!f.scheduledOnly || !!r.schedule),
});

export const updateReportFilters = updateAction({
  ...base,
  id: 'reports.updateFilters',
  ref: 'M50.A04',
  title: 'Update report filters',
  description: 'Replace the filters of a saved report (field/op/value rules, all must match), and optionally its metric.',
  fields: { filters: z.array(ruleSchema), metric: metricSchema.optional() },
  example: { reportId: 'rpt_0002', filters: [{ field: 'source', op: 'eq', value: 'facebook' }] },
  apply(r, { filters, metric }) {
    if (metric) validate({ source: r.source, metric, groupBy: r.groupBy });
    return { filters, ...(metric && { metric }) };
  },
  summary: (r) => `${r.name}: ${r.filters.length} filters, ${metricLabel(r)}`,
});

export const setReportDateRange = updateAction({
  ...base,
  id: 'reports.setDateRange',
  ref: 'M50.A05',
  title: 'Set report date range',
  description: 'Set the period a saved report covers: a preset (last_7_days, this_month, last_month, this_quarter…) or custom from/to.',
  fields: { dateRange: rangeInput },
  example: { reportId: 'rpt_0001', dateRange: { preset: 'last_90_days' } },
  apply(_r, { dateRange }) {
    check(dateRange.preset !== 'custom' || (dateRange.from && dateRange.to && dateRange.from < dateRange.to), 'A custom range needs from before to');
    return { dateRange };
  },
  summary: (r) => `${r.name} covers ${r.dateRange.preset === 'custom' ? `${r.dateRange.from} → ${r.dateRange.to}` : r.dateRange.preset}`,
});

export const setReportGrouping = updateAction({
  ...base,
  id: 'reports.setGrouping',
  ref: 'M50.A06',
  title: 'Set report grouping',
  description: 'Break a saved report down by a field (e.g. leads by source, tickets by priority); null removes grouping.',
  fields: { groupBy: z.string().nullable() },
  example: { reportId: 'rpt_0002', groupBy: 'status' },
  apply(r, { groupBy }) {
    validate({ source: r.source, metric: r.metric, groupBy });
    return r.groupBy === groupBy ? null : { groupBy };
  },
  summary: (r) => `${r.name} grouped by ${r.groupBy ?? 'nothing'}`,
});

export const runReport = defineAction({
  id: 'reports.run',
  ref: 'M50.A07',
  title: 'Run report',
  description: 'Compute a saved report (reportId) or an ad-hoc one (source + metric + filters + groupBy + dateRange) on live data.',
  kind: 'read',
  input: z.object(adHoc),
  output: resultSchema,
  example: { source: 'leads', groupBy: 'source', dateRange: { preset: 'last_30_days' } },
  handler(input, ctx) {
    const def = definition(ctx, input);
    const r = run(ctx, def);
    if (input.reportId) reportsOf(ctx).update(input.reportId, { lastRunAt: now(ctx) });
    return ok({ reportId: input.reportId ?? null, metric: metricLabel(def), ...r }, describeResult(input.reportId ? (def as Report).name : metricLabel(def), r));
  },
});

export const compareReportPeriods = defineAction({
  id: 'reports.comparePeriods',
  ref: 'M50.A08',
  title: 'Compare report periods',
  description: 'Run a report for its date range and for the previous period of the same length, with the change (absolute and %), overall and per group.',
  kind: 'read',
  input: z.object(adHoc),
  output: z.object({
    metric: z.string(),
    current: resultSchema.omit({ reportId: true, metric: true }),
    previous: resultSchema.omit({ reportId: true, metric: true }),
    change: z.number(),
    changePercent: z.number().nullable(),
    groups: z.array(z.object({ key: z.string(), current: z.number(), previous: z.number(), change: z.number() })),
  }),
  example: { reportId: 'rpt_0002' },
  handler(input, ctx) {
    const def = definition(ctx, input);
    const range = resolveRange(ctx, def.dateRange);
    check(range.from && range.to, 'Comparing needs a bounded date range (not all_time)');
    const len = Date.parse(range.to) - Date.parse(range.from);
    const current = run(ctx, def, range);
    const previous = run(ctx, def, { from: new Date(Date.parse(range.from) - len).toISOString(), to: range.from });
    const change = Math.round((current.value - previous.value) * 100) / 100;
    const changePercent = previous.value ? Math.round((change / previous.value) * 1000) / 10 : null;
    const keys = [...new Set([...current.groups, ...previous.groups].map((g) => g.key))];
    const groups = keys.map((key) => {
      const c = current.groups.find((g) => g.key === key)?.value ?? 0;
      const p = previous.groups.find((g) => g.key === key)?.value ?? 0;
      return { key, current: c, previous: p, change: Math.round((c - p) * 100) / 100 };
    });
    return ok({ metric: metricLabel(def), current, previous, change, changePercent, groups }, `${metricLabel(def)}: ${current.value} vs ${previous.value} the period before (${change >= 0 ? '+' : ''}${change}${changePercent !== null ? `, ${changePercent}%` : ''})`);
  },
});

export const exportReportResults = defineAction({
  id: 'reports.export',
  ref: 'M50.A09',
  title: 'Export report results',
  description: 'Export a report\'s matching rows as CSV (chosen columns, up to 1,000 rows) plus the totals.',
  kind: 'read',
  input: z.object({ ...adHoc, columns: z.array(z.string()).optional().describe('Default: id, date and the grouping/metric fields') }),
  output: z.object({ fileName: z.string(), rows: z.number().int(), csv: z.string() }),
  example: { reportId: 'rpt_0001' },
  handler(input, ctx) {
    const def = definition(ctx, input);
    const src = SOURCES[def.source];
    const rows = select(ctx, def, resolveRange(ctx, def.dateRange));
    const columns = input.columns ?? ['id', src.date, ...(def.groupBy ? [def.groupBy] : []), ...(def.metric.field ? [def.metric.field] : [])];
    const cell = (v: unknown) => {
      const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [columns.join(','), ...rows.slice(0, 1000).map((r) => columns.map((c) => cell(r[c])).join(','))].join('\n');
    const fileName = `${(input.reportId ? (def as Report).name : def.source).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${now(ctx).slice(0, 10)}.csv`;
    return ok({ fileName, rows: Math.min(rows.length, 1000), csv }, `Exported ${Math.min(rows.length, 1000)} rows to ${fileName}`);
  },
});

export const scheduleReportDelivery = updateAction({
  ...base,
  id: 'reports.scheduleDelivery',
  ref: 'M50.A10',
  title: 'Schedule report delivery',
  description: 'Email a saved report to users on a schedule (daily, weekly, monthly), as CSV or a summary. Recipients are user ids. frequency null stops delivery.',
  risk: { external: true },
  fields: { frequency: z.enum(['daily', 'weekly', 'monthly']).nullable(), recipients: z.array(z.string()).default([]), format: z.enum(['csv', 'summary']).default('summary') },
  example: { reportId: 'rpt_0001', frequency: 'weekly', recipients: ['usr_0001', 'usr_0002'] },
  async apply(_r, { frequency, recipients, format }, ctx) {
    if (!frequency) return { schedule: null };
    check(recipients.length, 'Give at least one recipient');
    for (const id of recipients) await activeUser(ctx, id);
    const days = { daily: 1, weekly: 7, monthly: 30 }[frequency];
    return { schedule: { frequency, recipients, format, nextRunAt: new Date(ctx.clock.now().getTime() + days * 864e5).toISOString() } };
  },
  summary: (r) => (r.schedule ? `${r.name} goes to ${r.schedule.recipients.join(', ')} ${r.schedule.frequency}, next ${r.schedule.nextRunAt.slice(0, 10)}` : `${r.name} is no longer scheduled`),
});
