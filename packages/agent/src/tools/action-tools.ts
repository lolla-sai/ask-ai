import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import type { ActionResult, AnyAction, Registry, ServiceContext } from '@ask-ai/action-kit';

/**
 * Registry actions → LangChain tools.
 *
 * All 500 actions are registered with the agent so any of them *can* run; the routing
 * middleware decides which ones the model *sees* on each call. Registering a tool costs
 * no tokens: only the tools bound to a model call are sent to the provider.
 */

/**
 * Tool names allow only [a-zA-Z0-9_-] on OpenAI, so the action id's dot becomes "__".
 *   toolName('invoices.sendReminder')       → 'invoices__sendReminder'
 *   moduleOfTool('invoices__sendReminder')  → 'invoices'
 *   moduleOfTool('write_todos')             → undefined   (not an action tool)
 *   actionIdOf('invoices__sendReminder')    → 'invoices.sendReminder'
 */
export const toolName = (actionId: string) => actionId.replace('.', '__');
export const moduleOfTool = (name: string) => (name.includes('__') ? name.split('__')[0] : undefined);
export const actionIdOf = (name: string) => name.replace('__', '.');

/** Builds the per-call service context (store, clock, actor) from the run's config. */
export type ContextFor = (config: unknown) => ServiceContext;

/**
 * The JSON Schema the model sees. Generated from the action's Zod input with
 * `io: 'input'` (what the caller sends, before defaults and transforms), minus the
 * `$schema` header, which costs tokens on every call and tells the model nothing.
 *
 *   z.object({ invoiceId: z.string(), note: z.string().optional() })
 *   → { type: 'object', properties: { invoiceId: { type: 'string' }, note: { type: 'string' } },
 *       required: ['invoiceId'], additionalProperties: false }
 */
export function inputJsonSchema(action: AnyAction): Record<string, unknown> {
  const { $schema: _drop, ...schema } = z.toJSONSchema(action.input, { io: 'input' }) as Record<string, unknown>;
  return schema;
}

/** Arrays longer than this are cut before the model sees them. */
export const MAX_ITEMS = 20;

/**
 * Shrinks an action result for the model. Big tool outputs are the hidden cost in
 * multi-step runs: every later model call in the turn pays for them again.
 *
 *   - success → { ok, summary, data, affected? }  arrays over MAX_ITEMS are cut, and the cut
 *     is stated so the model never mistakes a page for the whole set
 *   - failure → { ok: false, error: { code, message, retryable, details? } } unchanged, so the
 *     model can fix a VALIDATION error or ask about an AMBIGUOUS one
 *
 * Example (search returning 57 contacts):
 *   { ok: true, summary: 'Found 57 contacts', data: { items: [57 rows], total: 57 }, affected: [] }
 *   → { ok: true, summary: 'Found 57 contacts',
 *       data: { items: [first 20 rows, '… 37 more not shown; narrow the search'], total: 57 } }
 */
export function compactResult(result: ActionResult<unknown>): Record<string, unknown> {
  if (!result.ok) return { ok: false, error: result.error };
  return {
    ok: true,
    summary: result.summary,
    data: capArrays(result.data),
    ...(result.affected.length > 0 && { affected: result.affected }),
  };
}

function capArrays(value: unknown, depth = 0): unknown {
  if (depth > 6) return value;
  if (Array.isArray(value)) {
    const head = value.slice(0, MAX_ITEMS).map((v) => capArrays(v, depth + 1));
    const rest = value.length - MAX_ITEMS;
    return rest > 0 ? [...head, `… ${rest} more not shown; narrow the search`] : head;
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, capArrays(v, depth + 1)]));
  }
  return value;
}

/**
 * One tool per action. The tool hands the model's raw arguments to `registry.invoke`,
 * which is the single place that validates them (Zod), runs the handler and checks its
 * output. Validation failures come back as `{ ok: false, error: { code: 'VALIDATION' … } }`
 * for the model to correct, the same envelope the HTTP API returns.
 */
export function createActionTools(registry: Registry, contextFor: ContextFor) {
  return registry.modules.flatMap((module) =>
    module.actions.map((action) =>
      tool(
        async (input: unknown, config) => {
          const result = await registry.invoke(action.id, input, contextFor(config));
          return JSON.stringify(compactResult(result));
        },
        {
          name: toolName(action.id),
          description: action.description,
          schema: inputJsonSchema(action),
        },
      ),
    ),
  );
}

/**
 * Which tools pause for human approval, read from each action's declared risk rather
 * than a hand-kept list:
 *   destructive (archive, delete, void, cancel…) or external (send, publish, charge…) → approve
 *   everything else (reads, drafts, internal writes)                                    → runs
 *
 *   approvalRules(registry)
 *   → { invoices__sendReminder: true, invoices__void: true, contacts__archive: true, … }
 */
export function approvalRules(registry: Registry): Record<string, true> {
  return Object.fromEntries(
    registry.modules
      .flatMap((m) => m.actions)
      .filter((a) => a.risk.destructive || a.risk.external)
      .map((a) => [toolName(a.id), true as const]),
  );
}
