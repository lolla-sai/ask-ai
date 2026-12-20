import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

/**
 * Stages live inside the pipeline as an ordered JSON array: they have no life
 * outside it, are few, and are always read and reordered together.
 * Opportunities refer to a stage by its id.
 */
export const stageSchema = z.object({
  id: z.string(),
  name: z.string(),
  winProbability: z.number().int().min(0).max(100),
});
export type Stage = z.infer<typeof stageSchema>;

export const pipelineSchema = z.object({
  id: z.string(),
  name: z.string(),
  stages: z.array(stageSchema),
  ...timestamps,
  archivedAt: isoDate.nullable(),
});
export type Pipeline = z.infer<typeof pipelineSchema>;

export const pipelinesOf = table<Pipeline>('pipelines');

export const DEFAULT_STAGES: Array<[string, number]> = [
  ['New', 10],
  ['Qualified', 30],
  ['Proposal', 60],
  ['Negotiation', 80],
];
