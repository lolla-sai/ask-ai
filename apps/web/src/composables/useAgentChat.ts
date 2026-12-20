import { computed, ref } from 'vue';
import { FetchStreamTransport } from '@langchain/langgraph-sdk/ui';

/** A tool call the agent asked for, as it appears on an AI message. */
export interface ToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

/** A message as the API sends it (plain data, not LangChain classes). */
export interface ChatMessage {
  id: string;
  type: 'human' | 'ai' | 'tool' | 'system';
  content: string;
  name?: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  /** Tool messages only: 'error' when the call failed or was rejected. */
  status?: 'success' | 'error';
}

/** One step of the agent's plan, kept up to date by its write_todos tool. */
export interface Todo {
  content: string;
  status: 'pending' | 'in_progress' | 'completed';
}

/** What the human-in-the-loop middleware asks to approve. */
export interface ApprovalRequest {
  actionRequests: { name: string; args: Record<string, unknown>; description?: string }[];
  reviewConfigs: { actionName: string; allowedDecisions: string[] }[];
}

export type Decision = { type: 'approve' } | { type: 'reject'; message?: string };

interface RawMessage extends Omit<ChatMessage, 'content'> {
  content: unknown;
}

/** Message content is a string or a list of content blocks; keep the text. */
function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((block) => (typeof block === 'string' ? block : block?.type === 'text' ? block.text : ''))
      .join('');
  }
  return '';
}

function toChatMessage(raw: RawMessage): ChatMessage {
  return { ...raw, content: textOf(raw.content) };
}

/**
 * Chat with the agent on one thread. Streams over SSE from
 * POST /api/threads/:id/messages and folds LangGraph's events into state:
 * - `messages` (main agent): token chunks, appended to the matching AI message
 * - `updates` (main agent): finished messages, the plan (todos) and interrupts
 * Events from inside sub-agents (`<mode>|<namespace>`) are skipped: a sub-agent's
 * result arrives as the `task` tool's message, and its approvals as interrupts.
 */
export function useAgentChat(initialThreadId: string) {
  const threadId = ref(initialThreadId);
  const messages = ref<ChatMessage[]>([]);
  const todos = ref<Todo[]>([]);
  const approval = ref<ApprovalRequest | null>(null);
  const busy = ref(false);
  const error = ref<string | null>(null);
  let controller: AbortController | null = null;

  /** Tool results by the id of the call that produced them. */
  const toolResults = computed(
    () => new Map(messages.value.filter((m) => m.type === 'tool').map((m) => [m.tool_call_id, m])),
  );

  function upsert(message: ChatMessage) {
    const index = messages.value.findIndex((m) => m.id === message.id);
    if (index === -1) messages.value.push(message);
    else messages.value[index] = message;
  }

  function appendToken(raw: RawMessage) {
    const text = textOf(raw.content);
    const existing = messages.value.find((m) => m.id === raw.id);
    if (existing) existing.content += text;
    else messages.value.push({ id: raw.id, type: 'ai', content: text });
  }

  function handleUpdates(data: Record<string, unknown>) {
    for (const [node, update] of Object.entries(data)) {
      if (node === '__interrupt__') {
        const [first] = update as { value: ApprovalRequest }[];
        approval.value = first?.value ?? null;
        continue;
      }
      // A node can return one update or several (e.g. parallel tool calls).
      for (const u of Array.isArray(update) ? update : [update]) {
        if (!u || typeof u !== 'object') continue;
        const { messages: newMessages, todos: newTodos } = u as { messages?: RawMessage[]; todos?: Todo[] };
        newMessages?.forEach((m) => upsert(toChatMessage(m)));
        if (newTodos) todos.value = newTodos;
      }
    }
  }

  async function run(body: { input?: unknown; command?: { resume: unknown } }) {
    busy.value = true;
    error.value = null;
    controller = new AbortController();
    const transport = new FetchStreamTransport({
      apiUrl: `/api/threads/${encodeURIComponent(threadId.value)}/messages`,
    });
    try {
      const events = await transport.stream({
        input: body.input as never,
        command: body.command,
        context: undefined,
        signal: controller.signal,
      });
      for await (const { event, data } of events) {
        const [mode = '', ...namespace] = event.split('|');
        if (mode === 'error') error.value = (data as { message?: string })?.message ?? 'Run failed';
        else if (namespace.length) continue; // sub-agent internals; its result arrives as a tool message
        else if (mode === 'messages') {
          const [message] = data as [RawMessage];
          if (message.type === 'ai') appendToken(message);
          else upsert(toChatMessage(message));
        } else if (mode === 'updates') handleUpdates(data as Record<string, unknown>);
      }
    } catch (e) {
      if (!controller.signal.aborted) error.value = e instanceof Error ? e.message : String(e);
    } finally {
      busy.value = false;
      controller = null;
    }
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy.value || approval.value) return;
    const message: ChatMessage = { id: crypto.randomUUID(), type: 'human', content };
    messages.value.push(message);
    // Sending our id lets later updates of the same message match it.
    await run({ input: { messages: [{ role: 'user', content, id: message.id }] } });
  }

  /** Answer a pending approval: one decision per requested action. */
  async function respond(decision: Decision) {
    const request = approval.value;
    if (!request || busy.value) return;
    approval.value = null;
    await run({ command: { resume: { decisions: request.actionRequests.map(() => decision) } } });
  }

  function stop() {
    controller?.abort();
  }

  /** Load a thread's saved state, e.g. after a page reload. */
  async function load(id = threadId.value) {
    threadId.value = id;
    error.value = null;
    const res = await fetch(`/api/threads/${encodeURIComponent(id)}`);
    if (!res.ok) {
      error.value = `Could not load thread (${res.status})`;
      return;
    }
    const state = (await res.json()) as {
      messages: RawMessage[];
      todos: Todo[];
      interrupts: { value: ApprovalRequest }[];
    };
    messages.value = state.messages.map(toChatMessage);
    todos.value = state.todos;
    approval.value = state.interrupts[0]?.value ?? null;
  }

  return { threadId, messages, toolResults, todos, approval, busy, error, send, respond, stop, load };
}
