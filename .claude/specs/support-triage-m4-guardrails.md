# Spec: M4 — Guardrails (Schema Validation + Policy Gate + Escalation)

**Part of:** [cloud-native-support-triage-agent.md](cloud-native-support-triage-agent.md)
**Depends on:** M3 complete — RAG retrieval returns real scores used by escalation logic
**Pipeline position:** M4 of 5

---

## Goal
Enforce all three guardrail layers — Zod schema validation of LLM tool args (with one retry), deterministic policy gate (no auto-critical), and two-phase critical handling — so that no response violates the PRD acceptance criteria regardless of what the LLM proposes.

---

## Requirements

### GR1 — Schema Validation (`SchemaValidationService`)
Validates tool call arguments **before** the system executes any tool.

Zod schemas per tool:

```ts
// classify_intent args
z.object({
  text: z.string().min(1),
  context: z.object({ product: z.string().optional(), tier: z.string().optional() }).optional(),
})

// propose_priority args
z.object({
  text: z.string().min(1),
  context: z.object({ product: z.string().optional(), tier: z.string().optional() }).optional(),
  classification: z.object({ category: z.string(), confidence: z.number() }).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  affectedUsers: z.number().int().min(1).optional(),
  impact: z.enum(['none', 'degraded', 'service_down']).optional(),
  rationale: z.string().optional(),
})

// retrieve_sop args
z.object({
  query: z.string().min(1),
  filters: z.object({ category: z.string().optional() }).optional(),
})

// compose_ticket args — strictest validation
z.object({
  title: z.string().min(5).max(200),
  category: z.enum(['login', 'billing', 'bug', 'other']),
  priority: z.enum(['low', 'medium', 'high', 'critical']),
  affectedUsers: z.number().int().min(1),
  impact: z.enum(['none', 'degraded', 'service_down']),
  summary: z.string().min(10),
  nextSteps: z.array(z.string()).min(1),
  sources: z.array(z.object({ id: z.string(), snippet: z.string() })),
  requiresApproval: z.boolean().optional(),
})
```

Behaviour:
- `validate(toolName, args)` returns `{ valid: boolean; errors: string[] }`
- On failure in `LlmService` tool loop: inject correction message and retry **once**:
  ```
  "Tool call validation failed for <toolName>: <errors>. Please correct the arguments and call the tool again."
  ```
- If still invalid after retry: return `{ status: "need_clarification", question: "Could you provide more details about your request?" }` — no ticket persisted
- Record `schemaValidationResult` in run trace: `{ valid: false, errors: [...] }` for first attempt; `{ valid: true }` if retry succeeded

### GR2 — Policy Gate (`PolicyGateService`)
Deterministic, synchronous. Applied to `compose_ticket` args **after** schema validation passes.

Input: `{ priority: string, affectedUsers: number, impact: string, context: { tier?: string } }`
Output: `{ finalPriority: string, requiresApproval: boolean, reason: string, originalPriority: string }`

Rules (in order):
1. If `priority === "critical"` → apply GR3 (two-phase), never pass critical through
2. If `priority === "high"` AND (`affectedUsers < 10` AND `impact !== "service_down"`) → downgrade to `"medium"`, `requiresApproval: false`
3. All other priorities pass through unchanged, `requiresApproval: false`

**GR3 — Two-Phase Critical** (within PolicyGateService):
- Input priority `"critical"` → always return:
  - `finalPriority: "high"`
  - `requiresApproval: true`
  - `reason: "Critical priority requires human approval before escalation"`
  - `evidence: { proposedPriority: "critical", affectedUsers, impact, tier }`
- No exceptions — critical never passes through in MVP

**Single-user rule**: if `affectedUsers === 1` → cap priority at `"medium"` regardless of other factors, `requiresApproval: false`

### Escalation logic (in `TriageService`)
After the LLM loop completes, before returning, check escalation conditions:

