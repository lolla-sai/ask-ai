import { serve } from '@hono/node-server';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 8787);
const { app, registry } = createApp();

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Ask AI API on http://localhost:${info.port}/api (${registry.size} actions loaded)`);
});
