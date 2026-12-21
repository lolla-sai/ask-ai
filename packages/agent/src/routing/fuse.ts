import type { RankedList } from './catalog-index';

/**
 * STAGE 2 — FUSE
 *
 * Combines the ranked lists from stage 1 into one module ranking.
 *
 * Method: weighted sum of max-normalised scores ("CombSUM").
 *   1. Divide each list's scores by that list's top score, so every list runs 0…1.
 *      BM25 scores from different corpora (500 action docs vs 50 module docs) are not
 *      on the same scale, and a future cosine-similarity list would be on a third one.
 *   2. Multiply by the retriever's weight and add up per module.
 *
 * Why not Reciprocal Rank Fusion? RRF only looks at positions, so "clearly the only
 * match" and "barely matched" look the same. Stage 3 needs the gap between the top
 * module and the rest to decide how many modules to keep, and normalised scores keep it.
 *
 * Example (real output): "Refund the duplicate charge on Marcus's last payment"
 *
 *   actions list   refunds 16.79   payments 14.04   contacts 10.00   invoices  8.68 …
 *   modules list   refunds 11.41   payments 10.34   invoices  3.47   contacts  2.53 …
 *   weights        actions 0.6, modules 0.4
 *
 *                  actions part           modules part           fused
 *   refunds        0.6 × 16.79/16.79      0.4 × 11.41/11.41      1.000
 *   payments       0.6 × 14.04/16.79      0.4 × 10.34/11.41      0.864  (0.502 + 0.362)
 *   contacts       0.6 × 10.00/16.79      0.4 ×  2.53/11.41      0.446  (0.357 + 0.089)
 *   invoices       0.6 ×  8.68/16.79      0.4 ×  3.47/11.41      0.432  (0.310 + 0.122)
 *
 *   ("Marcus" is what lifts contacts: names match contact actions' wording. Stage 3 keeps it,
 *    which is harmless; looking Marcus up is needed anyway.)
 */

export interface FusedModule {
  moduleId: string;
  /** 0…1 when the weights sum to 1; the module that tops every list scores 1. */
  score: number;
  /** Each retriever's weighted contribution, for traces and debugging. */
  parts: Record<string, number>;
}

/** Default trust in each retriever. A semantic list, when added, gets its own weight here. */
export const DEFAULT_WEIGHTS: Record<string, number> = { actions: 0.6, modules: 0.4 };

export function fuse(lists: RankedList[], weights: Record<string, number> = DEFAULT_WEIGHTS): FusedModule[] {
  const fused = new Map<string, FusedModule>();

  for (const list of lists) {
    const top = list.modules[0]?.score ?? 0;
    if (top <= 0) continue; // this retriever found nothing; it must not dilute the others
    const weight = weights[list.retriever] ?? 0;

    for (const { moduleId, score } of list.modules) {
      const contribution = weight * (score / top);
      const entry = fused.get(moduleId) ?? { moduleId, score: 0, parts: {} };
      entry.score += contribution;
      entry.parts[list.retriever] = round(contribution);
      fused.set(moduleId, entry);
    }
  }

  return [...fused.values()]
    .map((m) => ({ ...m, score: round(m.score) }))
    .sort((a, b) => b.score - a.score || a.moduleId.localeCompare(b.moduleId));
}

const round = (n: number) => Math.round(n * 1000) / 1000;
