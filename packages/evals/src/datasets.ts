/**
 * The Langfuse datasets and judge prompt this runner reads, and the shape of their items.
 * Langfuse is the source of truth: edit items and the prompt there.
 */
export const ROUTING_DATASET = 'routing-evals';
export const SMOKE_DATASET = 'smoke-test';
export const JUDGE_PROMPT = 'smoke-test-judge';

/**
 * The smoke-test expectations were written against the seed data at this instant (a Monday),
 * so "yesterday", "last week" and "Friday" always mean the same days.
 */
export const FIXED_NOW = '2026-12-21T15:00:00Z';

/** smoke-test item input: `{ turns }`. A turn is a user message or an answer to a pending approval. */
export type Turn = string | { approve: true } | { reject: true };

/** smoke-test item expected output. */
export interface Expectation {
  /** Actions that must run; a missing one scores 0 without asking the judge. */
  calls?: string[];
  noCalls?: string[];
  pauses?: string[];
  readOnly?: boolean;
  clarifies?: boolean;
  state?: string;
  answer: string;
}
