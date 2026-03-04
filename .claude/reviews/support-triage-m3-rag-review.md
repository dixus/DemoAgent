# Review: support-triage-m3-rag

**Date:** 2026-03-04
**Reviewer:** Claude Code (automated multi-role review)
**Spec:** `.claude/specs/support-triage-m3-rag.md`

---

## Summary

**PASS**

The M3 RAG implementation is complete and correct. All six spec requirements are satisfied: SOP documents exist with sufficient content, BM25Service implements the algorithm faithfully with correct parameters (k1=1.5, b=0.75, IDF formula), RagService chunks and indexes on startup, LlmService now injects RagService directly (Option A), retrievalResults are populated in both the real-LLM and mock paths, and the run trace is correctly updated. Three minor issues found — none are blockers.

---

## Issues

### 1. [minor] Weak test assertion in `bm25.service.spec.ts:52`

```ts
expect(results.every((r) => r.score === 0)).toBe(true);
```

When no corpus terms match the query, `score()` returns `[]` (empty array). `[].every(pred)` is vacuously true, so this assertion passes but proves nothing about the shape or score values. Should be `expect(results).toEqual([])`.

**File:** [src/rag/bm25.service.spec.ts](src/rag/bm25.service.spec.ts#L53)

---

### 2. [minor] `ticket.sources` score is hardcoded to `0` in `triage.service.ts:47`

```ts
// TODO M3: join score from RAG response
sources: draft.sources.map((s) => ({ id: s.id, snippet: s.snippet, score: 0 })),
```

Scores in the ticket document are always `0`. The RAG score is available in `retrievalResults` in the run trace (correctly populated), but it is not joined back into the ticket sources. No spec validation criterion explicitly tests this field's value, and the TODO comment is acknowledged — but the gap means the `score` column in the ticket is meaningless until fixed.

**File:** [src/triage/triage.service.ts](src/triage/triage.service.ts#L46-L47)

---

### 3. [minor] `RagModule` imported redundantly in `AppModule`

`AppModule` now imports `RagModule` directly. However, `RagModule` is already transitively available via `AppModule → TriageModule → LlmModule → RagModule`. NestJS deduplicates modules so `onModuleInit` runs only once — no double-indexing occurs. The import follows the spec's "Affected files" table instruction, so it is spec-compliant. It can be removed without breaking anything.

**File:** [src/app.module.ts](src/app.module.ts#L20)

---

## Suggestions (non-blocking)

- **TC-M3-5 not unit-tested.** The spec test case for "retrieve_sop tool call populates run trace" (TC-M3-5) has no corresponding test. The implementation is correct, but an integration or unit test using the mock LLM path (`OPENAI_API_KEY` unset) would give confidence. Both the mock path and real-LLM path populate `retrievalResults` correctly in code, but it is untested.

- **`maxScore` stripped from tool result.** `executeTool` returns `{ docs }` (without `maxScore`) to the LLM message loop. `maxScore` is computed in `RagService.retrieve()` but dropped before it can be stored in the run trace. M4 escalation logic will need to derive max from `retrievalResults[i].chunks` scores or call retrieve again. This is a design note for M4, not a M3 defect.

---

## Validation Criteria Checklist

| # | Criterion | Status |
|---|-----------|--------|
| 1 | Startup log `"RAG: indexed <N> chunks from 3 documents"` (N ≥ 6) | **MET** — `RagService.onModuleInit` logs exactly this message; 3 files × 4 sections each = 12 chunks |
| 2 | `POST /triage` returns `ticket.sources` with ≥1 entry where `id` contains `"login-issues"` | **MET** — mock path calls `ragService.retrieve(input.text, 5)` and maps docs to sources; real-LLM path relies on LLM compose_ticket referencing retrieved docs |
| 3 | `GET /runs/:runId` shows `retrievalResults[0].chunks` with ≥1 chunk having `score > 0` | **MET** — both paths populate `retrievalResults` with chunk scores from BM25 |
| 4 | Unrelated query returns sources empty or all `score < 0.5` | **MET** — BM25 returns `[]` for unmatched terms; spec and test accept empty array |
| 5 | `Bm25Service.score("password reset", 5)` unit test returns `login-issues/password-reset/0` with highest score | **MET** — `bm25.service.spec.ts` TC-M3-4 covers this exactly |
