# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Run both portal and worker concurrently
npm run dev

# Run individually
npm run dev:portal     # Next.js portal on localhost:3000
npm run dev:worker     # BullMQ worker process

# Build
npm run build          # Builds both apps

# Lint (portal only)
cd apps/portal && npm run lint

# Database
cd apps/portal && npx prisma db push       # Apply schema changes
cd apps/portal && npx prisma generate      # Regenerate client
cd apps/portal && npx prisma studio        # Browse data
```

## Architecture

Monorepo with two independent processes that must both be running for the system to work:

- **apps/portal** — Next.js 16 frontend + API routes. Handles all user interaction, enqueues jobs to Redis.
- **apps/worker** — Node.js service that dequeues jobs, runs Playwright automation, calls Claude API, writes results back to Postgres.

They share Postgres and Redis but run as separate OS processes. The worker has its own Prisma client at `apps/worker/prisma/`.

### Job Flow

1. Portal API (`/api/runs` or `/api/explorations`) creates a DB record and enqueues a BullMQ job
2. Worker picks up the job, executes it (Playwright + Claude), updates DB with results
3. Portal UI polls `GET /api/runs/[id]` to show live progress (`RunPoller.tsx`)

### Two Queues / Two Workers

| Queue | Worker file | Concurrency | Purpose |
|---|---|---|---|
| `qa-runs` | `src/worker.ts` | 2 | Execute step-by-step Playwright workflows |
| `qa-explorations` | `src/explorationWorker.ts` | 1 | Autonomous site crawl + AI bug analysis |

### Workflow Step Types

`navigate`, `click`, `fill`, `select`, `wait`, `assert`, `screenshot`

Assert supports: `text=X`, `url contains X`, `visible=selector`

### Screenshots

Worker saves PNGs to `SCREENSHOT_DIR` (defaults to `apps/portal/public/screenshots`). Portal serves them at `/screenshots/{filename}`. Both apps need the same path configured.

## Data Model (Prisma)

```
Workflow → Run (1:many) → RunStep (1:many)
Exploration → Finding (1:many)
```

- **RunStatus**: PENDING → RUNNING → PASSED | FAILED | CANCELLED
- **StepStatus**: PENDING → RUNNING → PASSED | FAILED | SKIPPED (remaining steps auto-skipped on failure)
- **FindingType**: BUG | WARNING | INFO

## API Routes

```
POST /api/runs                    Create & enqueue test run
GET  /api/runs/[id]               Poll run status + steps
POST /api/workflows               Create workflow
POST /api/explorations            Start site crawl
GET  /api/explorations/[id]       Get findings
POST /api/generate                AI: plain English → workflow steps
POST /api/github-analyze          AI: repo code → workflow steps
POST /api/figma-analyze           AI: Figma screenshot → workflow steps
```

## AI Model Usage

- **Haiku** (`claude-haiku-4-5-20251001`) — structured JSON generation, run summaries, workflow generation from text/code. Keep input small: max 8 files × 1500 chars for repo analysis, cap steps at 8–12, max_tokens 4096.
- **Sonnet** (`claude-sonnet-4-6`) — exploration bug analysis (complex reasoning, needs quality).

## Environment Variables

Both apps need `.env` (see `apps/worker/.env.example`):

```bash
DATABASE_URL="postgresql://root:root@localhost:5432/opg-qa"
REDIS_HOST=localhost
REDIS_PORT=6379
ANTHROPIC_API_KEY=sk-ant-...
SCREENSHOT_DIR=../portal/public/screenshots   # worker only
```

Portal also needs paths to local private repos for GitHub analysis:
```bash

GITHUB_TOKEN=...   # for private repo API access
```

## Next.js 15 Gotcha

`params` in page components and API route handlers is a `Promise` — always await it:

```ts
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
```

Applies to all `app/**/[id]/page.tsx` and `app/**/[id]/route.ts` files.
