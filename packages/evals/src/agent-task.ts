import { randomUUID } from 'node:crypto';
import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import { Command, type StateSnapshot } from '@langchain/langgraph';
import { CallbackHandler } from '@langfuse/langchain';
import {
  createMemoryStore,
  createRegistry,
  createSequentialIds,
  fixedClock,
  type Registry,
  type ServiceContext,
} from '@ask-ai/action-kit';
import { actionIdOf, createAskAgent } from '@ask-ai/agent';
import { modules } from '@ask-ai/catalog';
import { FIXED_NOW, type Turn } from './datasets';

export interface ActionRecord {
  action: string;
  ok: boolean;
  /** The result summary, or the error message. */
  result: string;
}

/** What one scenario run produced: the task output stored on the experiment item. */
export interface AgentRunOutput {
  /** The assistant's last reply after each user turn. */
  replies: string[];
  /** Every action that actually ran, in order (approved ones included, rejected ones not). */
  actions: ActionRecord[];
  /** Every action the agent stopped on for approval. */
  paused: string[];
}

/**
 * A fresh, seeded copy of the data for one scenario, frozen at FIXED_NOW, with a registry
 * that records every action the agent runs (main agent and sub-agents alike).
 */
function createWorld() {
  const ctx: ServiceContext = {
    store: createMemoryStore(),
    ids: createSequentialIds(),
    clock: fixedClock(FIXED_NOW),
    actor: { id: 'usr_0001', role: 'admin' },
  };
  const base = createRegistry(modules);
  base.seed(ctx);

  const actions: ActionRecord[] = [];
  const registry: Registry = {
    ...base,
    async invoke(actionId, input, context) {
      const result = await base.invoke(actionId, input, context);
      actions.push({ action: actionId, ok: result.ok, result: result.ok ? result.summary : result.error.message });
      return result;
    },
  };
  return { registry, contextFor: () => ctx, actions };
}

function lastReply(messages: BaseMessage[]): string {
  const reply = [...messages].reverse().find((m) => AIMessage.isInstance(m) && m.text.trim() !== '');
  return reply?.text ?? '';
}

/**
 * Plays a scenario's turns against a new agent on a new thread.
 * A text turn is sent as a user message; { approve } / { reject } answers the pending approval.
 */
export async function runScenario(turns: Turn[]): Promise<AgentRunOutput> {
  const { registry, contextFor, actions } = createWorld();
  const agent = createAskAgent({ registry, contextFor });
  const config = { configurable: { thread_id: randomUUID() }, callbacks: [new CallbackHandler()] };

  const replies: string[] = [];
  const paused: string[] = [];

  // DeepAgent's getState is typed `never`; at runtime it is a regular graph snapshot.
  const pendingRequests = async () => {
    const state = (await agent.getState(config)) as StateSnapshot;
    const interrupt = state.tasks.flatMap((t) => t.interrupts)[0];
    return ((interrupt?.value as { actionRequests?: { name: string }[] })?.actionRequests ?? []);
  };
  const resume = (pending: unknown[], type: 'approve' | 'reject') =>
    agent.invoke(new Command({ resume: { decisions: pending.map(() => ({ type })) } }), config);

  for (const turn of turns) {
    const pending = await pendingRequests();
    let result;
    if (typeof turn === 'string') {
      // A new message while an approval is open means the user moved on: decline it first.
      if (pending.length) await resume(pending, 'reject');
      result = await agent.invoke({ messages: [{ role: 'user', content: turn }] }, config);
    } else {
      if (!pending.length) {
        replies.push('(no approval was pending)');
        continue;
      }
      result =await resume(pending, 'approve' in turn ? 'approve' : 'reject');
    }
    paused.push(...(await pendingRequests()).map((r) => actionIdOf(r.name)));
    replies.push(lastReply(result.messages as BaseMessage[]));
  }

  return { replies, actions, paused };
}
