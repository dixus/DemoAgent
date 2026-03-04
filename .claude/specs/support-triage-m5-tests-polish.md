# Spec: M5 — Tests, Rate Limiting + Docker Polish

**Part of:** [cloud-native-support-triage-agent.md](cloud-native-support-triage-agent.md)
**Depends on:** M4 complete — all guardrail logic implemented and working end-to-end
**Pipeline position:** M5 of 5 — final milestone before `/commit`

---

## Goal
Add the test suite (unit + integration), wire rate limiting on `POST /triage`, and polish the Dockerfile and docker-compose so the complete system is verifiable, shippable, and passes all acceptance criteria from the main spec.

---

## Requirements

### Rate limiting
- Install `@nestjs/throttler` (already in `package.json` from M1)
- Register `ThrottlerModule.forRoot([{ ttl: 60000, limit: 20 }])` in `AppModule`
- Apply `ThrottlerGuard` globally in `main.ts` via `APP_GUARD`
- Add `@SkipThrottle()` to `GET /health`, `GET /tickets/:id`, `GET /runs/:id` — rate limit applies only to `POST /triage`
- Return HTTP 429 with body `{ "statusCode": 429, "message": "Too Many Requests" }` on breach

### Unit tests — PolicyGateService (`test/policy-gate.spec.ts`)
Cover all rule branches with pure unit tests (no NestJS bootstrap, no database):

| Test | Input | Expected finalPriority | requiresApproval |
|---|---|---|---|
| Single user caps at medium | affectedUsers=1, priority=critical | medium | false |
| Critical always two-phased | affectedUsers=100, priority=critical | high | true |
| High + low impact + small team → downgrade | affectedUsers=3, priority=high, impact=none | medium | false |
| High + service_down → pass through | affectedUsers=3, priority=high, impact=service_down | high | false |
| Medium passes unchanged | affectedUsers=5, priority=medium, impact=none | medium | false |
| Low passes unchanged | affectedUsers=1... wait, single-user check first | — check interaction |
| Evidence populated for GR3 | critical proposed | evidence.proposedPriority=critical | — |

### Unit tests — SchemaValidationService (`test/schema-validation.spec.ts`)
Cover each Zod rule failure + success for `compose_ticket` (strictest schema):

| Test | Input | Expected |
|---|---|---|
| Valid args | all fields correct | `{ valid: true }` |
| Title too short (<5 chars) | `title: "Hi"` | valid=false, error mentions title |
| Title too long (>200 chars) | `title: "x".repeat(201)` | valid=false |
| Invalid category | `category: "urgent"` | valid=false |
| Invalid priority | `priority: "blocker"` | valid=false |
| affectedUsers = 0 | | valid=false |
| affectedUsers = -1 | | valid=false |
| affectedUsers not integer | `affectedUsers: 1.5` | valid=false |
| summary too short (<10 chars) | `summary: "bug"` | valid=false |
| nextSteps empty array | `nextSteps: []` | valid=false |
| classify_intent: missing text | `{}` | valid=false |
| retrieve_sop: empty query | `query: ""` | valid=false |

### Integration test — POST /triage (`test/triage.e2e-spec.ts`)
Bootstrap the full NestJS app with:
- MongoDB: use `@testcontainers/mongodb` OR `mongodb-memory-server` to spin up an in-memory MongoDB instance
- OpenAI: mock the entire `openai` module — return a pre-built fixture that simulates the full tool call sequence (classify_intent → propose_priority → retrieve_sop → compose_ticket)

Test cases:
1. **Happy path**: valid body → HTTP 200, response has all required fields
2. **Ticket persisted**: `GET /tickets/:id` after triage → HTTP 200 with matching fields
3. **Run trace persisted**: `GET /runs/:id` → HTTP 200 with `toolCallProposals`, `policyDecision`, `retrievalResults`
4. **DTO validation**: missing `text` → HTTP 400
5. **Health check**: `GET /health` → HTTP 200 `{ status: "ok" }`
6. **No critical in response**: mock LLM proposes critical → response `priority = "high"`, `requiresApproval = true`

