import { Hono } from 'hono';
import { logger } from 'hono/logger';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  createMemoryStore,
  createRegistry,
  createSequentialIds,
  systemClock,
  type ServiceContext,
} from '@ask-ai/action-kit';
import { modules } from '@ask-ai/catalog';
import { createResearchAgent } from '@ask-ai/agent';
import { createThreadRoutes } from './threads';
import {
  invokeActionRequestSchema,
  type ErrorCode,
  type HealthResponse,
  type InvokeActionResponse,
} from '@ask-ai/contracts';

const STATUS_BY_CODE: Record<ErrorCode, ContentfulStatusCode> = {
  VALIDATION: 400,
  NOT_FOUND: 404,
  AMBIGUOUS: 409,
  CONFLICT: 409,
  PRECONDITION_FAILED: 422,
  PERMISSION_DENIED: 403,
  RATE_LIMITED: 429,
  EXTERNAL_FAILURE: 502,
  TIMEOUT: 504,
  INTERNAL: 500,
};

/**
 * Composition root: the only place that knows about the catalog,
 * the store and the HTTP layer at the same time.
 */
export function createApp() {
  const registry = createRegistry(modules);
  const store = createMemoryStore();
  const ids = createSequentialIds();
  const contextFor = (): ServiceContext => ({
    store,
    ids,
    clock: systemClock,
    actor: { id: 'usr_0001', role: 'admin' },
  });

  registry.seed(contextFor());

  const app = new Hono().basePath('/api');
  app.use(logger());

  app.get('/health', (c) =>
    c.json<HealthResponse>({
      status: 'ok',
      modules: registry.modules.length,
      actions: registry.size,
      time: new Date().toISOString(),
    }),
  );

  /** The catalog: every registered action with its generated JSON Schema. */
  app.get('/actions', (c) => c.json(registry.list()));

  /** Run one action directly. Later the agent's executor calls registry.invoke the same way. */
  app.post('/actions/:actionId', async (c) => {
    const actionId = c.req.param('actionId');
    const body = invokeActionRequestSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) {
      return c.json({ error: 'Body must be JSON like { "input": { … } }' }, 400);
    }

    const started = performance.now();
    const result = await registry.invoke(actionId, body.data.input, contextFor());
    const response: InvokeActionResponse = {
      actionId,
      durationMs: Math.round((performance.now() - started) * 100) / 100,
      result,
    };
    return c.json(response, result.ok ? 200 : STATUS_BY_CODE[result.error.code]);
  });

  /** Chat with the agent. Set AGENT_APPROVE_TOOLS=tool_a,tool_b to require approval for those tools. */
  const agent = createResearchAgent({
    approveTools: (process.env.AGENT_APPROVE_TOOLS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  });
  app.route('/', createThreadRoutes(agent));

  return { app, registry };
}
