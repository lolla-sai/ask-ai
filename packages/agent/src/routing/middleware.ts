import { z } from 'zod';
import { createMiddleware, tool, ToolMessage, type BaseMessage, type ToolRuntime } from 'langchain';
import { Command, Overwrite, ReducedValue, StateSchema } from '@langchain/langgraph';
import { startObservation } from '@langfuse/tracing';
import { moduleOfTool, toolName } from '../tools/action-tools';
import type { RouteDecision, Router } from './router';

/**
 * Routing middleware: the glue between the router and the agent loop.
 *
 *   beforeAgent    once per user turn: route the new message → `activeModules`
 *   wrapModelCall  every model call:   send only core tools + tools of `activeModules`
 *   find_actions   a tool the model calls when routing missed: searches all 500 actions
 *                  and adds the matching modules to `activeModules` for the next call
 *
 * A turn, end to end ("Send reminders for overdue invoices not reminded this week"):
 *
 *   beforeAgent   → activeModules = ['invoices', 'payments', 'email']
 *   model call 1  → sees write_todos, task, find_actions, the pinned lookups and ~30
 *                   invoice/payment/email tools; calls invoices__listOverdue
 *   model call 2  → same tool list (same order, so the provider's prompt cache keeps hitting);
 *                   calls invoices__sendReminder ×3, which pause for approval
 */

/**
 * `activeModules` merges updates as a set union, because several writers may update it in
 * the same step: parallel find_actions calls, or parallel sub-agents returning their state.
 * A plain value would make LangGraph reject those concurrent writes.
 * beforeAgent starts each turn fresh by writing an `Overwrite`, which bypasses the union.
 *
 *   current ['invoices'] + update ['email']            → ['invoices', 'email']
 *   current ['invoices'] + Overwrite(['tasks','leads']) → ['tasks', 'leads']
 *
 * Defined once at module level: deepagents shares channels between the main agent and its
 * sub-agents, and LangGraph requires the same schema object for a shared channel.
 */
const routingState = new StateSchema({
  activeModules: new ReducedValue(z.array(z.string()).default(() => []), {
    reducer: (current: string[], update: string[]) => [...new Set([...current, ...update])],
  }),
});

export interface ActionRoutingOptions {
  router: Router;
  /** Action tools sent on every call regardless of routing (name lookups). */
  pinnedTools?: string[];
  /** How many modules one find_actions call may add. */
  findLimit?: number;
}

export function actionRouting({ router, pinnedTools = [], findLimit = 3 }: ActionRoutingOptions) {
  const pinned = new Set(pinnedTools);
  const findActions = createFindActionsTool(router, findLimit);

  return createMiddleware({
    name: 'ActionRouting',
    stateSchema: routingState,
    tools: [findActions],

    beforeAgent: (state) => {
      const messages = state.messages as BaseMessage[];
      const text = lastUserText(messages);
      const carried = modulesUsedLastTurn(messages, pinned);
      const decision = router.route(text, carried);
      traceRoute(text, carried, decision);
      return { activeModules: new Overwrite(decision.modules) as unknown as string[] };
    },

    wrapModelCall: (request, handler) => {
      const active = new Set(request.state.activeModules ?? []);
      const core: typeof request.tools = [];
      const routed: typeof request.tools = [];

      for (const t of request.tools) {
        const name = (t as { name?: string }).name ?? '';
        const module = moduleOfTool(name);
        if (module === undefined) core.push(t); // write_todos, task, find_actions, file tools
        else if (pinned.has(name)) core.push(t);
        else if (active.has(module)) routed.push(t);
      }

      // Stable order (core as registered, then action tools by name) keeps the prompt prefix
      // identical between calls of a turn, which is what provider prompt caching keys on.
      routed.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      return handler({ ...request, tools: [...core, ...routed] });
    },
  });
}

/**
 * Records the routing decision in the current trace as a `retriever` observation, so a
 * routing miss can be debugged from the trace alone: what text was routed, what was carried,
 * how the modules scored, and what was picked. A no-op when no tracer is registered.
 *
 *   retriever "route-modules"
 *     input:  { text: "send each of them a reminder", carried: ["invoices"] }
 *     output: { modules: ["invoices", "email"], reasons: {…}, fused: [{ invoices: 1 }, …], topActions: […] }
 */
