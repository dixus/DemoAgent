# Review: M4 — Guardrails (Schema Validation + Policy Gate + Escalation)

**Date:** 2026-03-04
**Spec:** `.claude/specs/support-triage-m4-guardrails.md`
**Assessment: PASS**

---

## Summary

All three guardrail layers are correctly implemented. The previous cycle's PASS-WITH-FIXES issues have been resolved: `schemaValidationResult` now transitions back to `{ valid: true }` on retry success, the correction message includes the tool name in the exact spec format, retry tracking is per-tool (using a `Set`), and `TriageModule` explicitly imports `GuardrailsModule`. Only minor quality observations remain — none are blockers.

---

## Spec Validation Criteria

| # | Criterion | Status |
|---|-----------|--------|
| 1 | `POST /triage` never returns `priority = "critical"` | ✅ MET — `PolicyGateService.apply()` downgrades all critical proposals to `high + requiresApproval` |
| 2 | `GET /runs/:id` shows `originalPriority ≠ finalPriority` when downgrade occurred | ✅ MET — both fields persisted in `policyDecision` via `RunsService.create()` |
| 3 | Mock-mode single-user → `priority = "medium"`, `requiresApproval = false` | ✅ MET — `mockResult()` emits `affectedUsers: 1`, policy gate fires single-user rule |
| 4 | Empty `title` → corrected ticket or `need_clarification`, never HTTP 500 | ✅ MET — `composeTicketSchema` min(5) fires, retry issued; second failure returns `need_clarification` |
| 5 | Low retrieval score → `requiresApproval: true` or `need_clarification` | ✅ MET — escalation checks `ragMaxScore < ragThreshold` and `classificationConfidence < intentThreshold` |
| 6 | `schemaValidationResult.valid` is `false` on failure; `true` if retry succeeded | ✅ MET — state machine explicitly transitions: `{ valid: false, errors }` on first failure, `{ valid: true }` on subsequent success |

---

## Issues

### Minor

**M-1** · `src/guardrails/guardrails.module.ts`, `src/llm/llm.module.ts`, `src/triage/triage.module.ts`

`GuardrailsModule` is decorated `@Global()` and registered at `AppModule`. This makes its providers available everywhere without re-importing. The explicit `imports: [GuardrailsModule]` in both `LlmModule` and `TriageModule` is therefore redundant. No runtime impact, but the inconsistency makes the dependency graph ambiguous — readers cannot tell whether the import is load-bearing or decorative. Recommend either: (a) drop `@Global()` and keep explicit imports, or (b) keep `@Global()` and remove the redundant imports from leaf modules.

**M-2** · `src/triage/triage.service.ts:36-48`

When `result.needClarification` is set (schema retry budget exhausted), the service returns `{ status: "need_clarification" }` before writing a `Run` document. Schema failures leave no trace in the audit trail. A burst of errors (misconfigured client, prompt injection probe) would be invisible to operators. Out of scope for M4, but worth noting before production.

**M-3** · `src/triage/triage.service.ts:90`

`score: 0` is hardcoded when mapping draft sources to the persisted ticket. Retrieval scores are available in `result.retrievalResults` but discarded at persistence time. Pre-existing from M3 — not introduced by M4. Note for M5 cleanup.

---

## Suggestions (non-blocking)

- **Schema strictness for `propose_priority`**: Nearly all fields are optional (only `text` is required). Making `priority`, `affectedUsers`, and `impact` required would catch malformed LLM responses earlier. Depends on how strictly `tools.definition.ts` specifies these fields.

- **Test the empty-string `title` path explicitly**: TC-M4-5 uses `title: 'Hi'` (2 chars, fails min(5)), which covers the code path. An additional test for `title: ''` would directly document spec criterion 4 intent.

- **Env var documentation**: `RAG_CONFIDENCE_THRESHOLD` (default 0.15) and `INTENT_CONFIDENCE_THRESHOLD` (default 0.6) are not in `.env.example` or any README. Add for operator visibility.

---

## Role Notes

- **Correctness**: Guardrail rule order is correct — single-user caps before GR3, GR3 before GR2. Logic matches spec.
- **Code quality**: Clean separation (schema validation in `LlmService`, policy gate in `TriageService`). Consistent with prior milestones. No over-engineering.
- **Security**: Zod schemas harden LLM output (`z.enum()` blocks out-of-spec values). No injection risks introduced.
- **Tests**: 8 unit tests covering all four policy gate rules and key schema validation cases. Retry path not tested at integration level, but unit-level correctness is verified.
- **UX / Minimal impact**: Changes scoped to guardrails wiring only. No scope creep.
- **PM**: All spec deliverables present. Nothing extra built.
- **DevOps**: Two new env vars with safe defaults — no deployment risk. Missing from `.env.example` (see Suggestions).
