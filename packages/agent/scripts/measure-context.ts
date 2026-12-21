/**
 * Measures what each model call actually receives, using the real agent graph
 * (deepagents + routing middleware + real action tools against seeded data) and a
 * scripted fake model in place of the LLM. No network, no cost, deterministic.
 *
 *   pnpm --filter @ask-ai/agent measure
 *
 * For every model call it records the bound tool names and counts tokens of their
 * OpenAI function definitions (o200k tokenizer), and compares with binding all tools.
 */
import { AIMessage } from '@langchain/core/messages';
import { fakeModel } from '@langchain/core/testing';
import { convertToOpenAITool } from '@langchain/core/utils/function_calling';
import { getEncoding } from 'js-tiktoken';
import { createMemoryStore, createRegistry, createSequentialIds, fixedClock, type ServiceContext } from '@ask-ai/action-kit';
import { modules } from '@ask-ai/catalog';
import { createAskAgent } from '../src/index';
import { createActionTools } from '../src/tools/action-tools';

const enc = getEncoding('o200k_base');
const tokens = (value: unknown) => enc.encode(typeof value === 'string' ? value : JSON.stringify(value)).length;
const toolTokens = (tools: unknown[]) => tools.reduce<number>((sum, t) => sum + tokens(convertToOpenAITool(t as never)), 0);

const registry = createRegistry(modules, { actionsPerModule: 10 });
const store = createMemoryStore();
const ctx: ServiceContext = {
  store,
  ids: createSequentialIds(),
  clock: fixedClock('2026-12-20T15:00:00.000Z'),
  actor: { id: 'usr_0001', role: 'admin' },
};
registry.seed(ctx);

type Step = { tools: { name: string; args: Record<string, unknown> }[] } | { text: string };
interface Scenario {
  name: string;
  turns: { user: string; steps: Step[] }[];
}

const SCENARIOS: Scenario[] = [
  {
    name: 'direct: create a contact',
    turns: [
      {
        user: 'Create a contact named Sarah Lee with email sarah.lee@acme.io',
        steps: [{ tools: [{ name: 'contacts__create', args: { firstName: 'Sarah', lastName: 'Lee', email: 'sarah.lee@acme.io' } }] }, { text: 'Created Sarah Lee.' }],
      },
    ],
  },
  {
    name: 'complex: overdue invoices not reminded this week',
    turns: [
      {
        user: "Which customers with an overdue invoice haven't been reminded this week?",
        steps: [
          { tools: [{ name: 'invoices__listOverdue', args: { notRemindedWithinDays: 7 } }] },
          { text: 'Three invoices: INV-0004, INV-0002, INV-0003.' },
        ],
      },
    ],
  },
  {
    name: 'routing miss → find_actions',
    turns: [
      {
        user: 'Start emailing new sign-ups automatically when they fill in the contact form',
        steps: [
          { tools: [{ name: 'find_actions', args: { modules: ['workflows'] } }] },
          { tools: [{ name: 'workflows__search', args: {} }] },
          { text: 'Here are your workflows…' },
        ],
      },
    ],
  },
  {
    name: 'follow-up carries the previous turn',
    turns: [
      {
        user: 'Create a follow-up task for Marcus to call him back',
        steps: [{ tools: [{ name: 'tasks__search', args: {} }] }, { text: 'Done.' }],
      },
      {
        user: 'Make those due tomorrow instead',
        steps: [{ text: 'Which task should I change?' }],
      },
    ],
  },
  { name: 'chit-chat', turns: [{ user: 'Thanks!', steps: [{ text: "You're welcome." }] }] },
];

// Baseline: what binding every tool on every call would cost.
const allActionTools = createActionTools(registry, () => ctx);
const allActionTokens = toolTokens(allActionTools);

console.log(`catalog: ${registry.size} actions = ${allActionTokens.toLocaleString()} tokens of tool definitions\n`);
console.log('scenario / call                               tools  tool tok  prompt tok  total     vs all tools');

for (const scenario of SCENARIOS) {
  const model = fakeModel();
  const bound: unknown[][] = [];
  // Record the tools bound on each call (bindTools runs after the routing middleware filters them).
  const bindTools = model.bindTools.bind(model);
  model.bindTools = ((tools: unknown[], kwargs?: unknown) => {
    bound.push(tools);
    return bindTools(tools as never, kwargs as never);
  }) as typeof model.bindTools;

  for (const turn of scenario.turns) {
    for (const step of turn.steps) {
      if ('text' in step) model.respond(new AIMessage(step.text));
      else model.respondWithTools(step.tools);
    }
  }

  const agent = createAskAgent({ registry, contextFor: () => ctx, model });
  const config = { configurable: { thread_id: scenario.name } };
  console.log(`\n${scenario.name}`);

  let call = 0;
  for (const turn of scenario.turns) {
    await agent.invoke({ messages: [{ role: 'user', content: turn.user }] }, config);
  }
  for (const [i, tools] of bound.entries()) {
    const messages = model.calls[i]?.messages ?? [];
    const system = messages.find((m) => m.getType() === 'system');
    const promptTokens = system ? tokens(system.content) : 0;
    const tTok = toolTokens(tools);
    // Everything except tools is the same in both setups, so the saving is purely tool definitions.
    const coreTokens = tTok - toolTokens(tools.filter((t) => (t as { name: string }).name.includes('__')));
    const allTotal = promptTokens + coreTokens + allActionTokens;
    const total = promptTokens + tTok;
    const actionNames = tools.map((t) => (t as { name: string }).name).filter((n) => n.includes('__'));
    const modulesSeen = [...new Set(actionNames.map((n) => n.split('__')[0]))].join(', ');
    call += 1;
    console.log(
      `  call ${call}  ${String(tools.length).padStart(36)}  ${String(tTok).padStart(8)}  ${String(promptTokens).padStart(10)}  ${String(total).padStart(6)}   ${allTotal.toLocaleString().padStart(7)} (${Math.round((100 * total) / allTotal)}%)`,
    );
    console.log(`          modules: ${modulesSeen || '(none)'}`);
  }
}

// Fixed overhead per call: system prompt + non-action tools (deepagents' file tools, task, write_todos, find_actions).
console.log('\nnotes: "prompt tok" is the system prompt (incl. module directory). Messages and tool results are excluded;');
console.log('they are the same with or without routing. "vs all tools" binds all 500 actions instead of the routed ones.');
