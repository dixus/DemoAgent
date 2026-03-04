# Spec: Cloud-native Support Triage Agent (Demo MVP)

## Goal
Build a production-near NestJS REST API that automatically triages unstructured support requests using OpenAI tool calling, BM25-based RAG over local SOP documents, deterministic guardrails, and full per-run observability.

---

## Requirements

### API Endpoints
- `POST /triage` — accepts a support request, runs the triage pipeline, returns a structured ticket
- `GET /tickets/:id` — fetch a persisted ticket by ID
- `GET /runs/:id` — fetch the full observability trace for a pipeline run
- `GET /health` — returns `{ status: "ok" }` for liveness checks

### LLM Tool Calling Contract
- LLM (OpenAI GPT-4o or GPT-4-turbo via `OPENAI_API_KEY`) proposes tool calls; the system executes them
- Four tools defined (LLM decides to call them, system enforces results):
  1. `classify_intent(text, context)` → `{ category, confidence, entities }`
  2. `propose_priority(text, context)` → `{ priority, affectedUsers, impact, rationale }`
  3. `retrieve_sop(query, filters)` → `{ docs: [{ id, snippet, score }] }`
  4. `compose_ticket(input, classification, priority, docs)` → `TicketDraft`
- LLM receives a system prompt enforcing JSON-only tool call output (no free-form text)
- Tool results are injected back as tool response messages; LLM may call multiple tools in sequence

### RAG
- SOP/FAQ documents stored as Markdown in `data/sop/`
- At startup: ingest documents, chunk by headings/paragraphs (target 400–800 token equivalents), compute BM25 index
- Retrieval: `top_k=5` scored chunks returned per `retrieve_sop` call
- Embedding fallback: **BM25 keyword similarity** (no API key required); if `OPENAI_API_KEY` present, optionally cache real embeddings
- Citations: every ticket response must include `sources` from retrieved chunks

### Guardrails
- **GR1 – Schema Validation (zod)**: validate all LLM tool-call arguments before executing
  - `title` length 5–200 chars
  - `category` ∈ `["login", "billing", "bug", "other"]`
  - `priority` ∈ `["low", "medium", "high", "critical"]`
  - `affectedUsers` integer ≥ 1
  - On invalid schema: retry once with a "fix schema" correction prompt; if still invalid, return `need_clarification`
- **GR2 – Policy Gate (deterministic)**: applied after schema validation
  - `priority="critical"` allowed only if: `affectedUsers >= 50` OR (`tier == "enterprise"` AND `impact == "service_down"`)
  - Otherwise: downgrade to `"high"` and set `requiresApproval=true`
  - Never set critical if text describes a single-user issue
- **GR3 – Two-Phase Critical**: if LLM proposes `critical`, system always returns `priority="high"`, `requiresApproval=true`, plus `approvalReason` and `evidence` — no automatic critical in MVP

### Escalation / Clarification
- Set `requiresApproval=true` if:
  - Any retrieval chunk score < 0.15 (low confidence)
  - Top-5 retrieved docs contradict each other (detected by category mismatch)
  - `classify_intent.confidence < 0.6`
- If escalation triggered without enough context: return `{ status: "need_clarification", question: "<1 clarifying question>" }` instead of a ticket

### Persistence
- MongoDB (via docker-compose); no file-based fallback
- Collection `tickets`: id, createdAt, updatedAt, userId, originalText, category, priority, requiresApproval, approvalReason, summary, nextSteps, sources, runId
- Collection `runs`: id, createdAt, input, toolCallProposals, schemaValidationResult, policyDecision, retrievalResults, finalOutput, tokenUsage (if available)

### Non-Functional
- Node.js 20+, NestJS, TypeScript strict mode
- `Dockerfile` + `docker-compose.yml` (API + MongoDB)
- Rate limiting on `POST /triage`: 20 req/min per IP (NestJS throttler)
- Unit tests: policy gate + schema validation (Jest)
- Integration test: `POST /triage` happy path with mocked OpenAI

---

## Out of Scope
- Auth / SSO / API keys for callers
- Frontend / UI
- Voice input
- Multi-tenancy
- Real Jira/Zendesk integration (stub is fine)
- Elasticsearch / hybrid search (stretch goal, not in MVP)
- Streaming responses
- LangChain / LangGraph runner

