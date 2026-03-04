# Spec: M1 — NestJS Skeleton + Endpoints + MongoDB Models + Docker

**Part of:** [cloud-native-support-triage-agent.md](cloud-native-support-triage-agent.md)
**Pipeline position:** M1 of 5 — implement first, verify before M2

---

## Goal
Scaffold a runnable NestJS project with all four API endpoints responding (stubs returning 501), MongoDB connected via Mongoose, all domain schemas defined, and `docker-compose up --build` bringing the stack online cleanly.

---

## Requirements

### Project scaffold
- Node.js 20, NestJS 10, TypeScript in strict mode
- `package.json` with all dependencies: `@nestjs/core`, `@nestjs/common`, `@nestjs/mongoose`, `mongoose`, `zod`, `nanoid`, `@nestjs/throttler`, `@nestjs/config`, `class-validator`, `class-transformer`
- `tsconfig.json` with `strict: true`, `esModuleInterop: true`, `experimentalDecorators: true`, `emitDecoratorMetadata: true`
- `nest-cli.json` standard config

### Endpoints (stub level)
All routes must exist and return the correct HTTP status. Stubs return placeholder JSON — no real logic yet.

| Route | Stub response |
|---|---|
| `GET /health` | `{ "status": "ok" }` — fully implemented (trivial) |
| `POST /triage` | `{ "status": "not_implemented" }` with HTTP 501 |
| `GET /tickets/:id` | `{ "status": "not_implemented" }` with HTTP 501 |
| `GET /runs/:id` | `{ "status": "not_implemented" }` with HTTP 501 |

### DTOs
- `TriageRequestDto`: validates `userId` (string, required), `text` (string, min 1 char, required), `context` (optional object with `product?: string`, `tier?: string`)
- Global `ValidationPipe` with `whitelist: true`, `forbidNonWhitelisted: true`
- Invalid request bodies return 400 with field-level error messages

### MongoDB schemas (Mongoose)
Define schemas and TypeScript interfaces — no real persistence logic in stubs yet (services just throw `NotImplementedException`).

**Ticket schema** (`tickets` collection):
```ts
{
  id: string;           // nanoid with "tck_" prefix, unique index
  createdAt: Date;
  updatedAt: Date;
  userId: string;
  originalText: string;
  category: 'login' | 'billing' | 'bug' | 'other';
  priority: 'low' | 'medium' | 'high' | 'critical';
  requiresApproval: boolean;
  approvalReason?: string;
  summary: string;
  nextSteps: string[];
  sources: Array<{ id: string; snippet: string; score: number }>;
  runId: string;
}
```

**Run schema** (`runs` collection):
```ts
{
  id: string;           // nanoid with "run_" prefix, unique index
  createdAt: Date;
  input: { userId: string; text: string; context?: Record<string, string> };
  toolCallProposals: Array<{ toolName: string; args: Record<string, unknown>; rawLlmOutput: string }>;
  schemaValidationResult: { valid: boolean; errors?: string[] };
  policyDecision: { originalPriority: string; finalPriority: string; requiresApproval: boolean; reason: string };
  retrievalResults: Array<{ query: string; chunks: Array<{ id: string; score: number; snippet: string }> }>;
  finalOutput: Record<string, unknown>;
  tokenUsage: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
}
```

### Docker
- `Dockerfile`: multi-stage build (builder stage: install + build; runtime stage: Node 20 Alpine, copy `dist/` and `node_modules/`)
- `docker-compose.yml`: two services:
  - `api`: builds from `Dockerfile`, port `3000:3000`, env `MONGODB_URI=mongodb://mongo:27017/support-triage`, depends on `mongo`
  - `mongo`: `mongo:7`, named volume `mongo-data`
- `.env.example`: documents all env vars with defaults:
  ```
  MONGODB_URI=mongodb://localhost:27017/support-triage
  OPENAI_API_KEY=
  RAG_CONFIDENCE_THRESHOLD=0.15
  INTENT_CONFIDENCE_THRESHOLD=0.6
  PORT=3000
  ```

### App configuration
- Use `@nestjs/config` (`ConfigModule.forRoot({ isGlobal: true })`) so all services can inject `ConfigService`
- `PORT` env var controls listen port (default 3000)

---

## Out of scope (M1)
- Any real LLM calls
- RAG / document ingestion
- Guardrails logic
- Rate limiting (added in M5)
- Tests (added in M5)
- Actual ticket/run persistence (services throw `NotImplementedException`)

---

## Affected files
_Greenfield — no existing files to modify._

---

## New files