### Docker polish
- Dockerfile: ensure `.dockerignore` excludes `node_modules`, `.env`, `*.spec.ts`, `test/`, `.claude/`, `data/` (data is volume-mounted or baked in at build — see note)
- `docker-compose.yml`:
  - Add `restart: unless-stopped` to `api` service
  - Mount `./data:/app/data` as read-only volume in `api` service (so SOP docs are available without rebuilding)
  - Add `HEALTHCHECK` to `api` service: `CMD curl -f http://localhost:3000/health || exit 1`
  - MongoDB: add `--wiredTigerCacheSizeGB 0.25` command arg to constrain memory usage in dev
- Verify `docker-compose up --build` cold start completes within 60 seconds on a standard dev machine

### .env.example completeness
Ensure all env vars added across M1–M5 are documented:
```
MONGODB_URI=mongodb://localhost:27017/support-triage
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o
RAG_CONFIDENCE_THRESHOLD=0.15
INTENT_CONFIDENCE_THRESHOLD=0.6
PORT=3000
```

---

## Out of scope (M5)
- Elasticsearch / hybrid search
- Streaming
- LangChain runner
- UI

---

## Affected files

| File | Change |
|---|---|
| `src/main.ts` | Register `ThrottlerModule`, `APP_GUARD` for `ThrottlerGuard` |
| `src/app.module.ts` | Import `ThrottlerModule.forRoot(...)` |
| `src/triage/triage.controller.ts` | Ensure no `@SkipThrottle()` on POST /triage (let it be throttled) |
| `src/health/health.controller.ts` | Add `@SkipThrottle()` |
| `src/tickets/tickets.controller.ts` | Add `@SkipThrottle()` |
| `src/runs/runs.controller.ts` | Add `@SkipThrottle()` |
| `Dockerfile` | Add `.dockerignore`, verify multi-stage build |
| `docker-compose.yml` | Add volume mount, healthcheck, restart policy, mongo memory arg |
| `.env.example` | Add `OPENAI_MODEL` if missing |

---

## New files

| File | Purpose |
|---|---|
| `.dockerignore` | Exclude dev artifacts from Docker build context |
| `test/policy-gate.spec.ts` | Unit tests: all policy gate rule branches |
| `test/schema-validation.spec.ts` | Unit tests: all zod schema cases |
| `test/triage.e2e-spec.ts` | Integration test: full triage pipeline with mocked OpenAI |

**Total: 4 new files + 9 modified**

---

## Patterns to mirror

1. **NestJS e2e test pattern**: use `Test.createTestingModule()` + `app.init()` in `beforeAll`, `app.close()` in `afterAll`. Use `supertest` for HTTP assertions. Mock services with `{ provide: LlmService, useValue: mockLlmService }` in the testing module — do not actually call OpenAI.

2. **Pure unit test pattern (no NestJS)**: for `PolicyGateService` and `SchemaValidationService` — `new PolicyGateService()` directly, no `TestingModule`. This is the canonical approach for stateless pure-function services and runs in milliseconds.

3. **`jest.config.ts` (or in package.json)**: separate configurations for unit tests (`test/**/*.spec.ts`) and e2e tests (`test/**/*.e2e-spec.ts`). NestJS CLI default places unit tests alongside source; e2e tests in `test/`. Follow NestJS default structure.

---

## Implementation notes

### MongoDB in e2e tests
Preferred: `mongodb-memory-server` (in-memory, no Docker dependency in CI).
```ts
import { MongoMemoryServer } from 'mongodb-memory-server';
let mongod: MongoMemoryServer;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  // then create TestingModule
});
afterAll(async () => { await mongod.stop(); });
```
Add `mongodb-memory-server` as a `devDependency`.

