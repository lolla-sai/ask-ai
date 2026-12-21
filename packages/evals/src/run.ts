/**
 * Runs the evals as Langfuse experiments on the datasets stored in Langfuse.
 *
 *   pnpm --filter @ask-ai/evals eval                  # both
 *   pnpm --filter @ask-ai/evals eval --scope routing  # router only: no model calls, seconds
 *   pnpm --filter @ask-ai/evals eval --scope agent    # full agent + LLM judge: slow, costs tokens
 *   pnpm --filter @ask-ai/evals eval --limit 3        # only the first N items of each dataset (a trial run)
 *
 * Each item becomes a trace, each run a dataset run you can compare in Langfuse.
 */
import { parseArgs } from 'node:util';
import { LangfuseClient, type Evaluator, type RunEvaluator } from '@langfuse/client';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { modules } from '@ask-ai/catalog';
import { createRouter } from '@ask-ai/agent';
import { runScenario, type AgentRunOutput } from './agent-task';
import { ROUTING_DATASET, SMOKE_DATASET, type Expectation } from './datasets';
import { createJudge } from './judge';

const { values } = parseArgs({ options: { scope: { type: 'string', default: 'all' }, limit: { type: 'string' } } });
const scope = values.scope;
if (!['routing', 'agent', 'all'].includes(scope)) throw new Error(`--scope must be routing, agent or all (got ${scope})`);
const limit = values.limit ? Number(values.limit) : undefined;

/** The items to run: all of them, or the first --limit. Still recorded as a run of that dataset. */
const itemsOf = <T>(dataset: { items: T[] }) => ({ data: dataset.items.slice(0, limit) });

const otel = new NodeSDK({ spanProcessors: [new LangfuseSpanProcessor()] });
otel.start();
const langfuse = new LangfuseClient();

/** Run-level score: the mean of one item score, shown on the dataset run. */
const mean =
  (name: string): RunEvaluator =>
  async ({ itemResults }) => {
    const scores = itemResults.flatMap((r) => r.evaluations.filter((e) => e.name === name).map((e) => Number(e.value)));
    const value = scores.reduce((a, b) => a + b, 0) / (scores.length || 1);
    return { name: `avg_${name}`, value, comment: `${scores.length} items` };
  };

// ─── Routing: does the router pick every module the request needs? ─────────────────────────
async function routingEvals() {
  const router = createRouter(modules);
  const dataset = await langfuse.dataset.get(ROUTING_DATASET);

  const recall: Evaluator = async ({ output, expectedOutput, metadata }) => {
    const expected: string[] = expectedOutput.modules;
    const missing = expected.filter((m) => !output.modules.includes(m));
    // Chit-chat must not route anything; everything else must route all expected modules.
    const pass = metadata?.kind === 'chit-chat' ? output.modules.length === 0 : missing.length === 0;
    return [
      {
        name: 'routing_recall',
        value: pass ? 1 : 0,
        comment: `picked: ${output.modules.join(', ') || '(none)'}${missing.length ? ` · missing: ${missing.join(', ')}` : ''}`,
      },
      { name: 'modules_picked', value: output.modules.length },
    ];
  };

  return dataset.runExperiment({
    ...itemsOf(dataset),
    name: 'routing',
    description: 'BM25 module router against the expected modules',
    task: async ({ input }) => {
      const decision = router.route(input.text, input.carried);
      return { modules: decision.modules, top: decision.fused.slice(0, 5) };
    },
    evaluators: [recall],
    runEvaluators: [mean('routing_recall')],
  });
}

// ─── Agent: run the scenario, check mandatory actions, then let the judge grade it ─────────
async function agentEvals() {
  const judge = createJudge(langfuse);
  const dataset = await langfuse.dataset.get(SMOKE_DATASET);

  const correctness: Evaluator = async ({ input, output, expectedOutput, metadata }) => {
    const run = output as AgentRunOutput;
    const expected = expectedOutput as Expectation;
    const ran = new Set(run.actions.map((a) => a.action));
    const missed = (expected.calls ?? []).filter((a) => !ran.has(a));
    if (missed.length) {
      return { name: 'correctness', value: 0, comment: `mandatory tool missed: ${missed.join(', ')}` };
    }
    const verdict = await judge(input.turns, run, expected, metadata?.notes);
    return { name: 'correctness', value: verdict.score, comment: verdict.reasoning };
  };

  return dataset.runExperiment({
    ...itemsOf(dataset),
    name: 'smoke-test',
    description: 'Agent end to end on fresh seeded data, graded by mandatory actions + LLM judge',
    task: async ({ input }) => runScenario(input.turns),
    evaluators: [correctness],
    runEvaluators: [mean('correctness')],
    maxConcurrency: 4, // Azure rate limits
  });
}

console.log(`Starting evals (scope: ${scope}${limit ? `, first ${limit} items` : ''})`);
try {
  if (scope !== 'agent') console.log(await (await routingEvals()).format({ includeItemResults: Boolean(limit) }));
  if (scope !== 'routing') console.log(await (await agentEvals()).format({ includeItemResults: Boolean(limit) }));
} finally {
  // Flush scores and traces before exit.
  await langfuse.shutdown();
  await otel.shutdown();
}
