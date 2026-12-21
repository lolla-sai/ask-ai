import type { ModuleDefinition } from '@ask-ai/action-kit';
import { createBm25 } from './bm25';
import { indexableDescription, tokenize } from './text';

/**
 * STAGE 1 — RETRIEVE AND RANK
 *
 * Builds two keyword views of the catalog once at startup and, per request, turns
 * each view into a ranked list of *modules*. Two views, because they fail differently:
 *
 *   action view  500 small docs, one per action. Precise on verbs and specifics
 *                ("refund", "reschedule", "overdue") but blind to the module's vocabulary
 *                when the user talks about the domain ("billing stuff").
 *   module view  50 docs, one per module: name, synonyms, description and all action titles.
 *                Good at domain words ("webinar", "help desk") and synonyms, vague on verbs.
 *
 * Both lists go to `fuse.ts`, which combines them. Nothing here calls a model.
 *
 * Field weighting is done by repetition: a term in the title counts like three
 * occurrences in the description. Repetition is how BM25 sees importance.
 */

/** One retriever's opinion: modules it thinks match, best first, with its raw score. */
export interface ModuleScore {
  moduleId: string;
  score: number;
}

/** An action that matched the query; used as evidence and by find_actions. */
export interface ActionHit {
  actionId: string;
  moduleId: string;
  title: string;
  score: number;
}

/** A named ranked list. `fuse.ts` only needs this shape, so a semantic retriever can plug in later. */
export interface RankedList {
  retriever: string;
  modules: ModuleScore[];
}

export interface CatalogIndex {
  moduleIds: readonly string[];
  /** Action view: best-matching actions, then the same hits rolled up to modules. */
  searchActions(query: string, limit?: number): ActionHit[];
  /** Every action of one module, in catalog order (for find_actions by module id). */
  actionsOf(moduleId: string): ActionHit[];
  /** Both views as ranked module lists, ready for fusion. */
  rank(query: string): { lists: RankedList[]; actionHits: ActionHit[] };
}

/** Repeat a string so its tokens weigh more in BM25. */
const times = (text: string, n: number) => Array.from({ length: n }, () => text).join(' ');

/**
 * How the action view rolls up to modules. One strong action should beat a module whose
 * ten actions all mention "create" weakly, but a second good action is real evidence:
 *
 *   module score = best action + 0.5 × second-best action
 *
 *   e.g. "Send a payment reminder to every customer with an overdue invoice who hasn't been reminded this week"
 *     invoices: listOverdue 25.87, sendReminder 21.06, search 17.34  → 25.87 + 0.5 × 21.06 = 36.40
 */
export const SECOND_ACTION_WEIGHT = 0.5;

export function createCatalogIndex(modules: readonly ModuleDefinition[]): CatalogIndex {
  // ---- Action view ---------------------------------------------------------------------
  // One doc per action. Example doc for invoices.sendReminder (before tokenizing):
  //   "Invoices Invoices | invoice bill billing overdue … | Send invoice reminder ×3 |
  //    send reminder | Emails the contact a reminder for an issued invoice…"
  const actions = modules.flatMap((m) =>
    m.actions.map((a) => ({
      actionId: a.id,
      moduleId: m.id,
      title: a.title,
      text: [
        times(m.name, 2),
        m.synonyms.join(' '),
        times(a.title, 3),
        a.id.split('.')[1] ?? '', // "sendReminder" → "send reminder" after camelCase split
        indexableDescription(a.description),
      ].join(' '),
    })),
  );
  const actionBm25 = createBm25(actions.map((a) => tokenize(a.text)));

  // ---- Module view ---------------------------------------------------------------------
  // One doc per module. Example doc for refunds:
  //   "Refunds ×3 | refund money back reimburse chargeback … ×2 |
  //    Manage refund requests against recorded payments. | Create refund request, Approve refund, …"
  const moduleBm25 = createBm25(
    modules.map((m) =>
      tokenize(
        [
          times(m.name, 3),
          times(m.synonyms.join(' '), 2),
          m.description,
          m.actions.map((a) => a.title).join(' '),
        ].join(' '),
      ),
    ),
  );

  function searchActions(query: string, limit = 20): ActionHit[] {
    return actionBm25
      .score(tokenize(query))
      .slice(0, limit)
      .map(({ index, score }) => {
        const a = actions[index]!;
        return { actionId: a.actionId, moduleId: a.moduleId, title: a.title, score: round(score) };
      });
  }

  /**
   * Action hits → one score per module (best + 0.5 × second best).
   *   [{invoices.listOverdue 25.87}, {invoices.sendReminder 21.06}, {invoices.search 17.34}, …]
   *   → [{ moduleId: 'invoices', score: 36.4 }, { moduleId: 'email', score: 16.45 }, …]
   */
  function rollUp(hits: ActionHit[]): ModuleScore[] {
    const byModule = new Map<string, number[]>();
    for (const hit of hits) {
      const scores = byModule.get(hit.moduleId) ?? [];
      scores.push(hit.score); // hits arrive best-first, so scores stay sorted
      byModule.set(hit.moduleId, scores);
    }
    return [...byModule]
      .map(([moduleId, [best = 0, second = 0]]) => ({ moduleId, score: round(best + SECOND_ACTION_WEIGHT * second) }))
      .sort((x, y) => y.score - x.score);
  }

  return {
    moduleIds: modules.map((m) => m.id),
    searchActions,
    actionsOf: (moduleId) =>
      actions
        .filter((a) => a.moduleId === moduleId)
        .map(({ actionId, title }) => ({ actionId, moduleId, title, score: 0 })),
    rank(query) {
      const actionHits = searchActions(query, 60); // deep enough that every module's top-2 survive
      const moduleList = moduleBm25
        .score(tokenize(query))
        .map(({ index, score }) => ({ moduleId: modules[index]!.id, score: round(score) }));
      return {
        actionHits,
        lists: [
          { retriever: 'actions', modules: rollUp(actionHits) },
          { retriever: 'modules', modules: moduleList },
        ],
      };
    },
  };
}

const round = (n: number) => Math.round(n * 100) / 100;
