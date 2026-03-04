# Spec: M2 — OpenAI Tool Calling Loop

**Part of:** [cloud-native-support-triage-agent.md](cloud-native-support-triage-agent.md)
**Depends on:** M1 skeleton complete and passing validation criteria
**Pipeline position:** M2 of 5

---

## Goal
Replace the `POST /triage` stub with a working OpenAI tool-calling loop: the LLM proposes tool calls, the system executes them locally and feeds results back, and the loop terminates when `compose_ticket` is called — producing a structurally complete (but not yet guardrailed) triage response.

---

## Requirements

### LlmService
- Inject OpenAI client using `OPENAI_API_KEY` from `ConfigService`; model configurable via `OPENAI_MODEL` env (default `gpt-4o`)
- Method: `runTriagePipeline(input: TriageInput, ragService: RagService): Promise<PipelineResult>`
  - Builds initial messages array with a system prompt and user message
  - Sends to OpenAI with `tools` array and `tool_choice: "auto"`
  - Loops on tool call responses: executes each tool locally, appends `tool` role messages, re-submits
  - Loop terminates when: finish_reason is `"stop"`, OR `compose_ticket` tool has been called, OR iteration count ≥ 6
  - Returns `PipelineResult`: `{ toolCallProposals, finalTicketDraft, tokenUsage }`

### Tool definitions (`tools.definition.ts`)
Export an array of OpenAI `ChatCompletionTool` objects for all four tools:

1. **`classify_intent`**
   - Args: `text: string`, `context: { product?: string, tier?: string }`
   - Returns: `{ category: "login"|"billing"|"bug"|"other", confidence: number (0-1), entities: string[] }`

2. **`propose_priority`**
   - Args: `text: string`, `context: { product?: string, tier?: string }`, `classification: { category, confidence }`
   - Returns: `{ priority: "low"|"medium"|"high"|"critical", affectedUsers: number, impact: "none"|"degraded"|"service_down", rationale: string }`

3. **`retrieve_sop`**
   - Args: `query: string`, `filters?: { category?: string }`
   - Returns: `{ docs: Array<{ id: string, snippet: string, score: number }> }`
   - Note: this tool is **executed by the system** (calls RagService) — LLM receives actual retrieval results

4. **`compose_ticket`**
   - Args: `title: string`, `category: string`, `priority: string`, `affectedUsers: number`, `impact: string`, `summary: string`, `nextSteps: string[]`, `sources: Array<{ id: string, snippet: string }>`, `requiresApproval?: boolean`
   - Returns: the args echoed back as confirmation (system validates and stores)

### System prompt
```
You are a support triage agent. Analyze the user's support request and call the tools in this order:
1. classify_intent — identify category and confidence
2. propose_priority — determine urgency and affected scope
3. retrieve_sop — find relevant SOPs (use the category as query)
4. compose_ticket — assemble the final structured ticket

Call tools sequentially. Do not produce any free-form text — only tool calls.
```

### Tool execution (local handlers)
When the LLM calls a tool, the system executes it:
- `classify_intent`: return mock response `{ category: "other", confidence: 0.5, entities: [] }` in M2 (RAG not wired yet)
- `propose_priority`: return mock response `{ priority: "medium", affectedUsers: 1, impact: "none", rationale: "default" }`
- `retrieve_sop`: call `RagService.retrieve(query, 5)` — but in M2, RagService is a stub returning `{ docs: [] }`
- `compose_ticket`: validate args (basic type check only in M2), return `{ success: true }`

### TriageService wiring
Replace the stub in `triage.service.ts`:
- Call `LlmService.runTriagePipeline()`
- Capture `PipelineResult`
- Build ticket from `finalTicketDraft` (no guardrails yet — pass through as-is)
- Persist ticket + run via `TicketsService.create()` + `RunsService.create()`
- Return `{ runId, ticket }` response

### Mock mode (no API key)
- If `OPENAI_API_KEY` is not set: `LlmService` returns a hard-coded `PipelineResult` fixture so the app works end-to-end without a real key
- Log a warning: `"OPENAI_API_KEY not set — using mock LLM responses"`

---

## Out of scope (M2)
- Schema validation (zod) on tool args — added in M4
- Policy gate — added in M4
- Escalation / two-phase critical — added in M4
- Real RAG retrieval — added in M3 (retrieve_sop returns empty docs in M2)
- Rate limiting — added in M5
- Tests — added in M5

---

## Affected files

| File | Change |
|---|---|
| `src/triage/triage.service.ts` | Replace stub: call LlmService + RagService, persist ticket + run, return response |
| `src/triage/triage.module.ts` | Import `RagModule` |

Note: `LlmModule` is imported in `TriageModule` (not `AppModule`) — AppModule import is redundant since LlmService is only consumed within TriageModule scope.

---

## New files

| File | Purpose |
|---|---|
| `src/llm/llm.module.ts` | Module: provides and exports `LlmService` |
| `src/llm/llm.service.ts` | OpenAI client, tool call loop, mock fallback |
| `src/llm/tools.definition.ts` | OpenAI tool JSON schemas for all 4 tools |
| `src/rag/rag.service.ts` | RagService stub — `retrieve()` returns `{ docs: [] }` in M2; replaced in M3 |
| `src/rag/rag.module.ts` | Module: provides and exports `RagService` |

