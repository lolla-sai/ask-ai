import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { Command, type StateSnapshot } from '@langchain/langgraph';
import { isBaseMessage, type BaseMessage, type BaseMessageLike } from '@langchain/core/messages';
import type { AskAgent } from '@ask-ai/agent';
import { traceTurn } from './tracing/turn';

/**
 * Body sent by FetchStreamTransport from @langchain/langgraph-sdk/ui:
 * either a new input, or a command that resumes a paused (interrupted) run.
 */
interface RunRequest {
  input?: { messages?: unknown[] } | null;
  command?: { resume?: unknown } | null;
}

/** LangChain message classes serialize to their constructor form; the browser wants plain data. */
function plainMessage(msg: BaseMessage) {
  const m = msg as BaseMessage & { tool_calls?: unknown[]; tool_call_id?: string; status?: string };
  return {
    id: m.id,
    type: m.getType(),
    content: m.content,
    name: m.name,
    tool_calls: m.tool_calls,
    tool_call_id: m.tool_call_id,
    status: m.status, // tool messages: 'error' when the call failed or was rejected
  };
}

function toPlain(value: unknown, depth = 0): unknown {
  if (depth > 20) return null;
  if (isBaseMessage(value)) return plainMessage(value);
  if (Array.isArray(value)) return value.map((v) => toPlain(v, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => typeof v !== 'function')
        .map(([k, v]) => [k, toPlain(v, depth + 1)]),
    );
  }
  return value;
}

/**
 * Chat threads backed by the agent's checkpointer.
 * `:threadId` is the LangGraph thread_id: one conversation, many checkpoints.
 */
/** Text of a message as sent by the client: a string, or content blocks with text parts. */
function messageText(message: unknown): string {
  const content = (message as { content?: unknown } | undefined)?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((b) => (typeof b?.text === 'string' ? b.text : '')).join(' ');
  return '';
}

export interface ThreadRouteOptions {
  /** Id of the user acting on this request; recorded on traces. */
  userIdFor: () => string;
}

export function createThreadRoutes(agent: AskAgent, { userIdFor }: ThreadRouteOptions) {
  const routes = new Hono();
  const running = new Set<string>();
  const configFor = (threadId: string) => ({ configurable: { thread_id: threadId } });

  // DeepAgent's getState is typed `never`; at runtime it is a regular graph snapshot.
  const snapshot = (threadId: string) => agent.getState(configFor(threadId)) as Promise<StateSnapshot>;

  async function pendingInterrupts(threadId: string) {
    const state = await snapshot(threadId);
    return state.tasks.flatMap((task) => task.interrupts);
  }

  /** Current messages, plan (todos) and any approval the run is waiting on. */
  routes.get('/threads/:threadId', async (c) => {
    const threadId = c.req.param('threadId');
    const state = await snapshot(threadId);
    const values = (state.values ?? {}) as { messages?: unknown[]; todos?: unknown[] };
    return c.json(
      toPlain({
        threadId,
        messages: values.messages ?? [],
        todos: values.todos ?? [],
        interrupts: state.tasks.flatMap((task) => task.interrupts),
      }),
    );
  });

  /**
   * Send a message, or resume after an interrupt, and stream the run as SSE.
   * Event names follow LangGraph's format: `<mode>` for the main agent,
   * `<mode>|<namespace>` for subgraphs such as sub-agents.
   */
  routes.post('/threads/:threadId/messages', async (c) => {
    const threadId = c.req.param('threadId');
    const body = (await c.req.json().catch(() => ({}))) as RunRequest;
    const resume = body.command?.resume;
    const messages = body.input?.messages;

    if (resume === undefined && !(Array.isArray(messages) && messages.length > 0)) {
      return c.json({ error: 'Send { input: { messages: [...] } } or { command: { resume } }' }, 400);
    }
    if (running.has(threadId)) {
      return c.json({ error: 'A run is already in progress on this thread' }, 409);
    }

    // Approvals are enforced here: a resume needs a pending interrupt, and a new
    // message can't skip one.
    const pending = await pendingInterrupts(threadId);
    if (resume !== undefined && pending.length === 0) {
      return c.json({ error: 'Nothing to resume: this thread is not waiting for approval' }, 409);
    }
    if (resume === undefined && pending.length > 0) {
      return c.json({ error: 'This thread is waiting for approval; resume it first' }, 409);
    }

    running.add(threadId);
    const abort = new AbortController();

    // What the trace shows as its input: the user's words, or the approval decisions.
    const turn = {
      kind: resume !== undefined ? ('approval-resume' as const) : ('chat-turn' as const),
      threadId,
      userId: userIdFor(),
      input: resume !== undefined ? resume : messageText((messages as unknown[]).at(-1)),
    };

    return streamSSE(c, async (sse) => {
      sse.onAbort(() => abort.abort());
      try {
        await traceTurn(turn, async (tracing) => {
          try {
            const stream = await agent.stream(
              resume !== undefined ? new Command({ resume }) : { messages: messages as BaseMessageLike[] },
              {
                ...configFor(threadId),
                streamMode: ['updates', 'messages'],
                subgraphs: true,
                signal: abort.signal,
                callbacks: tracing.callbacks,
              },
            );
            for await (const [namespace, mode, chunk] of stream) {
              // A `messages` chunk is [message, metadata]; only the node name is useful to the UI.
              const payload =
                mode === 'messages'
                  ? [chunk[0], { langgraph_node: (chunk[1] as { langgraph_node?: string }).langgraph_node }]
                  : chunk;
              await sse.writeSSE({
                event: namespace.length ? `${mode}|${namespace.join('|')}` : mode,
                data: JSON.stringify(toPlain(payload)),
              });
            }
            tracing.setOutput(await turnOutcome(threadId));
          } catch (error) {
            if (abort.signal.aborted) {
              tracing.setOutput({ aborted: 'The client disconnected before the run finished' });
              return;
            }
            const message = error instanceof Error ? error.message : String(error);
            tracing.setError(message);
            throw error;
          }
        });
      } catch (error) {
        console.error(`Run on thread ${threadId} failed`, error);
        const message = error instanceof Error ? error.message : String(error);
        await sse.writeSSE({ event: 'error', data: JSON.stringify({ message }) });
      } finally {
        running.delete(threadId);
      }
    });
  });

  /**
   * The turn's outcome for the trace output: the assistant's final reply, or, when the
   * run paused, the actions waiting for approval.
   */
  async function turnOutcome(threadId: string) {
    const state = await snapshot(threadId);
    const pending = state.tasks.flatMap((task) => task.interrupts);
    if (pending.length > 0) {
      const requests = pending.flatMap(
        (i) => (i.value as { actionRequests?: { name: string; args: unknown }[] })?.actionRequests ?? [],
      );
      return { awaitingApproval: requests.map(({ name, args }) => ({ action: name, args })) };
    }
    const messages = ((state.values ?? {}) as { messages?: BaseMessage[] }).messages ?? [];
    const reply = [...messages].reverse().find((m) => m.getType() === 'ai');
    return reply ? messageText(reply) : null;
  }

  return routes;
}