| File | Purpose |
|---|---|
| `package.json` | All runtime + dev dependencies |
| `tsconfig.json` | Strict TS config |
| `nest-cli.json` | NestJS CLI source root |
| `.env.example` | Env var documentation |
| `Dockerfile` | Multi-stage Node 20 build |
| `docker-compose.yml` | API + MongoDB |
| `src/main.ts` | Bootstrap NestJS app, ValidationPipe, listen on PORT |
| `src/app.module.ts` | Root module: ConfigModule, MongooseModule, feature modules |
| `src/health/health.controller.ts` | GET /health → `{ status: "ok" }` |
| `src/triage/triage.module.ts` | Module declaration |
| `src/triage/triage.controller.ts` | POST /triage stub |
| `src/triage/triage.service.ts` | Stub: throws NotImplementedException |
| `src/triage/dto/triage-request.dto.ts` | class-validator DTO |
| `src/triage/dto/triage-response.dto.ts` | Response TypeScript types |
| `src/tickets/tickets.module.ts` | Module declaration |
| `src/tickets/tickets.controller.ts` | GET /tickets/:id stub |
| `src/tickets/tickets.service.ts` | Stub: throws NotImplementedException |
| `src/tickets/schemas/ticket.schema.ts` | Mongoose schema + Document type |
| `src/runs/runs.module.ts` | Module declaration |
| `src/runs/runs.controller.ts` | GET /runs/:id stub |
| `src/runs/runs.service.ts` | Stub: throws NotImplementedException |
| `src/runs/schemas/run.schema.ts` | Mongoose schema + Document type |

**Total: 22 new files**

---

## Patterns to mirror

1. **NestJS feature module convention**: each domain folder contains `<domain>.module.ts`, `<domain>.controller.ts`, `<domain>.service.ts`. Module declares controller + service as providers, exports service for cross-module use. Follow [NestJS docs module pattern](https://docs.nestjs.com/modules) exactly — no barrel `index.ts` files.

2. **`@nestjs/mongoose` schema pattern**: define schema with `@Schema({ timestamps: true })` decorator on a class, export `SchemaFactory.createForClass()`, inject in module with `MongooseModule.forFeature([{ name: Ticket.name, schema: TicketSchema }])`. Use `HydratedDocument<T>` for the document type.

3. **`@nestjs/config` pattern**: `ConfigModule.forRoot({ isGlobal: true })` in `AppModule`. Services inject `ConfigService` and call `configService.get<string>('OPENAI_API_KEY')`. Never use `process.env` directly in service files.

---

## Implementation notes

- `nanoid` v4+ is ESM-only; use dynamic import or pin to `nanoid@3` (CJS). Pin to v3 to avoid ESM/CJS issues in NestJS.
- In `tsconfig.json` set `"module": "commonjs"` and `"target": "ES2021"` — NestJS default. Do NOT use ESM modules.
- Health controller needs no module of its own — register it directly in `AppModule`.
- `MongooseModule.forRootAsync` with `ConfigService` injection:
  ```ts
  MongooseModule.forRootAsync({
    imports: [ConfigModule],
    useFactory: (cfg: ConfigService) => ({ uri: cfg.get('MONGODB_URI') }),
    inject: [ConfigService],
  })
  ```
- Stub services should use `throw new NotImplementedException()` so M2–M4 patches are clear replacements, not hidden skips.
- `docker-compose.yml` should define a healthcheck on the mongo service so the API waits for it: `healthcheck: { test: ["CMD","mongosh","--eval","db.adminCommand('ping')"], interval: 5s, retries: 5 }`

---

## Validation criteria

1. `npm run build` completes with 0 TypeScript errors
2. `docker-compose up --build` starts both services within 60 seconds
3. `GET http://localhost:3000/health` returns HTTP 200 with body `{ "status": "ok" }`
4. `POST http://localhost:3000/triage` with valid body returns HTTP 501
5. `GET http://localhost:3000/tickets/any-id` returns HTTP 501
6. `GET http://localhost:3000/runs/any-id` returns HTTP 501
7. `POST http://localhost:3000/triage` with missing `text` field returns HTTP 400 with `message` array listing the validation error
8. MongoDB container is reachable from the API container (no connection error in logs)

---

## Test cases

### TC-M1-1: Health endpoint
**Input:** `GET /health`
**Expected:** HTTP 200, `{ "status": "ok" }`

### TC-M1-2: Stub endpoints exist
**Input:** `POST /triage` with `{ "userId": "u1", "text": "test" }`
**Expected:** HTTP 501 (not 404 — route is registered, just not implemented)

### TC-M1-3: DTO validation — missing required field
**Input:** `POST /triage` with `{ "userId": "u1" }` (no `text`)
**Expected:** HTTP 400, response body contains `message` array with entry mentioning `text`

### TC-M1-4: DTO validation — extra fields rejected
**Input:** `POST /triage` with `{ "userId": "u1", "text": "test", "extraField": "x" }`
**Expected:** HTTP 400 (forbidNonWhitelisted)

### TC-M1-5: MongoDB connection on startup
**Condition:** `docker-compose up --build` with no `MONGODB_URI` override
**Expected:** No `MongooseError` or `ECONNREFUSED` in API container logs; API reaches "Application is running on port 3000"
