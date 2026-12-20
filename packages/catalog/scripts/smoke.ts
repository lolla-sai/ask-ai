/**
 * Smoke test: every action runs its `example` input against freshly seeded data
 * and must succeed. Run with `pnpm --filter @ask-ai/catalog smoke`.
 * Pass module ids to limit the run: `pnpm --filter @ask-ai/catalog smoke leads tasks`.
 */
import { createMemoryStore, createRegistry, createSequentialIds, fixedClock, type ServiceContext } from '@ask-ai/action-kit';
import { modules } from '../src/index';

const only = new Set(process.argv.slice(2));
const registry = createRegistry(modules, { actionsPerModule: only.size ? undefined : 10 });

function freshContext(): ServiceContext {
  const ctx: ServiceContext = {
    store: createMemoryStore(),
    ids: createSequentialIds(),
    clock: fixedClock('2026-12-20T15:00:00.000Z'),
    actor: { id: 'usr_0001', role: 'admin' },
  };
  registry.seed(ctx);
  return ctx;
}

let failed = 0;
let passed = 0;
for (const module of registry.modules) {
  if (only.size && !only.has(module.id)) continue;
  for (const action of module.actions) {
    const result = await registry.invoke(action.id, action.example ?? {}, freshContext());
    if (result.ok) {
      passed++;
      if (process.env.VERBOSE) console.log(`  ok   ${action.ref} ${action.id}: ${result.summary}`);
    } else {
      failed++;
      console.log(`  FAIL ${action.ref} ${action.id}: ${result.error.code} ${result.error.message}`, result.error.details ? JSON.stringify(result.error.details) : '');
    }
  }
}
console.log(`\n${passed} passed, ${failed} failed, ${registry.modules.length} modules, ${registry.size} actions`);
process.exit(failed ? 1 : 0);
