import { z } from 'zod';
import type { ActionSummary } from '@ask-ai/contracts';
import type { ActionContext, ServiceContext } from './context';
import type { AnyAction, ModuleDefinition } from './define';
import { ActionError, fail, type ActionResult } from './result';

export interface RegistryOptions {
  /** Set to 10 once every module is complete; the assignment requires exactly 10. */
  actionsPerModule?: number;
}

export interface Registry {
  readonly modules: readonly ModuleDefinition[];
  readonly size: number;
  get(actionId: string): AnyAction | undefined;
  list(): ActionSummary[];
  invoke(actionId: string, rawInput: unknown, ctx: ServiceContext): Promise<ActionResult<unknown>>;
  seed(ctx: ServiceContext): void;
}

const REF_PATTERN = /^M\d{2}\.A\d{2}$/;

/** Actions may call other actions via ctx.call; this stops accidental loops. */
const MAX_CALL_DEPTH = 5;

/** Builds the registry and fails fast if any module breaks the catalog contract. */
export function createRegistry(modules: ModuleDefinition[], options: RegistryOptions = {}): Registry {
  const problems: string[] = [];
  const actions = new Map<string, { action: AnyAction; module: ModuleDefinition }>();
  const moduleIds = new Set<string>();

  for (const module of modules) {
    if (moduleIds.has(module.id)) problems.push(`duplicate module id "${module.id}"`);
    moduleIds.add(module.id);

    if (options.actionsPerModule !== undefined && module.actions.length !== options.actionsPerModule) {
      problems.push(`module "${module.id}" has ${module.actions.length} actions, expected ${options.actionsPerModule}`);
    }

    for (const action of module.actions) {
      if (!action.id.startsWith(`${module.id}.`)) problems.push(`action "${action.id}" must start with "${module.id}."`);
      if (!REF_PATTERN.test(action.ref) || !action.ref.startsWith(`${module.ref}.`)) {
        problems.push(`action "${action.id}" has ref "${action.ref}", expected ${module.ref}.Axx`);
      }
      if (actions.has(action.id)) problems.push(`duplicate action id "${action.id}"`);
      actions.set(action.id, { action, module });
    }
  }

  if (problems.length > 0) {
    throw new Error(`Invalid action catalog:\n- ${problems.join('\n- ')}`);
  }

  /** Gives handlers a full context whose `call` runs nested actions one level deeper. */
  const withCall = (ctx: ServiceContext, depth: number): ActionContext => ({
    ...ctx,
    call: (actionId, input) => invokeAt(actionId, input, ctx, depth + 1),
  });

  async function invokeAt(
    actionId: string,
    rawInput: unknown,
    ctx: ServiceContext,
    depth: number,
  ): Promise<ActionResult<unknown>> {
    if (depth > MAX_CALL_DEPTH) return fail('INTERNAL', `Nested action calls exceeded depth ${MAX_CALL_DEPTH}`);

    const entry = actions.get(actionId);
    if (!entry) return fail('NOT_FOUND', `Unknown action "${actionId}"`);
    const { action } = entry;

    const parsed = action.input.safeParse(rawInput);
    if (!parsed.success) {
      return fail('VALIDATION', `Invalid input for ${actionId}`, {
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }

    try {
      const result = await action.handler(parsed.data, withCall(ctx, depth));
      if (!result.ok) return result;

      // Guard the contract in the other direction too: handlers must return what they declare.
      const checked = action.output.safeParse(result.data);
      if (!checked.success) {
        return fail('INTERNAL', `${actionId} returned data that does not match its output schema`, {
          issues: checked.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }
      return { ...result, data: checked.data };
    } catch (error) {
      if (error instanceof ActionError) return fail(error.code, error.message, error.details);
      return fail('INTERNAL', error instanceof Error ? error.message : String(error));
    }
  }

  return {
    modules,
    size: actions.size,

    get: (actionId) => actions.get(actionId)?.action,

    list() {
      return [...actions.values()].map(({ action, module }) => ({
        id: action.id,
        ref: action.ref,
        module: module.id,
        moduleName: module.name,
        title: action.title,
        description: action.description,
        kind: action.kind,
        risk: action.risk,
        inputSchema: z.toJSONSchema(action.input, { io: 'input' }) as Record<string, unknown>,
        exampleInput: action.example,
      }));
    },

    invoke: (actionId, rawInput, ctx) => invokeAt(actionId, rawInput, ctx, 0),

    seed(ctx) {
      for (const module of modules) module.seed?.(withCall(ctx, 0));
    },
  };
}
