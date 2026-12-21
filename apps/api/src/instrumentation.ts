import { NodeSDK } from '@opentelemetry/sdk-node';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { AgentObservationTypeProcessor, shouldExportSpan } from './tracing/agent-spans';
import { maskSensitive } from './tracing/mask';

/**
 * Langfuse tracing setup (OpenTelemetry). Import this module first in the entry point,
 * before anything that creates spans, so the tracer provider is registered in time.
 *
 * Tracing is on only when both LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set, so
 * the app runs unchanged without them. Other settings are read from the environment by
 * the Langfuse SDK:
 *   LANGFUSE_BASE_URL             region or self-hosted URL (default https://cloud.langfuse.com, EU)
 *   LANGFUSE_TRACING_ENVIRONMENT  e.g. development / staging / production
 *   LANGFUSE_RELEASE              app version, to compare traces across deploys
 *   LANGFUSE_SAMPLE_RATE          0…1, share of traces to keep
 *   LANGFUSE_LOG_LEVEL            DEBUG to see what the SDK exports or drops
 * And by this app:
 *   LANGFUSE_MASK_PII             "false" to send emails and phone numbers unmasked (default: masked)
 */

export const tracingEnabled = Boolean(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY);

let sdk: NodeSDK | undefined;

if (tracingEnabled) {
  sdk = new NodeSDK({
    spanProcessors: [
      // Runs first: types agent runs as `agent` and unwraps tool outputs before export.
      new AgentObservationTypeProcessor(),
      new LangfuseSpanProcessor({
        // Langfuse's default filter (Langfuse + GenAI spans, so no HTTP noise) minus
        // LangGraph's internal no-op steps. See tracing/agent-spans.ts.
        shouldExportSpan,
        mask: process.env.LANGFUSE_MASK_PII === 'false' ? undefined : maskSensitive,
      }),
    ],
  });
  sdk.start();
  console.log(`Langfuse tracing on (${process.env.LANGFUSE_BASE_URL ?? 'https://cloud.langfuse.com'})`);
}

/** Flushes queued spans. Call on shutdown, or spans from the last seconds are lost. */
export async function shutdownTracing() {
  await sdk?.shutdown();
}
