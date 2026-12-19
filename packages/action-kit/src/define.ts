import type { z } from 'zod';
import type { ActionKind, Risk } from '@ask-ai/contracts';
import type { ActionContext } from './context';
import type { ActionResult } from './result';

/**
 * The single definition of an action. Tool schemas, validation, docs,
 * the catalog endpoint and (later) retrieval and smoke tests all derive from it.
 */
export interface ActionDefinition<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> {
  /** Stable id used in plans, traces and evals: `module.verbNoun`. */
  id: string;
  /** Reference into the assignment catalog, e.g. M01.A01. */
  ref: string;
  title: string;
  /** The model's only prompt for this tool: purpose, side effects, and what it is NOT for. */
  description: string;
  kind: ActionKind;
  risk: Risk;
  input: I;
  output: O;
  /** A valid input, used by the UI as a starting point and later by smoke tests. */
  example?: z.input<I>;
  // Method syntax (not an arrow property) keeps handlers assignable to the
  // generic ActionDefinition used by the registry.
  handler(input: z.output<I>, ctx: ActionContext): ActionResult<z.output<O>> | Promise<ActionResult<z.output<O>>>;
}

export type AnyAction = ActionDefinition;

export const defaultRisk: Risk = { destructive: false, external: false, bulkThreshold: 10 };

type ActionSpec<I extends z.ZodType, O extends z.ZodType> = Omit<ActionDefinition<I, O>, 'risk'> & {
  risk?: Partial<Risk>;
};

export function defineAction<I extends z.ZodType, O extends z.ZodType>(spec: ActionSpec<I, O>): ActionDefinition<I, O> {
  return { ...spec, risk: { ...defaultRisk, ...spec.risk } };
}

export interface ModuleDefinition {
  /** Module id, also the prefix of every action id in it. */
  id: string;
  /** Catalog reference, e.g. M01. */
  ref: string;
  name: string;
  description: string;
  /** Extra words that help routing ("people", "customers"…). */
  synonyms: string[];
  actions: AnyAction[];
  /** Optional demo data, run once at startup or reset. */
  seed?: (ctx: ActionContext) => void;
}

export function defineModule(module: ModuleDefinition): ModuleDefinition {
  return module;
}
