# Ask AI

A chat agent that operates a small-business CRM in natural language. It covers **50 modules and 500 actions**, all with working handlers over stateful synthetic data. It understands direct, indirect, multi-step, conditional and follow-up requests. It asks when something essential is missing, pauses for approval before anything risky, and says plainly when it can't do something.

```text
Vue chat (shadcn-vue AI Elements) ──SSE──▶ Hono API ──▶ deep agent (LangGraph) ──▶ action registry ──▶ 50 modules
                                                         │  routing: ~5 of 50 modules per turn
                                                         └─ Langfuse: traces, datasets, experiments
```

## Contents

- [Quick start](#quick-start)
- [Architecture](#architecture)
- [Agent design](#agent-design)
- [Module catalog and action registration](#module-catalog-and-action-registration)
- [Tool selection: 500 actions without 500 tools](#tool-selection-500-actions-without-500-tools)
- [Context management and execution](#context-management-and-execution)
- [What is real and what is mocked](#what-is-real-and-what-is-mocked)
- [Evaluation](#evaluation)
- [Latency, cost and quality](#latency-cost-and-quality)
- [Tracing](#tracing)
- [Known limitations](#known-limitations)
- [Scaling beyond 500 actions](#scaling-beyond-500-actions)

## Quick start

Prerequisites: Node.js 22.12 or newer (24 recommended, see `.nvmrc`), pnpm through Corepack, and an Azure OpenAI deployment.

```bash
corepack enable
pnpm install
cp apps/api/.env.example apps/api/.env      # then fill in the Azure (and optionally Langfuse) values
pnpm dev                                    # API on :8787, web app on :5173
```

Open http://localhost:5173 and ask something like *"Which invoices are overdue?"*.

| Variable | Needed for | Notes |
|---|---|---|
| `AZURE_OPENAI_API_KEY` | agent | |
| `AZURE_OPENAI_ENDPOINT` | agent | Resource root, e.g. `https://<resource>.services.ai.azure.com/`. The agent calls `<endpoint>/openai/v1` (Responses API). |
| `AZURE_OPENAI_API_DEPLOYMENT_NAME` | agent | Developed and evaluated on `gpt-6.1-terra` |
| `AZURE_OPENAI_REASONING_EFFORT` | optional | `none` / `low` / `medium` (default) / `high` |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` | tracing, evals | Tracing stays off until both keys are set |
| `JUDGE_DEPLOYMENT` | evals | A cheaper deployment for the LLM judge (we use `gpt-5.4-nano`) |

**Reset and seed.** Data lives in memory. Restarting the API (`pnpm dev:api`) wipes it and re-seeds it. Seed dates are relative to the clock, so "yesterday" and "last week" always find data. Tests and evals use a fixed clock instead (`fixedClock`), so their results are reproducible.

Other commands:

```bash
pnpm typecheck                                        # every package
pnpm --filter @ask-ai/catalog smoke                   # run all 500 handlers on fresh seed data
pnpm --filter @ask-ai/agent route "<request>"         # show every routing stage for one request
pnpm --filter @ask-ai/agent measure                   # tokens per model call: routed vs all tools
pnpm eval [--scope routing|agent] [--limit N]         # Langfuse experiments (see Evaluation)
```

The HTTP API also exposes the catalog directly, which is handy for testing a handler without the agent:

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Status and the number of modules and actions loaded |
| `GET /api/actions` | The catalog: every action with a JSON Schema generated from its Zod input |
| `POST /api/actions/:actionId` | Run one action with `{ "input": { … } }` |
| `GET /api/threads/:threadId` | A thread's messages, plan (todos) and pending approvals |
| `POST /api/threads/:threadId/messages` | Send `{ input: { messages } }` or resume with `{ command: { resume: { decisions } } }`. Streams the run as SSE. |

## Architecture

```text
ask-ai/
├── apps/
│   ├── api/          Hono server, the composition root: registry + store + agent + threads + tracing
│   └── web/          Vue 3 + Vite chat built from shadcn-vue AI Elements (messages, plan, tool calls, approvals)
└── packages/
    ├── contracts/    Zod schemas shared by API and web (DTOs, result envelope)
    ├── action-kit/   defineAction / defineModule, registry, result envelope, context (store, clock, ids, actor)
    ├── catalog/      the 50 business modules: entity, seed, 10 actions each
    ├── agent/        createAskAgent: deep agent, routing middleware, action tools, prompt
    └── evals/        runs the Langfuse datasets as experiments (routing + agent end to end)
```

The packages export TypeScript source directly, so there is no build step between them. The dependencies point one way: `catalog → action-kit ← agent ← api`. The agent never imports a module, and modules never import the agent.

A request, end to end:

```text
1. web      POST /threads/:id/messages, streamed back over SSE (LangGraph stream format)
2. api      traceTurn() opens a Langfuse trace; the agent runs on the thread's checkpoint
3. agent    routing middleware picks the modules for this message → the model sees only their tools
4. model    plans (write_todos), calls actions; risky ones pause → web shows an approval card
5. tool     registry.invoke(actionId, input, ctx): Zod-validate input → handler → Zod-validate output
6. answer   a short reply grounded in the tool results; the plan, each tool call and its result stream live
```

People and the agent run actions through the same `registry.invoke`. An action therefore behaves identically from the HTTP API, the agent and the evals.

## Agent design

The agent is a **LangGraph deep agent** (`deepagents`), built by `createAskAgent` in `packages/agent/src/index.ts`:

- **Tools.** Every action is a tool named `module__action`, generated from its Zod schema. There are 500 of them, plus `write_todos` (the plan), `task` (sub-agents) and `find_actions` (the routing fallback).
- **Planning and progress.** For anything that needs more than two actions, the prompt asks for one sentence of intent, then `write_todos` together with the first reads, all in the same response. The user sees a plan and live progress within one model call; a spinner alone doesn't count as progress.
- **Sub-agents.** A `general-purpose` sub-agent has the same tools and the same routing. It takes a self-contained piece of a larger job in its own context, for example one item of a batch.
- **Approvals (human in the loop).** Each action declares a `risk`. Every `destructive` action (archive, delete, void, cancel) and every `external` one (send, publish, charge) pauses for approval through LangGraph `interrupt`. The approval rules are derived from the catalog, not kept as a hand-written list. The web app shows one approval card per pause, with approve and reject.
- **Clarify, don't guess.** Actions take ids, not names. Lookups by name (`contacts.search`, `companies.search`, `users.list`) are always available. The prompt says to ask one focused question when a required value can't be looked up, and to change nothing before asking.
- **Honest failures.** A failed action returns `{ ok: false, error: { code, message } }`. The prompt tells the model to fix a `VALIDATION` error once, and otherwise to report failures plainly. Results are compacted before the model sees them (see below), but errors are never trimmed.
- **Model.** Azure OpenAI `gpt-6.1-terra` through the v1 Responses API with `medium` reasoning. This model only accepts tools together with reasoning on the Responses API; on `/chat/completions` reasoning would have to be off. The judge in the evals uses `gpt-5.4-nano`.

We chose a deep agent over a plain ReAct loop (`createAgent`) for its built-in planning, sub-agents and middleware hooks. Routing, the date and approvals are all middleware. If the evals show the planning overhead doesn't pay off for simple requests, `createAgent` with the same middleware is a small swap.

## Module catalog and action registration

The 50 modules cover:
- **CRM:** contacts, companies, leads, opportunities, pipelines, tasks, notes, tags, smart lists, custom fields.
- **Messaging:** conversations, SMS, email, templates, campaigns.
- **Automation:** workflows, triggers, forms, surveys.
- **Scheduling:** calendars, appointments, availability, booking pages, events.
- **Commerce:** products, prices, quotes, invoices, payments, subscriptions, coupons, orders, refunds, tax rules.
- **Sites:** websites, funnels, landing pages, blogs, media.
- **Learning:** courses, lessons, enrollments, communities, memberships.
- **Reputation:** reviews, listings.
- **Ops:** tickets, users, teams, reports.

Each module has 10 actions, and `ref`s follow the assignment catalog (`M01.A01` …). `GET /api/actions` lists them all with JSON Schemas.

A module is a folder:

```text
packages/catalog/src/modules/contacts/
├── entity.ts     Zod schema of the stored record + a typed collection accessor (contactsOf(ctx))
├── actions/      one file per action
├── seed.ts       synthetic data, relative to ctx.clock
└── index.ts      defineModule({ id, name, description, actions, seed })
```

An action:

```ts
export const createContact = defineAction({
  id: 'contacts.create',                // <module>.<verb>
  ref: 'M01.A01',
  title: 'Create contact',
  description: 'Create a new person record … Not for prospects (use leads.create) or businesses (use companies.create).',
  kind: 'create',                       // read | create | update | delete | transition | link | draft | external
  risk: { destructive: false, external: false },   // drives approvals
  input: z.object({ firstName: z.string().min(1), email: z.email().optional(), … }),
  output: contactSchema,
  example: { firstName: 'Sarah', lastName: 'Lee', email: 'sarah.lee@acme.io' },  // used by the smoke test
  async handler(input, ctx) {           // ctx: store, clock, ids, actor, call(otherAction)
    if (duplicateEmail) throw new ActionError('CONFLICT', `A contact with ${email} already exists`);
    …
    return ok(contact, `Created contact ${fullName(contact)}`);
  },
});
```

- **Descriptions do the disambiguation.** Overlapping actions ("create a contact" vs "create a lead") say when *not* to use them. The router and the model both read those descriptions.
- **Cross-module work goes through the registry.** A handler calls `ctx.call('payments.record', …)`, which gets the same validation as any other call. No module imports another.
- **Handlers enforce real business rules,** so they can fail meaningfully. Examples: voiding a paid invoice, refunding more than the refundable balance, a used-up coupon, SMS to a contact who opted out, deleting a tag that's still in use.
- **The registry checks the catalog at startup.** It rejects duplicate ids, ids that don't match their module, malformed refs, and (with `actionsPerModule: 10`) modules without exactly 10 actions.

**Adding a module** takes three steps: create the folder (copy `contacts`), define its actions, and add it to the `modules` array in `packages/catalog/src/index.ts`. The API, the agent tools, routing, approvals and the catalog endpoint all pick it up with no other change.

## Tool selection: 500 actions without 500 tools

All 500 actions are registered as tools, but each model call only receives the tools of the modules relevant to the current message. Binding every tool costs about 59k tokens of definitions per call. A routed call sends about 8.5k tokens of prompt and tools, which is **14%** of that (`pnpm --filter @ask-ai/agent measure`).

```text
user message ─► 1. retrieve & rank  BM25 over two views of the catalog (per action, per module) → two ranked module lists
             ─► 2. fuse             weighted sum of max-normalised scores (actions 0.6, modules 0.4) → one 0…1 ranking
             ─► 3. pick             modules used last turn + top new modules above the cut (≤ 4 new, ≤ 5 total)
             ─► model call with: core tools + 3 pinned lookups + the picked modules' ~10 tools each
```

- **Local and deterministic.** Routing makes no model call and no network request, and takes about 0.2 ms per message. Every stage is documented with worked examples in `packages/agent/src/routing/`.
- **Recall-oriented.** A missing module is expensive, while an extra module costs about 1k tokens. Routing picks about 3.2 modules per request, and its recall is 98% on the routing dataset (see Evaluation).
- **Fallback.** When routing misses, the model calls `find_actions` with a module id from the directory in its system prompt (about 15 tokens per module) or a short query. Those modules are added from the next model call on.
- **Follow-ups.** "Make those due tomorrow" carries over the modules whose actions ran on the previous turn.
- **Cache-friendly.** The system prompt is identical on every call. Tools are sent in a stable order within a turn, and the date line goes at the very end, so the provider's prompt cache keeps hitting.
- **No embeddings yet.** At 500 well-described actions, BM25 with domain synonyms reaches 98% recall at 0.2 ms with no extra infrastructure. Embeddings are the next step if recall drops as the catalog grows (see Scaling).

## Context management and execution

| Concern | How |
|---|---|
| Conversation memory | One LangGraph thread per chat; every step is checkpointed (`MemorySaver`), so follow-ups see earlier turns and their tool results |
| Selected entities and filters | Kept as tool results in the thread. "Only the Facebook ones" reuses the leads already found instead of searching again |
| Tool results | `compactResult` caps arrays at 20 items and says how many were cut, so the model never takes a page for the whole set. Errors pass through untouched |
| Task progress | `write_todos` plan in state, streamed to the UI as a plan/trace view |
| Large jobs | Sub-agents work in their own context and return a short report |
| Dates | A middleware appends "Today is Monday, 2026-12-21 (UTC)" from the same clock the actions use |
| Execution order | Independent reads run in parallel in one model response. Risky writes are batched so the user approves once |
| Approvals | Interrupt → approval card → `Command({ resume: { decisions } })`. A rejected action never runs, and the model is told it was declined |

## What is real and what is mocked

| Real | Mocked or synthetic |
|---|---|
| The agent, LLM calls (Azure OpenAI), routing, approvals, streaming UI | The business data: an in-memory store seeded with synthetic records |
| All 500 handlers: validation, business rules, state changes, cross-module calls | External side effects. "Send email", "publish", "charge" only change records (status, sent time) and contact no real provider |
| Langfuse tracing, datasets, experiments, LLM judge | Auth: a single admin user (`usr_0001`) |
| The Zod input and output contracts, the HTTP API | Persistence: data and threads reset when the API restarts |

## Evaluation

There are three layers:

| Layer | What | Command |
|---|---|---|
| Handler smoke test | Every one of the 500 actions runs its `example` input on fresh seed data and must succeed | `pnpm --filter @ask-ai/catalog smoke` → **500/500** |
| Routing | 64 requests (48 tuning, 16 held out), each with the modules a correct run needs | `pnpm eval --scope routing` |
| Agent end to end | 100 scenarios covering all 50 modules | `pnpm eval --scope agent` |

**The scenarios.** All 100 run against a fresh seed at a fixed clock (Monday 2026-12-21 15:00 UTC):

| Category | Count | Examples |
|---|---|---|
| direct | 26 | create a contact, overdue invoices, stock left of medium T-shirts |
| indirect | 17 | "Who is still waiting on us?", "Is anyone unhappy with us online?" |
| multi-step | 26 | the brief's complex example verbatim; quote → invoice → issue; a full rundown of everything open with one customer |
| conditional | 3 | the brief's reminder example verbatim; "resume Ben's subscription only if he owes nothing" |
| follow-up | 7 | the brief's "only Facebook leads, due tomorrow"; approve and reject turns |
| ambiguous | 6 | "Send Sarah a reminder" (there are two Sarahs), "Cancel the subscription", a demo that's already booked |
| unsupported | 8 | weather, Instagram posting, charging a card, payroll, Salesforce sync |
| failure | 7 | used-up coupon, refund above the balance, voiding a paid invoice, SMS to someone who opted out |

Each item is a set of user turns as input. The expected output says which actions must run (`calls`), which must not (`noCalls`), which must pause for approval (`pauses`), whether the run is read-only or must ask a question, the data afterwards, and what the answer must say. Every expected answer was checked against the real handlers before it was written down.

**How an item is scored** (`packages/evals`):
1. Build a fresh registry and store, seed it at the fixed clock, and start a new agent thread.
2. Play the turns. `{ approve }` and `{ reject }` answer the pending approval.
3. Record every action that actually runs, at the registry, so sub-agent calls are included.
4. If any action in `expect.calls` never ran, score **0**: "mandatory tool missed".
5. Otherwise an LLM judge (`gpt-5.4-nano`, prompt `smoke-test-judge` in Langfuse) grades the run from 0 to 1 against the expectation, with written reasoning. It sees the turns, the actions run and their results, the pauses and the replies.

**Where the data lives.** The datasets (`routing-evals`, `smoke-test`) and the judge prompt are kept in Langfuse. `pnpm eval` pulls them and runs them as Langfuse experiments. Each item becomes a trace with its score and the judge's reasoning, so runs can be compared side by side. `--limit N` runs only the first N items, as a trial before a full run.

```bash
cp apps/api/.env packages/evals/.env    # same Azure + Langfuse keys; add JUDGE_DEPLOYMENT
pnpm eval --limit 3                     # trial
pnpm eval                               # routing (seconds) + agent (100 scenarios, ~15 min, 4 at a time)
```

## Latency, cost and quality

**Results so far** (2026-12-22, `gpt-6.1-terra` at medium reasoning, judge `gpt-5.4-nano`):

| Metric | Result |
|---|---|
| Handler smoke test | 500 / 500 pass |
| Routing recall | 98.4% (63 / 64), with 3.2 modules picked per request on average |
| Agent end to end, mean correctness | **0.735** over 100 scenarios |
| Tokens per model call (routed vs all 500 tools) | about 8.5k vs about 59k, so 86% less prompt per call |
| Routing time | about 0.2 ms per message, with no model call |
| Single direct request (one action), wall clock | about 4–6 s end to end |

**Failures the evals found (not yet fixed):**
- **Forcing a blocked delete:** asked to delete a tag that's in use, the agent removed it from the record to force the delete. `tags.remove` should require approval.
- **Missed obvious lookups:** "Approve Sarah Chen's refund" searched only *approved* refunds, so it missed the pending one.
- **False "nothing found":** "Hand Sarah's deal to Olivia" reported that no deals exist instead of asking which Sarah.
- **Judge too strict:** it sometimes marks a correct refusal or correct extra details as wrong. It needs a few hand-labelled runs to calibrate it.

**Trade-offs:**
- **Routing vs all tools.** Routing cuts about 86% of prompt tokens per call. Fewer tools to choose from also helps the model pick the right one. The cost is a recall risk (1.6% of routing cases miss a module), which `find_actions` covers at the price of one extra model call.
- **Medium reasoning.** This was a quality choice, and it adds latency on every call. `AZURE_OPENAI_REASONING_EFFORT=low` is the knob to try for direct requests.
- **Deep agent planning.** The plan gives a useful first response early on complex tasks. Direct requests skip it by prompt rule.
- **Judge model.** The judge runs on a small model to keep eval cost down, at the price of the leniency or strictness noted above.

**Not measured yet.** These are needed for the benchmark report the brief asks for:
- **Latency:** p50/p95 time to first useful response and end to end, split by direct vs complex. Langfuse already records per-trace latency, so this is a report over the eval run.
- **Cost:** tokens, model calls and cost per request and per successful task. Langfuse records usage per generation, but the pricing for `gpt-6.1-terra` still has to be entered in Langfuse.
- **Baseline:** the same 100 scenarios run with routing off (all 500 tools), for the side-by-side comparison.
- **Targets:** performance targets have to be stated before that benchmark run.

## Tracing

Each chat turn is one Langfuse trace, and the turns of a conversation are grouped into one session keyed by the thread id.

```text
agent "chat-turn"            input: the user's message · output: the reply, or the actions awaiting approval
├─ retriever "route-modules" the routing decision: text, carried modules, fused scores, picked modules
└─ agent "ask-ai-agent"      the LangGraph run
   ├─ generation …           model, tokens, cost, the exact tools bound on that call
   ├─ tool "invoices__…"     action input and its JSON result
   └─ tool "task" › agent "general-purpose"   a sub-agent run, with its own generations and tools
```

- An approval resume becomes its own `approval-resume` trace in the same session.
- Customer emails, phone numbers and keys are masked before export.
- LangGraph's internal no-op steps are filtered out.
- The setup follows the Langfuse agent skill (`.claude/skills/langfuse`).

## Known limitations

- **No persistence.** Data and threads are in memory and reset on restart. The store sits behind an `EntityStore` interface, so SQLite or Postgres could replace it without touching any handler. The checkpointer can become `PostgresSaver` the same way.
- **No scheduler.** "Remind me next week" can only create a task or a scheduled send. There is no background job that comes back to the conversation.
- **Single user.** There is no auth or permissions beyond the actor on the context.
- **Simulated side effects.** No email, SMS or payment provider is called.
- **Judge not yet calibrated.** Scores are a first signal, not ground truth, until checked against hand-labelled runs.
- **The benchmark report is incomplete:** latency percentiles, cost and the baseline are listed above.

## Scaling beyond 500 actions

- **Hierarchical routing.** Route to a domain first (commerce, messaging …), then to modules within it. That keeps each BM25 index small and the module directory in the prompt short.
- **Hybrid retrieval.** Add an embedding view as a third ranked list in the same fusion step. The fusion already takes any number of lists, so that is a one-line change to the weights.
- **Learned routing.** Log which modules each successful run actually used, and use those logs to re-weight synonyms or train a small classifier.
- **Lazy tool schemas.** Bind only action names and one-line descriptions, and load full schemas on first use. That way tool tokens grow with the actions used, not the catalog size.
- **Catalog as data.** Modules are already self-registering, so a tenant-specific catalog (installed apps, custom objects) is a different `modules` array per tenant with its own index.
