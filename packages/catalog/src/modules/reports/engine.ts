import type { ActionContext } from '@ask-ai/action-kit';
import { check, round2 } from '../../shared/kit';
import { matchesAll } from '../../shared/rules';
import { SOURCES, type Report } from './entity';

type Def = Pick<Report, 'source' | 'metric' | 'filters' | 'groupBy' | 'dateRange'>;
type Row = Record<string, unknown> & { id: string };

/** Resolve a date range preset to concrete [from, to) bounds. */
export function resolveRange(ctx: Pick<ActionContext, 'clock'>, r: Def['dateRange']) {
  const now = ctx.clock.now();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const utc = (yy: number, mm: number, dd = 1) => new Date(Date.UTC(yy, mm, dd)).toISOString();
  const ago = (d: number) => new Date(now.getTime() - d * 864e5).toISOString();
  const end = now.toISOString();
  switch (r.preset) {
    case 'last_7_days': return { from: ago(7), to: end };
    case 'last_30_days': return { from: ago(30), to: end };
    case 'last_90_days': return { from: ago(90), to: end };
    case 'this_month': return { from: utc(y, m), to: end };
    case 'last_month': return { from: utc(y, m - 1), to: utc(y, m) };
    case 'this_quarter': return { from: utc(y, m - (m % 3)), to: end };
    case 'this_year': return { from: utc(y, 0), to: end };
    case 'all_time': return { from: null, to: null };
    case 'custom': return { from: r.from, to: r.to };
  }
}

export function validate(def: Pick<Def, 'source' | 'metric' | 'groupBy'>) {
  const src = SOURCES[def.source];
  if (def.metric.op !== 'count') check(def.metric.field && (src.numeric as readonly string[]).includes(def.metric.field), `${def.metric.op} needs a numeric field of ${def.source}: ${src.numeric.join(', ') || '(none; use count)'}`);
  if (def.groupBy) check((src.groups as readonly string[]).includes(def.groupBy), `${def.source} can be grouped by: ${src.groups.join(', ')}`);
}

function aggregate(rows: Row[], metric: Def['metric']) {
  if (metric.op === 'count') return rows.length;
  const xs = rows.map((r) => Number(r[metric.field!])).filter((n) => Number.isFinite(n));
  if (!xs.length) return 0;
  if (metric.op === 'sum') return round2(xs.reduce((t, n) => t + n, 0));
  if (metric.op === 'avg') return round2(xs.reduce((t, n) => t + n, 0) / xs.length);
  return metric.op === 'min' ? Math.min(...xs) : Math.max(...xs);
}

/** The rows a report covers: its source collection, filtered by date range and rules. */
export function select(ctx: Pick<ActionContext, 'store' | 'clock'>, def: Def, range: { from: string | null; to: string | null }) {
  const src = SOURCES[def.source];
  return ctx.store
    .collection<Row>(src.collection)
    .all()
    .filter((r) => {
      const d = r[src.date] as string | null | undefined;
      if ((range.from || range.to) && !d) return false;
      return (!range.from || d! >= range.from) && (!range.to || d! < range.to) && matchesAll(r, def.filters, 'all', ctx);
    });
}

/** Run a report definition over the live data, optionally for an explicit window. */
export function run(ctx: Pick<ActionContext, 'store' | 'clock'>, def: Def, window?: { from: string | null; to: string | null }) {
  const range = window ?? resolveRange(ctx, def.dateRange);
  const rows = select(ctx, def, range);
  const value = aggregate(rows, def.metric);
  const groups = def.groupBy
    ? [...new Set(rows.map((r) => String(r[def.groupBy!] ?? '(none)')))]
        .map((key) => rows.filter((r) => String(r[def.groupBy!] ?? '(none)') === key))
        .map((rs) => ({ key: String(rs[0]![def.groupBy!] ?? '(none)'), value: aggregate(rs, def.metric), count: rs.length }))
        .sort((a, b) => b.value - a.value)
    : [];
  return { from: range.from, to: range.to, rowCount: rows.length, value, groups };
}

export const metricLabel = (def: Pick<Def, 'metric' | 'source'>) => (def.metric.op === 'count' ? `${def.source} count` : `${def.metric.op} of ${def.source}.${def.metric.field}`);