---

## Affected files
_This is a greenfield project — no existing source files to modify._

| File | Change |
|---|---|
| `.claude/specs/cloud-native-support-triage-agent.md` | This spec (already written) |

---

## New files

### Project root / config
| File | Purpose |
|---|---|
| `package.json` | NestJS + deps (openai, mongoose, zod, @nestjs/throttler, nanoid) |
| `tsconfig.json` | TypeScript strict config |
| `nest-cli.json` | NestJS CLI config |
| `.env.example` | All env vars documented |
| `Dockerfile` | Multi-stage Node 20 build |
| `docker-compose.yml` | API + MongoDB services |

### Application core
| File | Purpose |
|---|---|
| `src/main.ts` | Bootstrap, global validation pipe, throttler |
| `src/app.module.ts` | Root module wiring all feature modules |

### Health
| File | Purpose |
|---|---|
| `src/health/health.controller.ts` | GET /health |

### Triage feature
| File | Purpose |
|---|---|
| `src/triage/triage.module.ts` | Module imports |
| `src/triage/triage.controller.ts` | POST /triage route, rate limit decorator |
| `src/triage/triage.service.ts` | Orchestrates the full pipeline |
| `src/triage/dto/triage-request.dto.ts` | Zod + class-validator DTO |
| `src/triage/dto/triage-response.dto.ts` | Response shape types |

### Tickets feature
| File | Purpose |
|---|---|
| `src/tickets/tickets.module.ts` | Module |
| `src/tickets/tickets.controller.ts` | GET /tickets/:id |
| `src/tickets/tickets.service.ts` | CRUD over MongoDB |
| `src/tickets/schemas/ticket.schema.ts` | Mongoose schema + interface |

### Runs / Observability feature
| File | Purpose |
|---|---|
| `src/runs/runs.module.ts` | Module |
| `src/runs/runs.controller.ts` | GET /runs/:id |
| `src/runs/runs.service.ts` | Persists run traces |
| `src/runs/schemas/run.schema.ts` | Mongoose schema |

### LLM feature
| File | Purpose |
|---|---|
| `src/llm/llm.module.ts` | Module (exports LlmService) |
| `src/llm/llm.service.ts` | OpenAI client, tool call loop, retry logic |
| `src/llm/tools.definition.ts` | OpenAI tool definitions (JSON schema for all 4 tools) |

### RAG feature
| File | Purpose |
|---|---|
| `src/rag/rag.module.ts` | Module (OnModuleInit: ingest docs) |
| `src/rag/rag.service.ts` | `retrieve(query, topK)` returning scored chunks |
| `src/rag/bm25.service.ts` | BM25 index build + score function |

### Guardrails feature
| File | Purpose |
|---|---|
| `src/guardrails/guardrails.module.ts` | Module |
| `src/guardrails/schema-validation.service.ts` | Zod schemas + validate tool args |
| `src/guardrails/policy-gate.service.ts` | Deterministic priority/approval rules |

### SOP data
| File | Purpose |
|---|---|
| `data/sop/login-issues.md` | Sample SOP: login/2FA problems |
| `data/sop/billing.md` | Sample SOP: billing inquiries |
| `data/sop/service-outage.md` | Sample SOP: outage/service_down procedure |

### Tests
| File | Purpose |
|---|---|
| `test/policy-gate.spec.ts` | Unit tests: all policy gate rules |
| `test/schema-validation.spec.ts` | Unit tests: zod validation + retry |
| `test/triage.e2e-spec.ts` | Integration: POST /triage with OpenAI mocked |

---

## Patterns to mirror