**Total: 5 new files + 2 modified**

---

## Patterns to mirror

1. **`src/triage/triage.service.ts`** (from M1): pipeline orchestrator pattern — inject dependencies, call them in sequence, aggregate results. `LlmService` follows the same injectable service shape.

2. **`src/tickets/tickets.service.ts`** (from M1): `@Injectable()` class with constructor-injected dependencies (`ConfigService`, Mongoose model). `LlmService` injects `ConfigService` for the API key and model name in the same pattern.

3. **OpenAI Node SDK tool call loop** — canonical pattern:
   ```ts
   const messages = [...];
   for (let i = 0; i < MAX_ITER; i++) {
     const response = await openai.chat.completions.create({ model, messages, tools });
     if (response.choices[0].finish_reason === 'stop') break;
     const toolCalls = response.choices[0].message.tool_calls ?? [];
     messages.push(response.choices[0].message);
     for (const tc of toolCalls) {
       const result = await executeToolCall(tc);
       messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(result) });
     }
   }
   ```

---

## Implementation notes

### PipelineResult type
```ts
interface PipelineResult {
  toolCallProposals: Array<{ toolName: string; args: Record<string, unknown>; rawLlmOutput: string }>;
  finalTicketDraft: TicketDraft | null;
  tokenUsage: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
}
```

### TicketDraft type
```ts
interface TicketDraft {
  title: string;
  category: string;
  priority: string;
  affectedUsers: number;
  impact: string;
  summary: string;
  nextSteps: string[];
  sources: Array<{ id: string; snippet: string }>;
  requiresApproval?: boolean;
}
```

### Mock fixture
When `OPENAI_API_KEY` is absent, return:
```ts
{
  toolCallProposals: [
    { toolName: 'classify_intent', args: { text: input.text }, rawLlmOutput: '...' },
    { toolName: 'propose_priority', args: { ... }, rawLlmOutput: '...' },
    { toolName: 'retrieve_sop', args: { query: 'general' }, rawLlmOutput: '...' },
    { toolName: 'compose_ticket', args: { title: '[MOCK] Support Request', category: 'other', priority: 'medium', affectedUsers: 1, impact: 'none', summary: input.text, nextSteps: ['Review manually'], sources: [] }, rawLlmOutput: '...' },
  ],
  finalTicketDraft: { title: '[MOCK] Support Request', category: 'other', priority: 'medium', ... },
  tokenUsage: null
}
```

### Token usage
Extract from `response.usage`: `{ prompt_tokens → promptTokens, completion_tokens → completionTokens, total_tokens → totalTokens }`. Store null if unavailable.

### RunsService.create() call
At end of pipeline, `TriageService` calls `RunsService.create({ id: runId, input, toolCallProposals, schemaValidationResult: { valid: true }, policyDecision: { ... placeholder ... }, retrievalResults: [], finalOutput: responsePayload, tokenUsage })`. The schema/policy/retrieval fields are placeholders in M2 — they get real values in M3/M4.

---

## Validation criteria

1. `POST /triage` with valid body returns HTTP 200 (not 501) with fields `runId` and `ticket`
2. `ticket` contains `id` (prefixed `tck_`), `category`, `priority`, `summary`, `sources` (array, may be empty in M2)
3. `GET /runs/:runId` returns the run trace with `toolCallProposals` array containing ≥1 entry
4. `GET /tickets/:ticketId` returns the persisted ticket
5. App starts and handles `POST /triage` without `OPENAI_API_KEY` set (mock mode — returns mock ticket, logs warning)
6. With a real `OPENAI_API_KEY`, the LLM actually calls `compose_ticket` before the loop ends (verifiable in run trace)

---

## Test cases

### TC-M2-1: Happy path (mock mode)
**Setup:** `OPENAI_API_KEY` not set
**Input:** `POST /triage` with `{ "userId": "u1", "text": "Login broken" }`
**Expected:**
- HTTP 200
- `ticket.id` starts with `tck_`
- `runId` starts with `run_`
- `run.toolCallProposals` length ≥ 1

### TC-M2-2: Run trace persisted
**Setup:** After TC-M2-1
**Input:** `GET /runs/<runId from TC-M2-1>`
**Expected:** HTTP 200, `toolCallProposals` matches what was returned in triage response

### TC-M2-3: Ticket persisted
**Setup:** After TC-M2-1
**Input:** `GET /tickets/<ticket.id from TC-M2-1>`
**Expected:** HTTP 200, `category` and `priority` match the triage response

### TC-M2-4: Unknown ticket ID
**Input:** `GET /tickets/nonexistent-id`
**Expected:** HTTP 404

### TC-M2-5: Loop termination (real API, integration)
**Setup:** Real `OPENAI_API_KEY`
**Verification:** Run trace `toolCallProposals` includes an entry with `toolName: "compose_ticket"` — confirms loop ran to completion, not short-circuited
