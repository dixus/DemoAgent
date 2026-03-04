# Spec: M3 — RAG (BM25 Document Ingestion + Retrieval)

**Part of:** [cloud-native-support-triage-agent.md](cloud-native-support-triage-agent.md)
**Depends on:** M2 complete — `retrieve_sop` tool call returns empty docs; this milestone makes it real
**Pipeline position:** M3 of 5

---

## Goal
Ingest local SOP Markdown files at startup, build a BM25 index over paragraph chunks, and serve real scored results when the LLM calls `retrieve_sop` — so every triage response includes meaningful source citations.

---

## Requirements

### SOP documents
Three seed Markdown files in `data/sop/`:
- `login-issues.md` — covers: password reset, 2FA configuration, SSO problems, locked accounts
- `billing.md` — covers: invoice queries, plan upgrades, refund requests, payment failures
- `service-outage.md` — covers: outage detection, escalation procedure, status page, SLA response times

Each file must have ≥3 sections (H2 headings) with substantive content (≥100 words per section) so chunking produces meaningful retrievable units.

### Chunking strategy
- Split each document by H2 headings first (`## ...`)
- Within each heading section, further split by blank-line-separated paragraphs if section exceeds ~600 words
- Assign each chunk a stable ID: `<filename-without-ext>/<heading-slug>/<chunk-index>` (e.g. `login-issues/password-reset/0`)
- Store: `{ id, docId (filename), heading, text, wordCount }`

### BM25Service
Pure service with no external I/O after init. Exposes:
```ts
class Bm25Service {
  buildIndex(chunks: Chunk[]): void
  score(query: string, topK: number): ScoredChunk[]
}
```
BM25 parameters: `k1 = 1.5`, `b = 0.75`

Algorithm:
1. Tokenize: lowercase, split on `\W+`, remove stopwords (a minimal English set: `["the","a","an","is","in","of","to","and","or","for","with","that","this","it","was"]`)
2. Build inverted index: `term → Map<chunkId, tf>`
3. Compute IDF per term: `ln((N - df + 0.5) / (df + 0.5) + 1)` where N = total chunks
4. `score(query)`: tokenize query, for each matching chunk sum `IDF(t) × (tf × (k1+1)) / (tf + k1 × (1 - b + b × chunkLen / avgChunkLen))`
5. Return top_k sorted by score descending, each with `{ id, docId, snippet: text.slice(0, 250), score }`

### RagService
- `OnModuleInit`: read all `*.md` files from `data/sop/`, chunk them, build BM25 index
- Method: `retrieve(query: string, topK = 5): Promise<ScoredChunk[]>`
  - Calls `Bm25Service.score(query, topK)`
  - Returns scored chunks (score may be 0 if no terms match)
- Log at startup: `"RAG: indexed <N> chunks from <M> documents"`

### Wire retrieve_sop into LlmService
In `LlmService`, when the LLM calls `retrieve_sop`:
- Call `this.ragService.retrieve(args.query, 5)`
- Return `{ docs: scoredChunks }` as the tool result
- Append these results to `retrievalResults` in the run trace

### Run trace update
`retrievalResults` in `RunsService` entry must now be populated:
```ts
{ query: string; chunks: Array<{ id: string; score: number; snippet: string }> }[]
```

### Escalation hook (data only — logic in M4)
`RagService.retrieve()` should also return the max score alongside the docs so M4's escalation logic can check it without a second call:
```ts
{ docs: ScoredChunk[]; maxScore: number }
```

---

## Out of scope (M3)
- Escalation decisions based on retrieval score (threshold check added in M4)
- Real vector embeddings / OpenAI embeddings API
- Elasticsearch
- Category-based retrieval filtering (the `filters` arg is accepted but ignored in M3)

---

## Affected files

| File | Change |
|---|---|
| `src/llm/llm.service.ts` | Replace stub `retrieve_sop` handler: call `RagService.retrieve()`, populate `retrievalResults` |
| `src/triage/triage.service.ts` | Inject `RagService` (pass to `LlmService`) or let `LlmService` inject it directly |
| `src/app.module.ts` | Import `RagModule` |

---

## New files

| File | Purpose |
|---|---|
| `src/rag/rag.module.ts` | Module: provides `RagService` + `Bm25Service`, exports `RagService` |
| `src/rag/rag.service.ts` | Ingestion on init, `retrieve()` method |
| `src/rag/bm25.service.ts` | Pure BM25 implementation |
| `data/sop/login-issues.md` | SOP document: login, 2FA, SSO, locked accounts |
| `data/sop/billing.md` | SOP document: invoices, plans, refunds, payments |
| `data/sop/service-outage.md` | SOP document: outage response, escalation, SLA |

