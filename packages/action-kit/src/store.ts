/**
 * Minimal entity store used by handlers.
 *
 * TEMPORARY: this in-memory version stands in for `packages/db`
 * (SQLite + Drizzle). Handlers only see the `EntityStore` interface,
 * so swapping the implementation later does not touch any module.
 */
export interface Row {
  id: string;
}

export interface Collection<T extends Row> {
  insert(row: T): T;
  get(id: string): T | undefined;
  update(id: string, patch: Partial<Omit<T, 'id'>>): T;
  /** Hard delete. Most modules archive instead; this is for true deletes (notes, unused tags…). */
  remove(id: string): boolean;
  all(): T[];
}

export interface EntityStore {
  collection<T extends Row>(name: string): Collection<T>;
  reset(): void;
}

/** Rows are plain JSON data, so a JSON round-trip is a safe deep copy. */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function createMemoryStore(): EntityStore {
  const tables = new Map<string, Map<string, Row>>();

  const tableFor = (name: string): Map<string, Row> => {
    let table = tables.get(name);
    if (!table) {
      table = new Map();
      tables.set(name, table);
    }
    return table;
  };

  return {
    collection<T extends Row>(name: string): Collection<T> {
      const table = tableFor(name);
      // Copies keep callers from mutating stored rows by accident.
      return {
        insert(row) {
          if (table.has(row.id)) throw new Error(`${name}: duplicate id ${row.id}`);
          table.set(row.id, clone(row));
          return clone(row);
        },
        get(id) {
          const row = table.get(id);
          return row ? (clone(row) as T) : undefined;
        },
        update(id, patch) {
          const row = table.get(id);
          if (!row) throw new Error(`${name}: no row ${id}`);
          const next = { ...row, ...patch, id } as T;
          table.set(id, clone(next));
          return clone(next);
        },
        remove(id) {
          return table.delete(id);
        },
        all() {
          return [...table.values()].map((row) => clone(row) as T);
        },
      };
    },
    reset() {
      tables.clear();
    },
  };
}