function traceRoute(text: string, carried: string[], decision: RouteDecision) {
  startObservation(
    'route-modules',
    {
      input: { text, carried },
      output: {
        modules: decision.modules,
        reasons: decision.reasons,
        fused: decision.fused.slice(0, 8).map((f) => ({ module: f.moduleId, score: f.score })),
        topActions: decision.topActions.map((a) => ({ action: a.actionId, score: a.score })),
      },
      metadata: { pickedCount: decision.modules.length },
    },
    { asType: 'retriever' },
  ).end();
}

const nameOf = (t: unknown) => (t as { name?: string }).name ?? '';

/**
 * find_actions: the way out when routing missed. Two modes:
 *   { modules: ['workflows'] }                         → load modules the model already knows it needs
 *   { query: 'run automatically when a form is filled' } → keyword search over all 500 actions
 *
 * Example result for { query: 'automation when form submitted' }:
 *   Loaded modules: workflows, triggers, forms. Their tools are available from your next step.
 *   - workflows__create: Create workflow
 *   - triggers__bindWorkflow: Bind trigger to workflow
 *   - forms__listSubmissions: List form submissions
 *   …
 */
function createFindActionsTool(router: Router, limit: number) {
  const known = new Set(router.index.moduleIds);

  return tool(
    async ({ query, modules }, runtime: ToolRuntime) => {
      let hits = query ? router.index.searchActions(query, 12) : [];
      const requested = (modules ?? []).filter((m) => known.has(m));
      const unknown = (modules ?? []).filter((m) => !known.has(m));

      // Modules to load: the ones asked for by id, then the best modules from the search, up to `limit`.
      const fromSearch = [...new Set(hits.map((h) => h.moduleId))].filter((m) => !requested.includes(m));
      const loaded = [...requested, ...fromSearch].slice(0, Math.max(limit, requested.length));
      hits = hits.filter((h) => loaded.includes(h.moduleId));

      const listed = requested.flatMap((m) => router.index.actionsOf(m));
      const lines = [...new Map([...hits, ...listed].map((h) => [h.actionId, h])).values()]
        .slice(0, 20)
        .map((h) => `- ${toolName(h.actionId)}: ${h.title}`);

      const content = loaded.length
        ? [
            `Loaded modules: ${loaded.join(', ')}. Their tools are available from your next step.`,
            ...lines,
            ...(unknown.length ? [`Unknown module ids ignored: ${unknown.join(', ')}`] : []),
          ].join('\n')
        : 'No matching actions. Try other words, or name a module id from the module list.';

      return new Command({
        update: {
          activeModules: loaded,
          messages: [new ToolMessage({ content, tool_call_id: runtime.toolCallId, name: 'find_actions' })],
        },
      });
    },
    {
      name: 'find_actions',
      description:
        'Load more business actions when none of your current tools fits the request. ' +
        'Pass `modules` with module ids from the module list when you know them, or `query` with a short description ' +
        'of the action. The matching modules become callable tools on your next step.',
      schema: z.object({
        query: z.string().optional().describe('What the action should do, e.g. "pause a workflow"'),
        modules: z.array(z.string()).optional().describe('Module ids to load, e.g. ["workflows", "triggers"]'),
      }),
    },
  );
}

/** Text of the newest user message; content may be a string or content blocks. */
function lastUserText(messages: BaseMessage[]): string {
  const last = [...messages].reverse().find((m) => m.getType() === 'human');
  if (!last) return '';
  return typeof last.content === 'string'
    ? last.content
    : last.content.map((block) => ('text' in block && typeof block.text === 'string' ? block.text : '')).join(' ');
}

/**
 * Modules whose actions were called between the previous user message and the new one,
 * newest first. This is the "carried" input to routing, derived from the message history
 * instead of stored separately, so it is always consistent with what actually ran.
 * Pinned lookups don't count: calling contacts__search to find "Marcus" says nothing
 * about which module the conversation is about.
 *
 *   [human "overdue invoices?", ai → invoices__listOverdue, tool, ai "3 invoices…",
 *    human "send them reminders"]
 *   → ['invoices']
 */
function modulesUsedLastTurn(messages: BaseMessage[], pinned: Set<string>): string[] {
  const humans = messages.flatMap((m, i) => (m.getType() === 'human' ? [i] : []));
  if (humans.length < 2) return [];
  const previousTurn = messages.slice(humans.at(-2)! + 1, humans.at(-1));

  const used: string[] = [];
  for (const message of previousTurn.reverse()) {
    const calls = (message as BaseMessage & { tool_calls?: { name: string }[] }).tool_calls ?? [];
    for (const call of calls) {
      if (pinned.has(call.name)) continue;
      const module = moduleOfTool(call.name);
      if (module && !used.includes(module)) used.push(module);
    }
  }
  return used;
}