**Total: 6 new files + 3 modified**

---

## Patterns to mirror

1. **`src/runs/runs.service.ts`** (from M1): `@Injectable()` + `OnModuleInit`. `RagService` uses the same pattern — `onModuleInit()` runs doc ingestion. Keep I/O in `onModuleInit`, keep BM25 computation in `Bm25Service`.

2. **`src/llm/llm.service.ts`** (from M2): tool executor pattern — switch on `toolName`, call the appropriate local handler, return JSON-serializable result. The `retrieve_sop` case follows this same dispatcher pattern.

3. **Separation of concerns**: `Bm25Service` is pure computation (no NestJS decorators needed beyond `@Injectable()`), no file I/O — it receives `Chunk[]` from `RagService`. This makes `Bm25Service` unit-testable without mocking the filesystem.

---

## Implementation notes

### File path for SOP documents
Use `path.join(process.cwd(), 'data', 'sop')` — `process.cwd()` is the project root in both development and Docker. Do NOT use `__dirname` (breaks with NestJS dist output structure).

### Tokenizer stopword list
Keep it small and hardcoded — 15 words is enough for a demo. Do not pull in an NLP library.

### Score normalisation
Do NOT normalise scores to 0–1. Return raw BM25 scores. The escalation threshold in M4 uses the raw value (calibrated against the BM25 formula). Typical BM25 scores for good matches in a small corpus are 2–8; poor matches score 0–0.5.

### Index rebuild
No hot-reload needed. Index is built once on startup. If `data/sop/` is empty, log a warning and serve `retrieve_sop` calls with `{ docs: [], maxScore: 0 }`.

### Passing RagService to LlmService
Two valid approaches:
- **Option A (preferred)**: `LlmService` injects `RagService` directly (add `RagModule` to `LlmModule` imports)
- **Option B**: `TriageService` calls `RagService` and passes results as a parameter to LlmService

Use Option A — keeps `TriageService` as a thin orchestrator and the LLM loop self-contained.

### SOP document content guidance
`login-issues.md` must contain the words: "2FA", "two-factor", "password reset", "SSO", "locked" — so a query like "login broken 2FA" scores ≥ 1.0 on at least one chunk. This is required for TC-M3-2 to pass.

---

## Validation criteria

1. App startup log contains `"RAG: indexed <N> chunks from 3 documents"` (N ≥ 6)
2. `POST /triage` with `{ "text": "Login geht nicht, 2FA hängt" }` returns `ticket.sources` with ≥1 entry where `id` contains `"login-issues"`
3. `GET /runs/:runId` from the above request contains `retrievalResults[0].chunks` array with ≥1 chunk having `score > 0`
4. `POST /triage` with an unrelated query (e.g. `"quantum decoherence"`) returns `sources` that is either empty or all entries have score < 0.5 (confirming BM25 does not hallucinate relevance)
5. `Bm25Service.score("password reset", 5)` called directly in a unit test returns the `login-issues/password-reset/0` chunk with the highest score

---

## Test cases

### TC-M3-1: RAG startup indexing
**Condition:** `data/sop/` contains 3 Markdown files, each with ≥3 H2 sections
**Expected:** `RagService.retrieve("any query", 5)` returns without error; result is an array (possibly with 0-score items)

### TC-M3-2: Relevant query returns matching chunk
**Input:** `RagService.retrieve("2FA login problem", 5)`
**Expected:**
- Returns ≥1 chunk with `id` containing `"login-issues"`
- Top chunk `score > 1.0`

### TC-M3-3: No-match query returns low scores
**Input:** `RagService.retrieve("quantum photon entanglement", 5)`
**Expected:** All returned chunks have `score < 0.5` (or `docs` is empty if corpus has no matching terms)

### TC-M3-4: BM25 score function — unit
**Input:** Build index on 3 chunks: A (contains "password reset" ×3), B (contains "billing invoice" ×2), C (contains "outage down" ×1)
**Query:** `"password reset"`
**Expected:** Chunk A has highest score; `score(A) > score(B)` and `score(A) > score(C)`

### TC-M3-5: Retrieve_sop tool call populates run trace
**Input:** `POST /triage` with login-related text (mock or real LLM)
**Expected:** `GET /runs/:id` shows `retrievalResults[0].query` is non-empty and `chunks` is non-empty array

### TC-M3-6: Empty SOP directory
**Condition:** `data/sop/` is empty
**Expected:** App starts without crashing; `retrieve()` returns `{ docs: [], maxScore: 0 }` without throwing