### OpenAI mock in e2e tests
Mock the `openai` package at the module level:
```ts
const mockLlmService = {
  runTriagePipeline: jest.fn().mockResolvedValue({
    toolCallProposals: [
      { toolName: 'classify_intent', args: { text: 'test' }, rawLlmOutput: '' },
      { toolName: 'propose_priority', args: { priority: 'medium', affectedUsers: 3, impact: 'none', rationale: 'test' }, rawLlmOutput: '' },
      { toolName: 'retrieve_sop', args: { query: 'test' }, rawLlmOutput: '' },
      { toolName: 'compose_ticket', args: { title: 'Test ticket', category: 'bug', priority: 'medium', affectedUsers: 3, impact: 'none', summary: 'A test support request', nextSteps: ['Check logs'], sources: [] }, rawLlmOutput: '' },
    ],
    finalTicketDraft: { title: 'Test ticket', category: 'bug', priority: 'medium', affectedUsers: 3, impact: 'none', summary: 'A test support request', nextSteps: ['Check logs'], sources: [] },
    tokenUsage: null,
  }),
};
```

### ThrottlerModule setup
```ts
// app.module.ts
ThrottlerModule.forRoot([{ ttl: 60_000, limit: 20 }])

// main.ts
app.useGlobalGuards(new ThrottlerGuard(app.get(ThrottlerModuleOptions), app.get(ThrottlerStorage), app.get(Reflector)));
```
Or use the `APP_GUARD` provider approach — both are equivalent.

### Rate limit test
Testing the actual rate limit in Jest is impractical (requires 21 real requests). Document this in the test file as a comment: "Rate limit verified manually or via load test. Unit test covers ThrottlerModule registration only." Instead, write a test that confirms the throttle decorator is registered on the POST /triage route via reflection.

### Docker data volume
`./data:/app/data:ro` volume mount means SOP files are read from the host. This requires `data/sop/` to exist on the host when running docker-compose. Add a comment to `docker-compose.yml` documenting this.

---

## Validation criteria

1. `npm test` runs all unit tests with 0 failures — includes all TC-M4 policy gate and schema validation cases
2. `npm run test:e2e` passes all integration tests with 0 failures (uses in-memory MongoDB, mocked LLM)
3. `docker-compose up --build` cold-start completes within 60 seconds; `GET /health` returns 200
4. `POST /triage` 21st request within 60 seconds returns HTTP 429
5. `GET /health` is NOT rate limited — returns 200 regardless of call count
6. `docker-compose up` mounts `./data` correctly — app startup log shows `"RAG: indexed <N> chunks from 3 documents"`
7. `npm run build` produces no TypeScript errors (run after all M5 changes)
8. All validation criteria from the main spec (`cloud-native-support-triage-agent.md`) pass

---

## Test cases

### TC-M5-1: Policy gate — all branches (unit)
See TC-M4-1 through TC-M4-4 — these are implemented here as Jest unit tests in `test/policy-gate.spec.ts`.

### TC-M5-2: Schema validation — all cases (unit)
See the table in Requirements above — each row becomes one `it()` in `test/schema-validation.spec.ts`.

### TC-M5-3: E2E happy path
**Input:** `POST /triage` `{ "userId": "u1", "text": "Login broken for 3 users" }`
**Expected:**
- HTTP 200
- Response contains `runId` (prefix `run_`), `ticket.id` (prefix `tck_`)
- `ticket.category` is a valid enum value
- `ticket.priority !== "critical"`
- `ticket.sources` is an array (may be empty since LLM is mocked)

### TC-M5-4: E2E — no critical through guardrails
**Setup:** Mock `runTriagePipeline` returns `finalTicketDraft.priority = "critical"`
**Expected:**
- Response `ticket.priority = "high"`
- Response `ticket.requiresApproval = true`

### TC-M5-5: E2E — ticket + run persistence
**Input:** After TC-M5-3:
- `GET /tickets/<ticket.id>` → HTTP 200 with same `category` and `priority`
- `GET /runs/<runId>` → HTTP 200 with `toolCallProposals` array length ≥ 1

### TC-M5-6: E2E — DTO validation
**Input:** `POST /triage` `{ "userId": "u1" }` (missing `text`)
**Expected:** HTTP 400, `message` array includes validation error

### TC-M5-7: E2E — health check
**Input:** `GET /health`
**Expected:** HTTP 200, `{ "status": "ok" }`

### TC-M5-8: Docker cold start
**Condition:** `docker-compose down -v && docker-compose up --build`
**Expected:**
- Both containers running within 60s
- `GET http://localhost:3000/health` returns 200
- API container log shows no errors (no MongoDB connection refused, no missing env var errors)
