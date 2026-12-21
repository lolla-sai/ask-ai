import type { Context } from '@opentelemetry/api';
import type { ReadableSpan, Span, SpanProcessor } from '@opentelemetry/sdk-trace-base';
import { isDefaultExportSpan, type ShouldExportSpan } from '@langfuse/otel';

/**
 * Trace clean-up for the LangChain/LangGraph spans, applied before the Langfuse processor
 * exports them. Found by auditing real traces against Langfuse's best-practices page.
 */

const OBSERVATION_TYPE = 'langfuse.observation.type';
const OBSERVATION_OUTPUT = 'langfuse.observation.output';

/** Agent runs: the main agent graph and deepagents' sub-agent. Names are set in @ask-ai/agent. */
export const AGENT_RUN_NAMES = new Set(['ask-ai-agent', 'general-purpose']);

/**
 * Framework steps that carry no decision of their own: graph start, middleware hooks that
 * returned nothing, and their inner lambdas. Each repeats the whole message list as input,
 * so they bloat traces without explaining anything. All are leaves (or parents only of each
 * other), so dropping them leaves no orphaned observations.
 * `ActionRouting.before_agent` is replaced by the `route-modules` retriever, which records
 * the routing decision itself instead of the graph state.
 */
export const NOISE_SPAN_NAMES = new Set([
  '__start__',
  'RunnableLambda',
  'FilesystemMiddleware.before_agent',
  'patchToolCallsMiddleware.before_agent',
  'ActionRouting.before_agent',
  'HumanInTheLoopMiddleware.after_model',
  'todoListMiddleware.after_model',
  'parentNotifierMiddleware.after_agent',
]);

/** Langfuse's default filter (Langfuse + GenAI spans), minus the framework noise above. */
export const shouldExportSpan: ShouldExportSpan = ({ otelSpan }) =>
  isDefaultExportSpan(otelSpan) && !NOISE_SPAN_NAMES.has(otelSpan.name);

/**
 * Runs before the Langfuse processor and fixes two things on ended spans:
 *
 * 1. Agent runs typed `agent`. The callback handler only creates `generation`, `tool` and
 *    plain `span` observations, and sets the type after the span starts, so it is
 *    corrected here on end:
 *      span "ask-ai-agent"    type: span → agent
 *      span "general-purpose" type: span → agent   (a sub-agent run)
 *
 * 2. Tool outputs unwrapped. LangChain records a tool's result as a serialized ToolMessage;
 *    the useful part is its content, which for actions is the JSON result envelope:
 *      {"lc":1,"type":"constructor","id":[…,"ToolMessage"],"kwargs":{"content":"{\"ok\":true,…}",…}}
 *      → {"ok":true,"summary":"3 overdue invoices…","data":{…}}
 */
export class AgentObservationTypeProcessor implements SpanProcessor {
  onStart(_span: Span, _parentContext: Context): void {}

  onEnd(span: ReadableSpan): void {
    // Langfuse's own processor edits attributes in place the same way (masking).
    const attributes = span.attributes as Record<string, unknown>;
    if (AGENT_RUN_NAMES.has(span.name)) attributes[OBSERVATION_TYPE] = 'agent';
    if (attributes[OBSERVATION_TYPE] === 'tool') {
      const content = toolMessageContent(attributes[OBSERVATION_OUTPUT]);
      if (content !== undefined) attributes[OBSERVATION_OUTPUT] = content;
    }
  }

  forceFlush(): Promise<void> {
    return Promise.resolve();
  }
  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}

/** The content string of a serialized ToolMessage, or undefined if the value is something else. */
function toolMessageContent(output: unknown): string | undefined {
  if (typeof output !== 'string' || !output.includes('"ToolMessage"')) return undefined;
  try {
    const parsed = JSON.parse(output) as { id?: string[]; kwargs?: { content?: unknown } };
    const content = parsed.id?.at(-1) === 'ToolMessage' ? parsed.kwargs?.content : undefined;
    return typeof content === 'string' ? content : content === undefined ? undefined : JSON.stringify(content);
  } catch {
    return undefined;
  }
}
