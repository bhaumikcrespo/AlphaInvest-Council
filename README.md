# Alpha Invest Council

Alpha Invest Council is a TypeScript monorepo for an LLM council trading research platform. It evaluates market symbols through a 9-phase research pipeline, persists the evaluation results, and exposes a React terminal-style UI for reviewing decisions, phase output, transcripts, settings, and knowledge graph data.

## Architecture

- `artifacts/trading-platform`: Vite, React, Tailwind, Wouter, and React Query frontend.
- `artifacts/api-server`: Express API server mounted under `/api`.
- `lib/db`: Drizzle ORM schema and database connection.
- `lib/api-spec`: OpenAPI contract for the API.
- `lib/api-client-react`: generated React Query client.
- `lib/api-zod`: generated API validation schemas.
- `scripts`: workspace scripts and generators.

The backend supports both mock evaluations for local testing and live LLM evaluations through OpenAI, OpenRouter, OpenAI-compatible APIs, Anthropic, or Gemini.

## Database

Use PostgreSQL. The existing schema uses PostgreSQL-specific features such as enums and `jsonb`, so MySQL would require a schema and ORM migration.

The local database stores its files in `./.data/postgres`, which is ignored by git.

Tables managed by the current Drizzle schema:

- `pipeline_configs`
- `symbol_evaluations`
- `phase_evaluations`
- `model_runs`
- `knowledge_nodes`
- `knowledge_edges`

## Prerequisites

- Node.js 20 or newer
- pnpm
- Docker Desktop or a compatible Docker Compose runtime

## Local Setup

Install dependencies:

```sh
pnpm install
```

Create a local environment file:

```sh
cp .env.example .env
```

Start PostgreSQL:

```sh
pnpm db:start
```

Create the local database if missing, then apply the schema:

```sh
pnpm db:push
```

Start the API server:

```sh
pnpm api:dev
```

In another terminal, start the frontend:

```sh
pnpm web:dev
```

Open the frontend at:

```text
http://localhost:3000
```

The frontend proxies `/api/*` requests to the API server at `http://localhost:3001`.

## Useful Commands

```sh
pnpm db:start       # start local PostgreSQL on 127.0.0.1:55432
pnpm db:stop        # stop local PostgreSQL without deleting data
pnpm db:down        # stop and remove the Compose container/network
pnpm db:prepare     # create alpha_invest_council inside the local container if missing
pnpm db:push        # create the DB if needed, then apply the Drizzle schema
pnpm db:studio      # open Drizzle Studio
pnpm api:dev        # build and run the API server
pnpm web:dev        # run the Vite frontend
pnpm typecheck      # typecheck workspace packages
pnpm build          # typecheck and build workspace packages
```

# Clean up database

Run the following command to clean up the database and apply the schema:
```
sh -c 'set -a; [ -f .env ] && . ./.env; psql $DATABASE_URL -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;" && pnpm run db:push'
```


## Environment

Default local values are in `.env.example`:

```sh
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/alpha_invest_council
API_PORT=3001
WEB_PORT=3000
BASE_PATH=/
API_PROXY_TARGET=http://localhost:3001
DB_PORT=55432
DB_CONTAINER_NAME=alpha-invest-council-postgres
DB_NAME=alpha_invest_council
DB_USER=postgres
```

Do not commit `.env`. It is intentionally ignored.

## LLM Backends

Choose one backend at a time with `LLM_BACKEND`.

Supported values:

- `mock`
- `openai`
- `openrouter`
- `openai-compatible`
- `anthropic`
- `gemini`

If `LLM_BACKEND` is unset, the API auto-selects the first provider it finds from configured credentials. If no provider credentials are present, it falls back to `mock`.

Important: if `LLM_BACKEND=mock` is set, the API will always return the built-in simulated model list in Settings, even if provider API keys and provider model catalogs are also present. Set `LLM_BACKEND` to the provider you want to use, then restart `pnpm api:dev`.

`LLM_PHASE_MODEL_COUNT` controls how many models are randomly sampled for each phase. The default is `3`; valid values are capped from `1` to `5`.

```sh
LLM_PHASE_MODEL_COUNT=5
```

### Mock mode

```sh
LLM_BACKEND=mock
```

