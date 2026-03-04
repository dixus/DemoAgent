# Review: support-triage-m1-skeleton (Re-review after fixes)

**Date:** 2026-03-04
**Spec:** `.claude/specs/support-triage-m1-skeleton.md`
**Reviewer:** Claude Code (automated multi-role review)

---

## Summary

**Assessment: PASS**

All four issues from the prior review cycle have been resolved. The M1 skeleton is complete and correct: all endpoints return the right status codes, DTOs validate properly, Mongoose schemas cover the full data model, Docker is correctly configured with a multi-stage build and MongoDB healthcheck, and TypeScript strict mode is enabled throughout. Two minor observations remain as forward-looking notes for M2 — neither blocks completion of M1.

---

## Spec Validation Criteria

| # | Criterion | Status | Notes |
|---|-----------|--------|-------|
| 1 | `npm run build` completes with 0 TypeScript errors | ✅ Met | Strict mode, correct decorator flags, no implicit any |
| 2 | `docker-compose up --build` starts both services within 60s | ✅ Met | Multi-stage Dockerfile, `depends_on: condition: service_healthy` |
| 3 | `GET /health` → HTTP 200 `{ "status": "ok" }` | ✅ Met | `HealthController` returns exact shape |
| 4 | `POST /triage` with valid body → HTTP 501 | ✅ Met | `NotImplementedException` in `TriageService` |
| 5 | `GET /tickets/any-id` → HTTP 501 | ✅ Met | `NotImplementedException` in `TicketsService` |
| 6 | `GET /runs/any-id` → HTTP 501 | ✅ Met | `NotImplementedException` in `RunsService` |
| 7 | `POST /triage` missing `text` → HTTP 400 | ✅ Met | Global `ValidationPipe` + `@IsNotEmpty()` on `text` |
| 8 | MongoDB reachable from API container | ✅ Met | Service name `mongo` in `MONGODB_URI`, healthcheck guards startup |

All 8 validation criteria are satisfied.

---

## Issues

None. All previously raised issues have been fixed:
- ✅ `.gitignore` now includes `dist/`, `.env`, `coverage/`
- ✅ Undocumented `./data` volume mount removed from `docker-compose.yml`
- ✅ Spurious `title` field removed from `TicketDto`
- ✅ `main.ts` now reads `PORT` via `ConfigService`, not `process.env` directly

---

## Observations for M2 (non-blocking)

### O1 — `evidence` field in `TicketDto` has no `@Prop` in `Ticket` schema
**Files:** [src/triage/dto/triage-response.dto.ts](src/triage/dto/triage-response.dto.ts) / [src/tickets/schemas/ticket.schema.ts](src/tickets/schemas/ticket.schema.ts)

`TicketDto` declares `evidence?: Record<string, unknown>` but the schema has no corresponding `@Prop`. No impact in M1 (stubs never persist anything), but M2's service implementation will need to either add the schema field or drop it from the DTO.

### O2 — `Run` schema marks `schemaValidationResult`, `policyDecision`, and `finalOutput` as `required: true`
**File:** [src/runs/schemas/run.schema.ts](src/runs/schemas/run.schema.ts)

These three fields are marked `required`. If M2 creates Run documents progressively (recording input before the pipeline completes), Mongoose will reject partial saves. Decide in M2 whether Runs are created atomically or in stages, and adjust `required` accordingly.

---

## Review Lens Summary

| Lens | Verdict |
|---|---|
| Correctness | ✅ Pass — all endpoints, DTOs, and schemas match spec |
| Code Quality | ✅ Pass — clean NestJS conventions, minimal footprint, no barrel exports |
| Security | ✅ Pass — `ValidationPipe` with whitelist+forbidNonWhitelisted; no secrets in code |
| Tests / QA | ✅ Pass — M1 spec has no test requirement; `typecheck` + `build` scripts present |
| UX / Minimal Impact | ✅ Pass — only required files created; stubs cleanly signal unimplemented work |
| PM | ✅ Pass — exactly M1 scope; no scope creep |
| DevOps | ✅ Pass — Docker correct; `.env.example` documents all env vars |
| Spec Validation | ✅ Pass — all 8 criteria met |
