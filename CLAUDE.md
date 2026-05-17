# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```sh
pnpm install          # install dependencies (pnpm only — yarn/npm are blocked)
pnpm db:start         # start PostgreSQL via Docker on 127.0.0.1:55432
pnpm db:push          # create DB if missing, then apply Drizzle schema
pnpm api:dev          # build and start Express API server (port 3001)
pnpm web:dev          # start Vite frontend (port 3000)
pnpm typecheck        # typecheck all packages
pnpm build            # typecheck + build all packages
pnpm db:studio        # open Drizzle Studio
```

## Architecture

TypeScript pnpm monorepo with two runnable artifacts and three shared libs:

- **`artifacts/api-server`** — Express server at `/api`. Routes in `src/routes/`. Pipeline logic in `src/lib/`: `mockPipeline.ts` (phases, council roles, mock data), `realPipeline.ts` (live LLM calls), `llmRuntime.ts` (provider selection/config), `knowledgeGraph.ts`.
- **`artifacts/trading-platform`** — Vite + React + Tailwind + Wouter frontend proxying `/api/*` to port 3001. Pages: dashboard, settings, knowledge graph. Uses React Query via the generated client.
- **`lib/api-spec`** — `openapi.yaml` is the source of truth for the API contract. Run `orval` (config in `orval.config.ts`) to regenerate the two libs below.
- **`lib/api-client-react`** — Generated React Query hooks from the OpenAPI spec. Never edit generated files under `src/generated/`.
- **`lib/api-zod`** — Generated Zod schemas from the OpenAPI spec. Same rule applies.
- **`lib/db`** — Drizzle ORM schema (`src/schema/index.ts`) and DB connection. `drizzle.config.ts` points at the schema.

## API Code Generation

When the OpenAPI spec changes, regenerate both client libs:

```sh
pnpm --filter @workspace/api-spec generate
```

## Pipeline

Evaluations run a 9-phase sequential pipeline. Phase order and council role assignments live in `mockPipeline.ts` (`PHASE_ORDER`, `COUNCIL_ROLES`). Each phase fans out to `LLM_PHASE_MODEL_COUNT` models in parallel (default 3, cap 5). Per-phase model selections are stored in the `pipeline_configs` DB table and override `*_DEFAULT_MODELS` env values.

## Environment

Copy `.env.example` to `.env`. Key vars:
- `DATABASE_URL` — required by API server and Drizzle
- `LLM_BACKEND` — `mock | openai | openrouter | openai-compatible | anthropic | gemini`; defaults to first provider with credentials, falls back to `mock`
- `LLM_PHASE_MODEL_COUNT` — models sampled per phase (1–5, default 3)

After changing `LLM_BACKEND` or model env vars, restart `pnpm api:dev` and refresh the Settings page.
