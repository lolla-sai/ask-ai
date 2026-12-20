# Ask AI

A chat agent that runs actions across 50 business modules (500 actions) from natural language.

This is the **skeleton**: a pnpm + Turborepo monorepo with the action framework, one example module, a Hono API and a Vue app wired end to end. The agent, LLM gateway, database and evals come next. See `docs/architecture.md` once it is added.

## Quick start

Prerequisites: Node.js 22.12 or newer (24 LTS recommended, see `.nvmrc`) and pnpm, which Corepack provides.

```bash
corepack enable          # once per machine; provides the pnpm version pinned in package.json
pnpm install
pnpm dev                 # starts the API and the web app together
```

| What | URL |
| --- | --- |
| Web app (action console) | http://localhost:5173 |
| API | http://localhost:8787/api |

Run the apps on their own with `pnpm dev:api` or `pnpm dev:web`. Check types across every package with `pnpm typecheck`. Build the web app with `pnpm build`.

The API keeps data in memory. Restarting it resets to the seed data, which includes two contacts named Sarah.

## Try the API

```bash
curl localhost:8787/api/health
curl localhost:8787/api/actions

curl -X POST localhost:8787/api/actions/contacts.create \
  -H 'content-type: application/json' \
  -d '{"input":{"firstName":"Sarah","lastName":"Lee","email":"sarah.lee@acme.io"}}'

curl -X POST localhost:8787/api/actions/contacts.search \
  -H 'content-type: application/json' \
  -d '{"input":{"query":"sarah"}}'
```

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Status plus how many modules and actions are loaded |
| `GET /api/actions` | The catalog: every action with a JSON Schema generated from its Zod input |
| `POST /api/actions/:actionId` | Run one action with `{ "input": { … } }` |
| `GET /api/threads/:threadId` | A chat thread's messages, plan (todos) and pending approvals |
| `POST /api/threads/:threadId/messages` | Send `{ "input": { "messages": [...] } }` or resume with `{ "command": { "resume": { "decisions": [...] } } }`; streams the run as SSE |

The agent reads its keys from `apps/api/.env` (`TAVILY_API_KEY`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_DEPLOYMENT_NAME`). Set `AGENT_APPROVE_TOOLS=internet_search` to make the agent ask for approval before those tools run.

Every result uses the same envelope. Success is `{ ok: true, data, summary, affected }`. Failure is `{ ok: false, error: { code, message, retryable } }`, with an HTTP status that matches the code (`VALIDATION` 400, `NOT_FOUND` 404, `CONFLICT` 409, …).

## Repository layout

```text
ask-ai/
├── apps/
│   ├── api/                  # Hono server; the composition root
│   └── web/                  # Vue 3 + Vite action console
└── packages/
    ├── contracts/            # Zod schemas shared by API and web (DTOs, result envelope)
    ├── action-kit/           # defineAction / defineModule, registry, results, context, store
    └── catalog/              # business modules
        └── src/modules/contacts/
            ├── entity.ts     # Zod schema of the stored record + typed collection
            ├── actions/      # one file per action
            ├── seed.ts       # demo data
            └── index.ts      # defineModule(...)
```

The packages are internal and export TypeScript source directly, so there is no build step between them.

## How a request flows

```text
Vue app ──POST /api/actions/contacts.create──▶ Hono API (apps/api)
                                                   │ registry.invoke(id, input, ctx)
                                                   ▼
                                         action-kit registry
                                         1. find the action
                                         2. validate input with its Zod schema
                                         3. run the handler with ctx (store, clock, ids, actor)
                                         4. validate output against its Zod schema
                                                   │
                                                   ▼
                                 catalog/modules/contacts/actions/create-contact.ts
```

Later, the agent's executor calls the same `registry.invoke`, so every action behaves the same whether a person or the agent runs it.

## Adding a module

1. Create `packages/catalog/src/modules/<module>/` with `entity.ts`, `actions/*.ts` and `index.ts`, using `contacts` as the template.
2. Define each action with `defineAction({ id, ref, title, description, kind, input, output, example, handler })`:
    - ids look like `<module>.<verb>`;
    - refs follow the assignment catalog (`M06.A01`).
3. Add the module to the `modules` array in `packages/catalog/src/index.ts`.

The API, the catalog endpoint and the web app pick it up with no other changes. At startup, `createRegistry` rejects duplicate ids, wrong prefixes and malformed refs. Pass `{ actionsPerModule: 10 }` once modules are complete.

## Not here yet (by design)

- **Agent:** LangGraph graph and the framework-free engine (planner, executor, policy, memory).
- **LLM gateway:** models, caching, cost tracking, record/replay.
- **Database:** `packages/db` with SQLite + Drizzle. It replaces the temporary in-memory store behind the same `EntityStore` interface.
- **The rest:** tool retrieval index, chat UI, streaming events, evals, and `AGENTS.md`.
