// Types only: the web app shares the API's contracts without bundling Zod.
import type { ActionSummary, HealthResponse, InvokeActionResponse } from '@ask-ai/contracts';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return (await res.json()) as T;
}

export const api = {
  health: () => getJson<HealthResponse>('/api/health'),

  actions: () => getJson<ActionSummary[]>('/api/actions'),

  /** Error results (4xx) still carry a typed body, so we return it instead of throwing. */
  async invoke(actionId: string, input: unknown): Promise<InvokeActionResponse> {
    const res = await fetch(`/api/actions/${encodeURIComponent(actionId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input }),
    });
    return (await res.json()) as InvokeActionResponse;
  },
};
