import type { FusedModule } from './fuse';

/**
 * STAGE 3 — PICK
 *
 * Decides which modules' tools the model sees on this turn. Every module costs about
 * ten tool definitions (~1.2k tokens), so this is where cost is won or lost.
 *
 * Rules, in order:
 *   1. Carried modules come first: the ones whose actions the agent called on the previous
 *      turn. That is what keeps "now make those due tomorrow" working: the request has
 *      no keywords of its own, but the previous turn used tasks.
 *   2. Then fused modules, best first, while all of these hold:
 *        - score ≥ minShare × the top score   (drop the long, weak tail)
 *        - score ≥ minScore                   (drop noise when nothing really matched)
 *        - fewer than maxModules new modules picked (maxModulesOnFollowUp when something
 *          was carried), and fewer than maxTotal overall
 *   3. If nothing qualifies (e.g. "hi", "thanks"), no module is picked and the model only
 *      sees the core tools. It can still call find_actions if it does need an action.
 *
 * Example 1, a new request (nothing carried), real output for
 * "Send a payment reminder to every customer with an overdue invoice who hasn't been reminded this week":
 *   fused = [invoices 1.000, payments 0.419, email 0.408, refunds 0.269, quotes 0.259, sms 0.213]
 *   → modules: ['invoices', 'payments', 'email']
 *     (refunds 0.269 < 0.3 × 1.000, so it and everything after it is cut)
 *
 * Example 2, a follow-up, carried = ['tasks'], request "make those due tomorrow":
 *   fused = [tasks 1.000, invoices 0.748, prices 0.333, contacts 0.257, …]
 *   → modules: ['tasks', 'invoices', 'prices']
 *     reasons: { tasks: 'carried', invoices: 'matched', prices: 'matched' }
 *     (tasks is already carried; maxModulesOnFollowUp = 2 stops after invoices and prices)
 */

export interface PickOptions {
  /** Most modules picked by matching on one turn (carried modules come on top). */
  maxModules: number;
  /**
   * Same, on a follow-up turn (something was carried). Follow-ups are short ("make those due
   * tomorrow") and their few words match many modules weakly; the carried modules already
   * hold the context, so fewer new ones are needed.
   */
  maxModulesOnFollowUp: number;
  /** Most modules carried over from the previous turn. */
  maxCarried: number;
  /** Cap on carried + matched. Follow-ups are short and match weakly, so they mostly add noise. */
  maxTotal: number;
  /** Keep a module only if it scores at least this share of the top module. */
  minShare: number;
  /** Absolute floor on the fused score (0…1). */
  minScore: number;
}

export const DEFAULT_PICK: PickOptions = {
  maxModules: 4,
  maxModulesOnFollowUp: 2,
  maxCarried: 3,
  maxTotal: 5,
  minShare: 0.3,
  minScore: 0.1,
};

export type PickReason = 'carried' | 'matched';

export interface Pick {
  modules: string[];
  reasons: Record<string, PickReason>;
}

export function pickModules(fused: FusedModule[], carried: string[], options: PickOptions = DEFAULT_PICK): Pick {
  const reasons: Record<string, PickReason> = {};
  for (const id of carried.slice(0, options.maxCarried)) reasons[id] = 'carried';

  const top = fused[0]?.score ?? 0;
  const maxMatched = carried.length > 0 ? options.maxModulesOnFollowUp : options.maxModules;
  let matched = 0;
  for (const { moduleId, score } of fused) {
    if (matched >= maxMatched || Object.keys(reasons).length >= options.maxTotal) break;
    if (score < options.minScore || score < options.minShare * top) break; // sorted, so the rest are lower
    if (reasons[moduleId]) continue; // already carried
    reasons[moduleId] = 'matched';
    matched += 1;
  }

  return { modules: Object.keys(reasons), reasons };
}
