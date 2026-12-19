import type { ActionResult } from './result';
import type { EntityStore } from './store';

/** All time comes from here, so tests and evals can freeze it. */
export interface Clock {
  now(): Date;
}

/** All ids come from here: prefixed and sequential (con_0001, con_0002…). */
export interface IdGenerator {
  next(prefix: string): string;
}

export interface Actor {
  id: string;
  role: 'admin' | 'user';
}

/** The services the host app provides (the API, tests, later the agent). */
export interface ServiceContext {
  store: EntityStore;
  clock: Clock;
  ids: IdGenerator;
  actor: Actor;
}

/** Everything a handler may touch. Handlers never import infrastructure or other modules directly. */
export interface ActionContext extends ServiceContext {
  /**
   * Run another module's action through the registry, with the same validation
   * and error handling as any other call. This is how modules talk to each other.
   */
  call(actionId: string, input: unknown): Promise<ActionResult<unknown>>;
}

export const systemClock: Clock = { now: () => new Date() };

export function fixedClock(iso: string): Clock {
  const at = new Date(iso);
  return { now: () => new Date(at) };
}

export function createSequentialIds(): IdGenerator {
  const counters = new Map<string, number>();
  return {
    next(prefix) {
      const n = (counters.get(prefix) ?? 0) + 1;
      counters.set(prefix, n);
      return `${prefix}_${String(n).padStart(4, '0')}`;
    },
  };
}
