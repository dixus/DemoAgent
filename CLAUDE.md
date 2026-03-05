# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run start:dev     # run with hot reload (development)
npm run build         # compile TypeScript
npm run typecheck     # type-check without emit
npm run lint          # ESLint with auto-fix
npm run test          # Jest unit tests
npm run test:e2e      # end-to-end tests (requires running app + Mongo)
```

Run a single test file:
```bash
npx jest src/rag/rag.service.spec.ts
```

## Local dev setup

Requires MongoDB. Start it via Docker, then run the app natively:
```bash
docker compose up mongo -d   # exposes 27017 to host
cp .env.example .env         # then fill in OPENAI_API_KEY
npm run start:dev
```

The `docker-compose.yml` also has a full-stack `api` service if you want to run everything containerised (`docker compose up --build`).

SOP documents live in `data/sop/*.md` and are indexed at startup by `RagService`.

## Architecture

The pipeline is: HTTP request → `TriageService` → `LlmService` (OpenAI tool-call loop) → persist to MongoDB.

### Request flow

1. `POST /triage` body: `{ userId, text, context?: { product?, tier? } }`
2. `TriageService.triage()` calls `LlmService.runTriagePipeline()`
3. `LlmService` runs an iterative OpenAI tool-call loop (max 6 iterations) calling tools in order: `classify_intent` → `propose_priority` → `retrieve_sop` → `compose_ticket`
4. Each tool call is Zod-validated by `SchemaValidationService` before execution. A failed validation feeds an error back to the model for one retry; on second failure it triggers `need_clarification`.
5. `retrieve_sop` executes real BM25 retrieval via `RagService`; the other three tools return static stubs — the LLM fills in the semantic values via its arguments.
6. After the loop, `PolicyGateService.apply()` may cap or escalate priority and set `requiresApproval`.
7. If RAG max score < `RAG_CONFIDENCE_THRESHOLD` (default 0.15) or classification confidence < `INTENT_CONFIDENCE_THRESHOLD` (default 0.6), the ticket is flagged `requiresApproval=true`.
8. Ticket and Run (full trace) are persisted to MongoDB.

### Module graph

```
AppModule
├── GuardrailsModule (@Global) — SchemaValidationService, PolicyGateService
├── RagModule — Bm25Service, RagService (indexes data/sop/ on init)
├── TriageModule
│   ├── LlmModule → GuardrailsModule, RagModule
│   ├── TicketsModule
│   └── RunsModule
├── TicketsModule
└── RunsModule
```

`LlmModule` is **not** imported directly in `AppModule` — only via `TriageModule`.

### Key files

| Path | Purpose |
|------|---------|
| `src/llm/llm.service.ts` | OpenAI tool-call loop, `runTriagePipeline()` |
| `src/llm/tools.definition.ts` | OpenAI function definitions for the 4 tools |
| `src/rag/rag.service.ts` | BM25 index build + `retrieve()` |
| `src/rag/bm25.service.ts` | Pure BM25 scoring (no external dependencies) |
| `src/guardrails/schema-validation.service.ts` | Zod schemas for each tool's args |
| `src/guardrails/policy-gate.service.ts` | Priority capping/escalation rules |
| `src/triage/triage.service.ts` | Orchestrator — calls LLM, applies policy, persists |
| `src/common/types.ts` | Shared enums: `TicketCategory`, `TicketPriority`, `TicketSource` |

### Persistence

- **Tickets** (`src/tickets/schemas/ticket.schema.ts`): one per triage request; unique `id` prefixed `tck_`
- **Runs** (`src/runs/schemas/run.schema.ts`): full trace — tool call proposals, schema validation result, policy decision, retrieval results, token usage; unique `id` prefixed `run_`

### Env vars

| Variable | Default | Purpose |
|----------|---------|---------|
| `MONGODB_URI` | `mongodb://localhost:27017/support-triage` | Mongo connection |
| `OPENAI_API_KEY` | — | Required for real LLM calls; omit for mock mode |
| `OPENAI_MODEL` | `gpt-4o` | Model used in the tool-call loop |
| `RAG_CONFIDENCE_THRESHOLD` | `0.15` | BM25 max score below which ticket is flagged |
| `INTENT_CONFIDENCE_THRESHOLD` | `0.6` | Classification confidence below which ticket is flagged |

If `OPENAI_API_KEY` is absent, `LlmService` falls back to a mock that skips the LLM and runs BM25 retrieval only.

### Rate limiting

Global `ThrottlerGuard` is applied at 20 req/min. `/health`, `/tickets/:id`, and `/runs/:id` are decorated with `@SkipThrottle()`.
