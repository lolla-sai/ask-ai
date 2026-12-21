// Must be the first import: registers the OpenTelemetry/Langfuse tracer before anything creates spans.
import { shutdownTracing } from './instrumentation';
import { serve } from '@hono/node-server';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 8787);
const { app, registry } = createApp();

const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Ask AI API on http://localhost:${info.port}/api (${registry.size} actions loaded)`);
});

// Flush queued traces before exiting; otherwise spans from the last few seconds are lost.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close();
    shutdownTracing().finally(() => process.exit(0));
  });
}
