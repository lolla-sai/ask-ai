import { createDeepAgent } from 'deepagents';
import { todoListMiddleware } from 'langchain';
import { AzureChatOpenAI } from '@langchain/openai';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { MemorySaver, type BaseCheckpointSaver } from '@langchain/langgraph';
import type { Registry } from '@ask-ai/action-kit';
import { currentDate } from './current-date';
import { buildSystemPrompt } from './prompt';
import { actionRouting } from './routing/middleware';
import { createRouter, type RouterOptions } from './routing/router';
import { approvalRules, createActionTools, toolName, type ContextFor } from './tools/action-tools';

export { createRouter } from './routing/router';
export type { RouteDecision, Router } from './routing/router';
export { toolName, actionIdOf, moduleOfTool } from './tools/action-tools';

/**
 * Lookups sent on every call regardless of routing. Almost every request names a person,
 * company or teammate, and actions take ids, so resolving names must always be possible.
 * Three tools (~400 tokens) instead of routing three whole modules in on every turn.
 */
export const PINNED_ACTIONS = ['contacts.search', 'companies.search', 'users.list'];

export interface AskAgentOptions {
  registry: Registry;
  /** Builds the service context (store, clock, actor) for each action call. Server-side only. */
  contextFor: ContextFor;
  /** Where thread state is saved. Defaults to in-memory, which is lost on restart. */
  checkpointer?: BaseCheckpointSaver;
  routing?: RouterOptions;
  /** Override the chat model (tests and measurements pass a fake one). Defaults to Azure OpenAI. */
  model?: BaseChatModel;
}

/**
 * The Ask AI agent: a deep agent whose tools are the registry's actions.
 *
 * All 500 actions are registered; the ActionRouting middleware shows the model only
 * the routed modules' tools on each call (see routing/router.ts for the pipeline).
 * Approval rules come from each action's declared risk.
 *
 * Reads AZURE_OPENAI_API_KEY, AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_API_DEPLOYMENT_NAME
 * (and optionally AZURE_OPENAI_API_VERSION) from the environment.
 */
export function createAskAgent({ registry, contextFor, checkpointer, routing, model }: AskAgentOptions) {
  model ??= new AzureChatOpenAI({
    azureOpenAIApiVersion: process.env.AZURE_OPENAI_API_VERSION ?? '2025-04-01-preview',
    // The underlying model name, for tracing and cost: Azure calls go to a deployment, and
    // without this LangChain reports its default model ("gpt-3.5-turbo") to Langfuse.
    model: process.env.AZURE_OPENAI_MODEL_NAME ?? process.env.AZURE_OPENAI_API_DEPLOYMENT_NAME,
  });

  const router = createRouter(registry.modules, routing);
  const tools = createActionTools(registry, contextFor);
  const routingMiddleware = actionRouting({ router, pinnedTools: PINNED_ACTIONS.map(toolName) });
  const systemPrompt = buildSystemPrompt(registry.modules);
  const dateMiddleware = currentDate(contextFor(undefined).clock);

  return createDeepAgent({
    // The run name in traces; stable, because dashboards and evaluators filter on it.
    name: 'ask-ai-agent',
    model,
    tools,
    systemPrompt,
    middleware: [todoListMiddleware(), routingMiddleware, dateMiddleware],
    // Replaces deepagents' default general-purpose sub-agent, which would otherwise receive
    // all 500 tools with no routing. Same tools, same routing: the sub-agent routes on the
    // task description it is given.
    subagents: [
      {
        name: 'general-purpose',
        description:
          'Runs a self-contained part of a larger request in its own context, e.g. one item of a batch. ' +
          'Give it a complete task description with the ids it needs; it returns a short report.',
        systemPrompt,
        tools,
        middleware: [routingMiddleware, dateMiddleware],
      },
    ],
    checkpointer: checkpointer ?? new MemorySaver(),
    interruptOn: approvalRules(registry)
  });
}

export type AskAgent = ReturnType<typeof createAskAgent>;