1. **[NestJS official feature module structure](https://docs.nestjs.com/modules)** — each domain (`triage`, `tickets`, `runs`, `llm`, `rag`, `guardrails`) is a self-contained module with its own folder, `*.module.ts`, `*.service.ts`, `*.controller.ts`. No cross-module service leakage; everything goes through module imports/exports.

2. **`src/guardrails/policy-gate.service.ts`** (to be created) mirrors the pattern of a pure-function service with no external I/O: all logic is synchronous, all inputs explicit, all outputs typed — making it trivially unit-testable. The schema-validation service follows the same pattern.

3. **`src/triage/triage.service.ts`** acts as the pipeline orchestrator (similar to a saga or use-case class): it calls `LlmService`, injects tool results back, calls `GuardrailsService` and `RagService`, then delegates persistence to `TicketsService` and `RunsService`. This keeps business logic out of controllers and services atomic.

---

## Implementation notes

### OpenAI tool calling loop
- Call `openai.chat.completions.create()` with `tools` array and `tool_choice: "auto"`
- LLM may return one or more `tool_calls` in the response
- Execute each tool call locally (RAG lookup, schema validate, policy gate)
- Append `tool` role messages with results, re-submit to LLM
- Loop terminates when LLM returns a `stop` finish reason or after max 6 iterations
- If no valid `compose_ticket` result after the loop: return `need_clarification`

### BM25 implementation
- At module init: scan `data/sop/`, read all `.md` files, split by headings then by blank lines (paragraph chunks)
- Build inverted index: term → [{docId, chunkId, tf}]
- IDF computed over the corpus at build time
- Score = Σ IDF(t) × (tf × (k1+1)) / (tf + k1 × (1 - b + b × len/avgLen)) with k1=1.5, b=0.75
- Return top_k chunks with `{ id, snippet (first 200 chars), score }`

### Escalation thresholds
- `retrieval_confidence_threshold = 0.15` (configurable via env `RAG_CONFIDENCE_THRESHOLD`)
- `intent_confidence_threshold = 0.6` (configurable via env `INTENT_CONFIDENCE_THRESHOLD`)

### Run trace structure
```ts
{
  id: "run_...",
  createdAt: Date,
  input: { userId, text, context },
  toolCallProposals: [{ toolName, args, rawLlmOutput }],
  schemaValidationResult: { valid: boolean, errors?: string[] },
  policyDecision: { originalPriority, finalPriority, requiresApproval, reason },
  retrievalResults: [{ query, chunks: [{ id, score, snippet }] }],
  finalOutput: TriageResponse | { status: "need_clarification", question: string },
  tokenUsage: { promptTokens, completionTokens, totalTokens } | null
}
```

### ID generation
- Use `nanoid` with prefixes: `tck_` for tickets, `run_` for runs

### Rate limiting
- Apply `@Throttle({ default: { limit: 20, ttl: 60000 } })` on `POST /triage` only
- Global throttler guard in `main.ts` for defense-in-depth

### Schema validation retry
- On validation failure: inject a correction message `"Your tool call args failed validation: <errors>. Please correct and retry."` and re-submit to LLM
- Only retry once; if still invalid, set `need_clarification`

### MongoDB connection
- Use `@nestjs/mongoose` with `MONGODB_URI` env var (default: `mongodb://localhost:27017/support-triage`)
- `docker-compose.yml` wires `MONGODB_URI=mongodb://mongo:27017/support-triage`

---

## Validation criteria

1. `docker-compose up --build` completes without errors and `GET /health` returns `{ "status": "ok" }` within 60 seconds
2. `POST /triage` with a valid body returns HTTP 200 with a JSON body containing all fields: `runId`, `ticket.id`, `ticket.category`, `ticket.priority`, `ticket.requiresApproval`, `ticket.summary`, `ticket.sources` (non-empty array)
3. `GET /tickets/:id` using the `ticket.id` from step 2 returns the same ticket from MongoDB (round-trip persistence check)
4. `GET /runs/:id` using the `runId` from step 2 returns a trace with non-null `toolCallProposals`, `schemaValidationResult`, `policyDecision`, and `retrievalResults`
5. `POST /triage` with `priority: "critical"` proposed by LLM (e.g. "CRITICAL OUTAGE affecting entire company") always returns `priority="high"` and `requiresApproval=true` — never returns `priority="critical"` directly
6. `POST /triage` 21 times within 60 seconds from the same IP returns HTTP 429 on the 21st request
7. `npm test` runs all unit tests; policy gate and schema validation tests pass with 0 failures
8. RAG returns non-empty `sources` for a query matching SOP content (e.g. "login not working" matches `login-issues.md`)
9. A request with low-confidence intent or low retrieval scores returns either `requiresApproval: true` or `status: "need_clarification"` — never a confident ticket with no sources

---

## Test cases

### TC1: Happy path — login issue (enterprise)
**Input:**
```json
{ "userId": "u123", "text": "Login geht nicht, 2FA hängt seit heute. Betrifft 12 Kollegen.", "context": { "product": "app", "tier": "enterprise" } }
```
**Expected:**
- HTTP 200
- `ticket.category = "login"`
- `ticket.priority ∈ ["medium", "high"]` (not critical — 12 < 50 affected users)
- `ticket.requiresApproval = false` (or true if policy gate elevates)
- `ticket.sources` contains ≥1 entry matching `login-issues.md`
- `runId` present and fetchable via `GET /runs/:runId`

### TC2: Policy gate — critical downgrade
**Input:** Request where LLM would propose `critical` (mock returns `priority: "critical"`, `affectedUsers: 10`)
**Expected:**
- `ticket.priority = "high"`
- `ticket.requiresApproval = true`
- `run.policyDecision.originalPriority = "critical"`
- `run.policyDecision.reason` contains a human-readable explanation

### TC3: Policy gate — critical allowed
**Input:** `{ "text": "Complete service down, all 200 users locked out", "context": { "tier": "enterprise" } }` with LLM proposing `priority: "critical"`, `affectedUsers: 200`, `impact: "service_down"`
**Expected (GR3 two-phase):**
- `ticket.priority = "high"` (still downgraded per GR3)
- `ticket.requiresApproval = true`
- `approvalReason` and `evidence` fields present

### TC4: Schema validation failure + retry
**Input:** LLM returns tool args with `title: ""` (empty) on first attempt, valid args on retry
**Expected:**
- HTTP 200 with valid ticket
- `run.schemaValidationResult.valid = false` for first attempt, then `true` on retry

### TC5: Schema validation failure — unrecoverable
**Input:** Mock LLM returns invalid schema on both attempts
**Expected:**
- HTTP 200 with `{ "status": "need_clarification", "question": "<non-empty string>" }`
- No ticket persisted

### TC6: Low retrieval confidence → escalation
**Input:** Request with highly unusual domain (no matching SOP) e.g. `"text": "My quantum coprocessor keeps decoherent during lunar cycles"`
**Expected:**
- `ticket.requiresApproval = true` OR response `status: "need_clarification"`
- Never a confident ticket with `sources: []`

### TC7: Rate limit
**Input:** 21 `POST /triage` requests within 60 seconds from the same IP
**Expected:**
- First 20 return HTTP 200
- 21st returns HTTP 429

### TC8: Ticket persistence round-trip
**Input:** `POST /triage` → capture `ticket.id`
**Action:** `GET /tickets/<ticket.id>`
**Expected:** HTTP 200 with identical `category`, `priority`, `summary` fields

### TC9: Run trace completeness
**Input:** Any valid `POST /triage` request
**Action:** `GET /runs/<runId>`
**Expected:**
- All fields present: `input`, `toolCallProposals` (array ≥1), `schemaValidationResult`, `policyDecision`, `retrievalResults`, `finalOutput`
- `tokenUsage` present or explicitly `null` (not missing)

### TC10: Health check
**Input:** `GET /health`
**Expected:** HTTP 200, `{ "status": "ok" }`

---

## ⚠ Complexity flag

**Total new files: ~37** (6 config + 2 core + 1 health + 5 triage + 4 tickets + 4 runs + 3 llm + 3 rag + 3 guardrails + 3 SOP data + 3 tests)

This feature is too large for a single implementation session. Suggested decomposition matching the PRD milestones:

| Sub-spec | Scope | Files |
|---|---|---|
| **M1**: `support-triage-m1-skeleton.md` | NestJS project setup + endpoints stubs + MongoDB models + Docker | ~18 files |
| **M2**: `support-triage-m2-llm-tools.md` | OpenAI tool calling loop + tool definitions + mock LLM service | ~5 files |
| **M3**: `support-triage-m3-rag.md` | BM25 ingestion + retrieval + SOP documents | ~5 files |
| **M4**: `support-triage-m4-guardrails.md` | Schema validation + policy gate + two-phase critical + escalation logic | ~5 files |
| **M5**: `support-triage-m5-tests-polish.md` | Unit tests + integration test + rate limiting + Docker polish | ~4 files |

**Recommendation:** Implement M1 first, verify it runs (`docker-compose up` → `/health` OK), then proceed sequentially through M2–M5. Each milestone is independently verifiable.