Mock mode requires no API key. The UI labels completed evaluations as `SIMULATED MOCK RUN` through metadata, while report text stays clean for export.

### OpenAI

```sh
LLM_BACKEND=openai
OPENAI_API_KEY=...
OPENAI_MODELS=gpt-5.2,gpt-5-mini
OPENAI_DEFAULT_MODELS=gpt-5.2,gpt-5-mini
```

### OpenRouter

```sh
LLM_BACKEND=openrouter
OPENROUTER_API_KEY=...
OPENROUTER_MODELS=openai/gpt-5.2,openai/gpt-5-mini,anthropic/claude-sonnet-4,google/gemini-2.5-pro,deepseek/deepseek-r1
OPENROUTER_DEFAULT_MODELS=openai/gpt-5.2,openai/gpt-5-mini
```

### Any OpenAI-compatible API

```sh
LLM_BACKEND=openai-compatible
OPENAI_COMPAT_API_KEY=...
OPENAI_COMPAT_BASE_URL=https://your-provider.example/v1
OPENAI_COMPAT_MODELS=model-a,model-b,model-c
OPENAI_COMPAT_DEFAULT_MODELS=model-a,model-b
```

### Anthropic

```sh
LLM_BACKEND=anthropic
ANTHROPIC_API_KEY=...
ANTHROPIC_MODELS=claude-sonnet-4-20250514,claude-3-5-haiku-latest
ANTHROPIC_DEFAULT_MODELS=claude-sonnet-4-20250514,claude-3-5-haiku-latest
```

### Gemini

```sh
LLM_BACKEND=gemini
GEMINI_API_KEY=...
GEMINI_MODELS=gemini-2.5-pro,gemini-2.5-flash
GEMINI_DEFAULT_MODELS=gemini-2.5-pro,gemini-2.5-flash
```

### Model Catalogs and Phase Assignment

Each provider uses two comma-separated model lists:

- `*_MODELS`: every model the app should expose in Settings.
- `*_DEFAULT_MODELS`: the fallback council used when a phase has no explicit model selection.

Example:

```sh
LLM_BACKEND=openrouter
OPENROUTER_API_KEY=...
OPENROUTER_MODELS=openai/gpt-5.2,openai/gpt-5-mini,anthropic/claude-sonnet-4,google/gemini-2.5-pro,deepseek/deepseek-r1
OPENROUTER_DEFAULT_MODELS=openai/gpt-5.2,anthropic/claude-sonnet-4,google/gemini-2.5-pro
```

The Settings page stores per-phase selections in the database. If a phase selects models in the UI, that selection overrides `*_DEFAULT_MODELS` for that phase. If a phase is left empty, the backend uses `*_DEFAULT_MODELS`.

At run time, the backend samples `LLM_PHASE_MODEL_COUNT` models randomly for each phase:

- If a phase has selected models in the UI, it samples from that phase's selected models.
- If a phase is empty in the UI, it samples from `*_DEFAULT_MODELS`.
- If fewer models are available than `LLM_PHASE_MODEL_COUNT`, it uses all available models in that pool.

Within a phase, selected model calls run in parallel. Phases still run sequentially because each later phase receives the prior phase summaries as context.

API keys stay in `.env`; model assignment stays in the UI/database.

After changing any `LLM_BACKEND`, `*_MODELS`, or `*_DEFAULT_MODELS` value, restart the API server:

```sh
pnpm api:dev
```

Then refresh the Settings page so the frontend refetches `/api/models`.

Current model examples are based on official provider docs:

- OpenAI: current GPT-5 family docs
- Anthropic: current Claude model names such as `claude-sonnet-4-20250514`
- Gemini: current stable Gemini model codes such as `gemini-2.5-pro` and `gemini-2.5-flash`
- OpenRouter: current OpenAI-compatible `/api/v1/chat/completions` docs


## Development Notes

- The backend requires `DATABASE_URL`.
- The live evaluation path currently uses provider reasoning only. Live prices, filings, and news feeds are not yet injected into prompts.
- The trading frontend requires `PORT` and `BASE_PATH`; root scripts set these from `.env` via `WEB_PORT` and `BASE_PATH`.
- The API server requires `PORT`; the root script maps `API_PORT` to `PORT`.
