import type { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { CallbackHandler } from '@langfuse/langchain';
import { propagateAttributes, startActiveObservation } from '@langfuse/tracing';
import { tracingEnabled } from '../instrumentation';

/**
 * One Langfuse trace per chat turn, following Langfuse's "what does a good trace look like":
 *
 *   trace "chat-turn"            one user message → one agent run (or "approval-resume")
 *   ├─ session = thread id       all turns of a conversation, in order, in the Sessions view
 *   ├─ user    = acting user id  per-user cost and quality
 *   ├─ input   = the user's message (or the approval decisions), not the whole graph state
 *   ├─ output  = the assistant's reply, or the actions waiting for approval
 *   └─ agent "ask-ai-agent"      LangGraph run, from the LangChain callback handler:
 *        ├─ span "ActionRouting.before_agent"   routing decision (see route-modules below)
 *        ├─ generation "ChatOpenAI"             model, tokens, cost, bound tools
 *        ├─ tool "invoices__listOverdue"         action input and compact result
 *        └─ agent "general-purpose"              a sub-agent run, with its own generations and tools
 *
 * An approval pauses the run; the resume is a separate trace in the same session, so the
 * session view reads: question → actions proposed → approved → result.
 */

export type TurnKind = 'chat-turn' | 'approval-resume';

export interface TurnInfo {
  kind: TurnKind;
  threadId: string;
  userId: string;
  /** What a reviewer should see as the trace input. */
  input: unknown;
}

export interface TurnTracing {
  /** Pass to agent.stream({ callbacks }); empty when tracing is off. */
  callbacks: BaseCallbackHandler[];
  /** Record the turn's outcome as the trace output. */
  setOutput(output: unknown): void;
  /** Mark the turn as failed; the trace shows ERROR with this message. */
  setError(message: string): void;
}

/**
 * Runs one agent turn inside a Langfuse trace. When tracing is off this only calls `run`,
 * so the request path has no Langfuse code in it at all.
 */
export async function traceTurn<T>(turn: TurnInfo, run: (tracing: TurnTracing) => Promise<T>): Promise<T> {
  if (!tracingEnabled) {
    return run({ callbacks: [], setOutput: () => {}, setError: () => {} });
  }

  return startActiveObservation(
    turn.kind,
    async (observation) => {
      observation.update({ input: turn.input });

      return propagateAttributes(
        {
          traceName: turn.kind,
          sessionId: turn.threadId,
          userId: turn.userId,
          metadata: { feature: 'chat', route: 'POST /threads/:threadId/messages' },
        },
        () =>
          run({
            // A fresh handler per turn: it keeps per-run state, so sharing one across
            // concurrent requests would mix their spans.
            callbacks: [new CallbackHandler({ sessionId: turn.threadId, userId: turn.userId })],
            setOutput: (output) => observation.update({ output }),
            setError: (message) => observation.update({ level: 'ERROR', statusMessage: message }),
          }),
      );
    },
    { asType: 'agent' },
  );
}
