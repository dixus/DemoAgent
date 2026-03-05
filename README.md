# Support Triage Agent

A cloud-native AI agent that automatically classifies, prioritizes, and routes customer support tickets using an OpenAI tool-call loop with BM25 retrieval over internal SOPs.

## Purpose

Demonstrate an end-to-end agentic pipeline where an LLM drives a structured workflow:
- classify intent → propose priority → retrieve relevant SOP → compose ticket
- Each step is schema-validated, policy-gated, and fully traced to MongoDB.

---

## Quick Start

**Option A — Docker (recommended)**
```bash
cp .env.example .env          # add OPENAI_API_KEY
docker compose up --build     # starts MongoDB + API on :3000
```

**Option B — Local dev**
```bash
docker compose up mongo -d    # MongoDB only
cp .env.example .env          # add OPENAI_API_KEY
npm install
npm run start:dev             # hot reload on :3000
```

> **No API key?** Leave `OPENAI_API_KEY` empty. The service falls back to mock mode (BM25 retrieval runs; LLM steps are stubbed).

---

## API

### `POST /triage`
Submit a support request for AI triage.

**Request**
```json
{
  "userId": "u_abc123",
  "text": "I can't log in — 2FA keeps failing",
  "context": { "product": "cloud", "tier": "enterprise" }
}
```

**Response — ticket created**
```json
{
  "ticketId": "tck_xK9...",
  "runId":    "run_zP2...",
  "category": "authentication",
  "priority": "high",
  "requiresApproval": false,
  "summary": "User unable to authenticate via 2FA",
  "sopReference": "login-issues"
}
```

**Response — clarification needed**
```json
{
  "type": "need_clarification",
  "query": "Could you describe the exact error message?"
}
```

### `GET /tickets/:id`
Retrieve a persisted ticket by its `tck_*` ID.

### `GET /runs/:id`
Retrieve the full trace for a run (`run_*` ID) — tool proposals, schema validation results, policy decisions, BM25 scores, token usage.

### `GET /health`
Liveness check. Returns `{ "status": "ok" }`.

> Rate limit: **20 req/min** globally. `/health`, `/tickets/:id`, `/runs/:id` are exempt.

---

## Architecture

```
POST /triage
     │
     ▼
TriageService
     │  calls
     ▼
LlmService — iterative tool-call loop (max 6 turns)
     │
     ├─► classify_intent      (LLM fills args → category + confidence)
     ├─► propose_priority     (LLM fills args → priority + impact)
     ├─► retrieve_sop         (real BM25 over data/sop/*.md)
     └─► compose_ticket       (LLM fills args → final ticket draft)
          │
          ▼ each tool call
     SchemaValidationService  (Zod) — retry once on failure → need_clarification
          │
          ▼ after loop
     PolicyGateService        — cap/escalate priority, set requiresApproval
          │
          ▼ confidence gates
     requiresApproval=true    if RAG score < 0.15 OR classification < 0.6
          │
          ▼
     MongoDB — Ticket + Run persisted
```

### Module graph
```
AppModule
├── GuardrailsModule (global) — SchemaValidationService, PolicyGateService
├── RagModule                 — Bm25Service, RagService
├── TriageModule
│   ├── LlmModule  ──────────── depends on GuardrailsModule, RagModule
│   ├── TicketsModule
│   └── RunsModule
├── TicketsModule
└── RunsModule
```

### SOP documents (`data/sop/`)
| File | Covers |
|------|--------|
| `login-issues.md` | Password reset, 2FA, SSO/SAML, account lockout |
| `billing.md` | Invoices, disputes, refunds, plan changes |
| `service-outage.md` | Detection thresholds, escalation ladder, SLA credits |

New SOPs are picked up automatically at startup — just add a `.md` file.

---

## Configuration

| Variable | Default | Purpose |
|----------|---------|---------|
| `OPENAI_API_KEY` | — | Required for real LLM; omit for mock mode |
| `OPENAI_MODEL` | `gpt-4o` | Model used in the tool-call loop |
| `MONGODB_URI` | `mongodb://localhost:27017/support-triage` | Database |
| `RAG_CONFIDENCE_THRESHOLD` | `0.15` | BM25 score below which ticket is escalated |
| `INTENT_CONFIDENCE_THRESHOLD` | `0.6` | Classification confidence below which ticket is escalated |
| `PORT` | `3000` | HTTP port |

---

## Development

```bash
npm run typecheck   # TypeScript check (no emit)
npm run lint        # ESLint + auto-fix
npm run test        # Jest unit tests
npm run test:e2e    # E2E (requires running app + Mongo)
npm run build       # Compile to dist/
```

Run a single test file:
```bash
npx jest src/rag/rag.service.spec.ts
```

### Key source files
| Path | Purpose |
|------|---------|
| [src/llm/llm.service.ts](src/llm/llm.service.ts) | Tool-call loop, `runTriagePipeline()` |
| [src/llm/tools.definition.ts](src/llm/tools.definition.ts) | OpenAI function definitions |
| [src/rag/rag.service.ts](src/rag/rag.service.ts) | BM25 index build + `retrieve()` |
| [src/guardrails/schema-validation.service.ts](src/guardrails/schema-validation.service.ts) | Zod schemas per tool |
| [src/guardrails/policy-gate.service.ts](src/guardrails/policy-gate.service.ts) | Priority capping/escalation rules |
| [src/triage/triage.service.ts](src/triage/triage.service.ts) | Orchestrator |
| [src/common/types.ts](src/common/types.ts) | Shared enums (`TicketCategory`, `TicketPriority`, `TicketSource`) |