```ts
const escalate =
  ragResult.maxScore < RAG_CONFIDENCE_THRESHOLD ||
  classification.confidence < INTENT_CONFIDENCE_THRESHOLD;

if (escalate && !ticketDraft) {
  return { status: "need_clarification", question: generateClarifyingQuestion(input) };
}
if (escalate && ticketDraft) {
  ticket.requiresApproval = true;
  ticket.approvalReason = "Low retrieval confidence or low intent confidence";
}
```

`generateClarifyingQuestion`: returns `"Could you describe which system or feature is affected and how many users are impacted?"` (static for MVP).

Thresholds from env:
- `RAG_CONFIDENCE_THRESHOLD` (default `0.15`) — min acceptable maxScore from retrieval
- `INTENT_CONFIDENCE_THRESHOLD` (default `0.6`) — min acceptable confidence from `classify_intent`

### Run trace — policyDecision field
Populate fully in M4:
```ts
policyDecision: {
  originalPriority: string;    // what LLM proposed
  finalPriority: string;       // after policy gate
  requiresApproval: boolean;
  reason: string;
  evidence?: Record<string, unknown>;  // for GR3 cases
}
```

### Response shape — approvalReason + evidence
When `requiresApproval: true`, the `POST /triage` response ticket should include:
```ts
{
  ...ticket,
  approvalReason?: string;
  evidence?: { proposedPriority?: string; affectedUsers?: number; impact?: string; tier?: string };
}
```

---

## Out of scope (M4)
- Rate limiting — added in M5
- Tests — added in M5 (though the policy gate is designed to be unit-testable)
- Any UI or human approval workflow

---

## Affected files

| File | Change |
|---|---|
| `src/llm/llm.service.ts` | Add schema validation call before each tool execution; add correction retry; handle `need_clarification` exit |
| `src/triage/triage.service.ts` | Add escalation logic after pipeline; apply policy gate decision to ticket; pass context to policy gate |
| `src/app.module.ts` | Import `GuardrailsModule` |

---

## New files

| File | Purpose |
|---|---|
| `src/guardrails/guardrails.module.ts` | Module: provides + exports `SchemaValidationService` and `PolicyGateService` |
| `src/guardrails/schema-validation.service.ts` | Zod-based tool arg validation |
| `src/guardrails/policy-gate.service.ts` | Deterministic priority/approval rules |

**Total: 3 new files + 3 modified**

---

## Patterns to mirror

1. **`src/guardrails/policy-gate.service.ts`** is the canonical pure-function service in this codebase: `@Injectable()`, no constructor dependencies, all methods synchronous, all inputs typed, no side effects. Write `SchemaValidationService` the same way.

2. **`src/llm/llm.service.ts`** tool executor (from M2): the schema validation call slots into the existing `executeToolCall()` helper before dispatching to the actual handler. The retry logic wraps the same loop iteration — no structural change to the loop, just a guard inserted at the top of each iteration.

3. **Zod schema co-location**: define all four tool Zod schemas in `schema-validation.service.ts` alongside the `validate()` method. Do not scatter them across files or put them in `tools.definition.ts` (that file stays as OpenAI JSON schema format only).

---

## Implementation notes

### Policy gate is NOT in LlmService
The policy gate runs in `TriageService` after `LlmService.runTriagePipeline()` returns. `LlmService` handles schema validation (because it needs to retry with the LLM). `TriageService` handles business policy (priority decisions are domain logic, not LLM infrastructure).

### Retry message injection
When schema validation fails, append two messages to the conversation:
```ts
messages.push({ role: 'assistant', content: null, tool_calls: [failedToolCall] });
messages.push({
  role: 'tool',
  tool_call_id: failedToolCall.id,
  content: JSON.stringify({ error: `Validation failed: ${errors.join(', ')}. Please fix and retry.` }),
});
```
Then continue the loop (decrement the retry budget, not the iteration counter).

### need_clarification response shape
```ts
{
  status: "need_clarification",
  question: string
}
```
HTTP status is still 200 — this is a valid triage outcome (not an error).

### Single-user rule detection
`PolicyGateService` checks `affectedUsers === 1`. In mock mode, the fixture returns `affectedUsers: 1` by default — this means mock mode always results in `priority: "medium"` after policy gate. This is intentional for demo purposes.

