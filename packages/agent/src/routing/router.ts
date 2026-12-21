import type { ModuleDefinition } from '@ask-ai/action-kit';
import { createCatalogIndex, type ActionHit, type CatalogIndex, type RankedList } from './catalog-index';
import { DEFAULT_WEIGHTS, fuse, type FusedModule } from './fuse';
import { DEFAULT_PICK, pickModules, type Pick, type PickOptions } from './pick';

/**
 * The router: a pure function from (user text, carried modules) to the modules whose
 * tools the model may use. Local and deterministic: no model call, no network, ~1 ms.
 *
 *   user text ──► 1. retrieve & rank (catalog-index.ts)   two keyword views → two module lists
 *             ──► 2. fuse            (fuse.ts)            one 0…1 module ranking
 *             ──► 3. pick            (pick.ts)            carried + top modules above the cut
 *
 * Full example, with the previous turn having called tasks.create:
 *
 *   route("Only include leads from the Facebook campaign, and make those tasks due tomorrow", ['tasks'])
 *   → {
 *       modules: ['tasks', 'leads', 'campaigns'],
 *       reasons: { tasks: 'carried', leads: 'matched', campaigns: 'matched' },
 *       fused:   [{ moduleId: 'tasks', score: 1 }, { moduleId: 'leads', score: 0.716 },
 *                 { moduleId: 'campaigns', score: 0.633 }, …],
 *       topActions: [{ actionId: 'tasks.search', score: 14.14 }, { actionId: 'tasks.setDueDate', score: 12.68 }, …],
 *       lists: [ …stage 1 output… ],
 *     }
 *
 * `pnpm --filter @ask-ai/agent route "<request>" [--carried a,b]` prints every stage for any request.
 */

export interface RouteDecision extends Pick {
  /** Stage 1 output, kept for traces and evals. */
  lists: RankedList[];
  /** Stage 2 output. */
  fused: FusedModule[];
  /** Best individual actions, useful when explaining a decision. */
  topActions: ActionHit[];
}

export interface RouterOptions {
  weights?: Record<string, number>;
  pick?: Partial<PickOptions>;
}

export interface Router {
  index: CatalogIndex;
  route(text: string, carried?: string[]): RouteDecision;
}

export function createRouter(modules: readonly ModuleDefinition[], options: RouterOptions = {}): Router {
  const index = createCatalogIndex(modules);
  const weights = options.weights ?? DEFAULT_WEIGHTS;
  const pickOptions = { ...DEFAULT_PICK, ...options.pick };
  const known = new Set(index.moduleIds);

  return {
    index,
    route(text, carried = []) {
      const { lists, actionHits } = index.rank(text);
      const fused = fuse(lists, weights);
      const picked = pickModules(
        fused,
        carried.filter((id) => known.has(id)),
        pickOptions,
      );
      return { ...picked, lists, fused, topActions: actionHits.slice(0, 5) };
    },
  };
}
