import { z } from 'zod';
import {
  defineAction,
  ok,
  type ActionContext,
  type ActionKind,
  type AffectedRecord,
  type AnyAction,
  type Collection,
  type Risk,
  type Row,
} from '@ask-ai/action-kit';
import { check, limitInput, listOf, matchesText, mustGet, now, page, plural } from './kit';

/**
 * Factories for the action shapes that repeat across modules: get by id, search,
 * update a few fields, move between statuses, archive. Each still produces a plain
 * `defineAction` definition, so the registry, validation and tool schemas see no
 * difference from a hand-written action. Anything with real business logic is
 * written by hand in the module.
 */

interface Common<T extends Row> {
  id: string;
  ref: string;
  title: string;
  description: string;
  /** Singular noun used in messages: "contact", "invoice"… */
  noun: string;
  rows: (ctx: ActionContext) => Collection<T>;
  schema: z.ZodType<T>;
  /** Human label for summaries ("Sarah Chen", "INV-0003"). */
  label: (row: T) => string;
}

type Shape = z.ZodRawShape;
type Out<S extends Shape> = z.output<z.ZodObject<S>>;

const idField = (noun: string, example: string) => z.string().describe(`${noun} id, e.g. ${example}`);
const hasUpdatedAt = (row: object) => 'updatedAt' in row;

// ---------- get ----------

export function getAction<T extends Row>(
  o: Common<T> & { idKey: string; example: string; kind?: ActionKind },
): AnyAction {
  return defineAction({
    id: o.id,
    ref: o.ref,
    title: o.title,
    description: o.description,
    kind: o.kind ?? 'read',
    input: z.object({ [o.idKey]: idField(o.noun, o.example) }),
    output: o.schema,
    example: { [o.idKey]: o.example },
    handler(input, ctx) {
      const row = mustGet(o.rows(ctx), String(input[o.idKey]), o.noun);
      return ok(row, `Found ${o.noun} ${o.label(row)}`);
    },
  });
}

// ---------- search / list ----------

export function searchAction<T extends Row, S extends Shape = Record<never, never>>(
  o: Common<T> & {
    nounPlural?: string;
    /** Extra typed filters, e.g. { status: z.enum([...]).optional() }. */
    filters?: S;
    /** Fields the free-text `query` matches against. */
    text: (row: T) => Array<string | null | undefined>;
    match?: (row: T, input: Out<S>, ctx: ActionContext) => boolean;
    /** Adds `includeArchived` (default false) for rows with `archivedAt`. */
    archivable?: boolean;
    sort?: (a: T, b: T) => number;
    example?: Record<string, unknown>;
  },
): AnyAction {
  const many = o.nounPlural ?? `${o.noun}s`;
  return defineAction({
    id: o.id,
    ref: o.ref,
    title: o.title,
    description: o.description,
    kind: 'read',
    input: z.object({
      query: z.string().trim().optional().describe('Free text to match; omit to list all'),
      ...(o.archivable ? { includeArchived: z.boolean().default(false) } : {}),
      ...((o.filters ?? {}) as S),
      limit: limitInput,
    }),
    output: listOf(o.schema),
    example: (o.example ?? {}) as never,
    handler(input, ctx) {
      const all = input as Record<string, unknown>;
      let rows = o
        .rows(ctx)
        .all()
        .filter((r) => !o.archivable || all.includeArchived || (r as { archivedAt?: unknown }).archivedAt == null)
        .filter((r) => matchesText(all.query as string | undefined, ...o.text(r)))
        .filter((r) => !o.match || o.match(r, input as unknown as Out<S>, ctx));
      if (o.sort) rows = rows.sort(o.sort);
      return ok(page(rows, all.limit as number), `${plural(rows.length, o.noun, many)} found`);
    },
  });
}

// ---------- update ----------

export interface UpdateSpec<T extends Row, S extends Shape> extends Common<T> {
  idKey: string;
  fields: S;
  example: Record<string, unknown>;
  kind?: ActionKind;
  risk?: Partial<Risk>;
  /** Record type reported in `affected`. Defaults to the noun. */
  type?: string;
  op?: AffectedRecord['op'];
  /** Return the patch, or null when nothing changes (the call still succeeds). Throw ActionError to fail. */
  apply: (row: T, input: Out<S>, ctx: ActionContext) => Partial<T> | null | Promise<Partial<T> | null>;
  summary: (row: T, input: Out<S>) => string;
}

export function updateAction<T extends Row, S extends Shape>(o: UpdateSpec<T, S>): AnyAction {
  return defineAction({
    id: o.id,
    ref: o.ref,
    title: o.title,
    description: o.description,
    kind: o.kind ?? 'update',
    risk: o.risk,
    input: z.object({ [o.idKey]: idField(o.noun, String(o.example[o.idKey])), ...o.fields }),
    output: o.schema,
    example: o.example as never,
    async handler(input, ctx) {
      const rows = o.rows(ctx);
      const row = mustGet(rows, String((input as Record<string, unknown>)[o.idKey]), o.noun);
      const fields = input as unknown as Out<S>;
      const patch = await o.apply(row, fields, ctx);
      if (patch === null) return ok(row, `${o.summary(row, fields)} (no change)`);

      const stamped = hasUpdatedAt(row) ? { ...patch, updatedAt: now(ctx) } : patch;
      const next = rows.update(row.id, stamped as Partial<Omit<T, 'id'>>);
      return ok(next, o.summary(next, fields), [{ type: o.type ?? o.noun, id: next.id, op: o.op ?? 'update' }]);
    },
  });
}

// ---------- status transitions ----------

export function transitionAction<T extends Row & { status: string }, S extends Shape = Record<never, never>>(
  o: Omit<UpdateSpec<T, S>, 'apply' | 'fields' | 'kind'> & {
    from: readonly string[];
    to: T['status'];
    fields?: S;
    /** Extra fields to set alongside the status (timestamps, reasons…). */
    extra?: (row: T, input: Out<S>, ctx: ActionContext) => Partial<T> | Promise<Partial<T>>;
    /** Extra business rule, checked after the status rule. */
    guard?: (row: T, input: Out<S>, ctx: ActionContext) => void | Promise<void>;
  },
): AnyAction {
  return updateAction<T, S>({
    ...o,
    kind: 'transition',
    fields: (o.fields ?? {}) as S,
    async apply(row, input, ctx) {
      if (row.status === o.to) return null; // idempotent
      check(
        o.from.includes(row.status),
        `${o.noun} ${o.label(row)} is ${row.status}; this needs one of: ${o.from.join(', ')}`,
        { status: row.status },
      );
      await o.guard?.(row, input, ctx);
      return { status: o.to, ...(await o.extra?.(row, input, ctx)) } as Partial<T>;
    },
  });
}

// ---------- archive ----------

export function archiveAction<T extends Row & { archivedAt: string | null }>(
  o: Omit<UpdateSpec<T, Record<never, never>>, 'apply' | 'fields' | 'summary' | 'kind' | 'op'> & {
    guard?: (row: T, ctx: ActionContext) => void;
    extra?: (row: T, ctx: ActionContext) => Partial<T>;
  },
): AnyAction {
  return updateAction<T, Record<never, never>>({
    ...o,
    kind: 'delete',
    op: 'archive',
    risk: { destructive: true, ...o.risk },
    fields: {},
    apply(row, _input, ctx) {
      if (row.archivedAt) return null;
      o.guard?.(row, ctx);
      return { archivedAt: now(ctx), ...o.extra?.(row, ctx) } as Partial<T>;
    },
    summary: (row) => `Archived ${o.noun} ${o.label(row)}`,
  });
}