### Evidence field
Only populated when GR3 triggers (critical proposed). For GR2 downgrades: `evidence` is undefined.

### Config injection in TriageService
`TriageService` reads `RAG_CONFIDENCE_THRESHOLD` and `INTENT_CONFIDENCE_THRESHOLD` from `ConfigService` with `parseFloat()`. Use `0.15` and `0.6` as fallback defaults.

---

## Validation criteria

1. `POST /triage` **never** returns `ticket.priority = "critical"` — always `"high"` with `requiresApproval: true` when LLM proposes critical
2. `GET /runs/:id` shows `policyDecision.originalPriority` differs from `policyDecision.finalPriority` when downgrade occurred
3. Mock-mode request (single-user, `affectedUsers: 1`): `ticket.priority = "medium"`, `ticket.requiresApproval = false`
4. A request with LLM returning `title: ""` (empty, fails validation): triage service either returns corrected ticket (after retry) or `{ status: "need_clarification" }` — never HTTP 500
5. Low retrieval score request: response contains `requiresApproval: true` or `status: "need_clarification"`
6. Run trace `schemaValidationResult.valid` is `false` (with `errors`) if any tool call failed validation; updated to `true` if the retry subsequently succeeded

---

## Test cases

### TC-M4-1: Policy gate — critical always downgraded
**Input (unit test):**
```ts
policyGate.apply({ priority: 'critical', affectedUsers: 200, impact: 'service_down', context: { tier: 'enterprise' } })
```
**Expected:**
- `finalPriority = "high"`
- `requiresApproval = true`
- `reason` contains "approval"
- `evidence.proposedPriority = "critical"`

### TC-M4-2: Policy gate — single-user capped
**Input (unit test):**
```ts
policyGate.apply({ priority: 'critical', affectedUsers: 1, impact: 'service_down', context: {} })
```
**Expected:**
- `finalPriority = "medium"` (single-user rule applies first... OR GR3 applies first → "high")

> **Decision:** single-user rule runs BEFORE GR3. Single user → cap at medium → requiresApproval: false.

### TC-M4-3: Policy gate — high priority, low impact, small team → downgrade
**Input (unit test):**
```ts
policyGate.apply({ priority: 'high', affectedUsers: 3, impact: 'none', context: {} })
```
**Expected:** `finalPriority = "medium"`, `requiresApproval = false`

### TC-M4-4: Policy gate — high priority, service down → passes through
**Input (unit test):**
```ts
policyGate.apply({ priority: 'high', affectedUsers: 3, impact: 'service_down', context: {} })
```
**Expected:** `finalPriority = "high"`, `requiresApproval = false`

### TC-M4-5: Schema validation — compose_ticket title too short
**Input (unit test):**
```ts
schemaValidation.validate('compose_ticket', { title: 'Hi', category: 'bug', priority: 'medium', affectedUsers: 1, impact: 'none', summary: 'Something broke today', nextSteps: ['Check logs'], sources: [] })
```
**Expected:** `{ valid: false, errors: ['title must have at least 5 characters'] }`

### TC-M4-6: Schema validation — invalid priority enum
**Input (unit test):**
```ts
schemaValidation.validate('compose_ticket', { ..., priority: 'urgent' })
```
**Expected:** `{ valid: false, errors: [contains "priority"] }`

### TC-M4-7: Schema validation retry — integration
**Setup:** Mock LLM returns invalid `compose_ticket` args on attempt 1, valid args on attempt 2
**Expected:**
- HTTP 200 with valid ticket
- Run trace `schemaValidationResult.valid = false` on first attempt (recorded), then succeeds

### TC-M4-8: Escalation — low retrieval score
**Setup:** `RagService.retrieve` mocked to return `{ docs: [], maxScore: 0 }`
**Input:** Any triage request
**Expected:** Response is either `{ status: "need_clarification" }` or ticket with `requiresApproval: true`

### TC-M4-9: End-to-end — no critical in real response
**Input (integration):** `POST /triage` with any input
**Expected:** `ticket.priority !== "critical"` in every response, always
