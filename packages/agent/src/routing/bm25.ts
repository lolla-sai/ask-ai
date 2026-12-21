/**
 * Okapi BM25 over pre-tokenized documents: the classic keyword-relevance score.
 * No dependencies, ~40 lines, deterministic, and fast enough to score all 500
 * actions in well under a millisecond.
 *
 * For each query term t that appears in document d:
 *
 *   score += idf(t) * tf * (k1 + 1) / (tf + k1 * (1 - b + b * |d| / avgLen))
 *
 *   idf(t) = ln(1 + (N - df + 0.5) / (df + 0.5))   rare terms ("refund") count more
 *   tf     = how often t occurs in d                 saturates, so repetition helps a little
 *   b      = length normalisation                    long descriptions don't win by size
 *
 * Example (three tiny documents):
 *   const bm = createBm25([["invoic", "overdu"], ["invoic", "creat"], ["contact", "creat"]]);
 *   bm.score(["overdu", "invoic"])
 *   // → [{ index: 0, score: 1.45 }, { index: 1, score: 0.47 }]   (doc 2 shares no term, so it is absent)
 *   // "overdu" is in one doc and "invoic" in two, so the rarer term carries more of doc 0's score.
 */
export interface ScoredDoc {
  index: number;
  score: number;
}

export interface Bm25 {
  /** Every document with a score above zero, best first. */
  score(queryTokens: string[]): ScoredDoc[];
}

export function createBm25(docs: string[][], { k1 = 1.2, b = 0.75 } = {}): Bm25 {
  const termFreqs = docs.map((tokens) => {
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    return tf;
  });
  const docFreq = new Map<string, number>();
  for (const tf of termFreqs) for (const term of tf.keys()) docFreq.set(term, (docFreq.get(term) ?? 0) + 1);

  const n = docs.length;
  const avgLen = docs.reduce((sum, d) => sum + d.length, 0) / Math.max(n, 1);
  const idf = (term: string) => {
    const df = docFreq.get(term) ?? 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  };

  return {
    score(queryTokens) {
      const terms = [...new Set(queryTokens)]; // "invoice invoice invoice" is still one intent
      const results: ScoredDoc[] = [];
      termFreqs.forEach((tf, index) => {
        let score = 0;
        const lengthNorm = 1 - b + (b * docs[index]!.length) / avgLen;
        for (const term of terms) {
          const f = tf.get(term);
          if (f) score += (idf(term) * f * (k1 + 1)) / (f + k1 * lengthNorm);
        }
        if (score > 0) results.push({ index, score });
      });
      return results.sort((x, y) => y.score - x.score);
    },
  };
}
