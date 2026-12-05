# P040-T003 — Clean Fixture Provenance (30 fixtures)

Per-fixture provenance: source, oracle, response fixture, expected verdict.
Fixture JSONs are the machine-readable record; this file is the human-readable
index. Every `fixture_id` below appears in exactly one JSON file under this
directory, and every `syntheticResponseId` resolves in that adapter's golden
file (`05_tests/golden/<adapter>.json`). The `npm run test:fixtures` suite
cross-checks both directions. All data synthetic; no real model, key or egress.

| Fixture | Adapter | Mode | Capability | Response class | Synthetic response | Expected verdict | Source | Oracle |
|---|---|---|---|---|---|---|---|---|
| ANTHROPIC-BOUNDARY-INCOMPLETE-01 | vercel-ai-anthropic | json_schema | NATIVE | INCOMPLETE | ANTHROPIC-INCOMPLETE-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-BOUNDARY-INCOMPLETE-01] + 7 request assertion(s) |
| ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01 | vercel-ai-anthropic | json_schema | NATIVE | PROVIDER_ERROR | ANTHROPIC-PROVIDER-ERROR-429-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete); 429 envelope mapping per Book §6.5 | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01] + 7 request assertion(s) |
| ANTHROPIC-BOUNDARY-REFUSAL-01 | vercel-ai-anthropic | json_schema | NATIVE | REFUSAL | ANTHROPIC-REFUSAL-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-BOUNDARY-REFUSAL-01] + 7 request assertion(s) |
| ANTHROPIC-JSONSCHEMA-BASIC-01 | vercel-ai-anthropic | json_schema | NATIVE | STRUCTURED_TEXT | ANTHROPIC-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-JSONSCHEMA-BASIC-01] + 7 request assertion(s) |
| ANTHROPIC-JSONSCHEMA-NESTED-01 | vercel-ai-anthropic | json_schema | NATIVE | STRUCTURED_TEXT | ANTHROPIC-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-JSONSCHEMA-NESTED-01] + 7 request assertion(s) |
| ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01 | vercel-ai-anthropic | json_schema | NATIVE | STRUCTURED_TEXT | ANTHROPIC-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01] + 7 request assertion(s) |
| ANTHROPIC-JSONTOOL-HEADER-NEG-01 | vercel-ai-anthropic | json_tool | EMULATED_TOOL | TOOL_ARGUMENTS | ANTHROPIC-TOOL-RESPONSE-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json; failure seed Vercel AI #11850 (Book §1.4, closed by PR #11851); fixture id and header rule verbatim from Book §7.2 example | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-JSONTOOL-HEADER-NEG-01] + 9 request assertion(s) |
| ANTHROPIC-MODE-SWITCH-01 | vercel-ai-anthropic | json_object | NOT_APPLICABLE | JSON_OBJECT_TEXT | ANTHROPIC-JSON-OBJECT-01 | NOT_APPLICABLE | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-MODE-SWITCH-01] + 0 request assertion(s); no request is made (null golden contract) |
| ANTHROPIC-RESPONSE-JSON-OBJECT-01 | vercel-ai-anthropic | json_object | NOT_APPLICABLE | JSON_OBJECT_TEXT | ANTHROPIC-JSON-OBJECT-01 | NOT_APPLICABLE | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-RESPONSE-JSON-OBJECT-01] + 0 request assertion(s); no request is made (null golden contract) |
| ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01 | vercel-ai-anthropic | json_schema | NATIVE | STRUCTURED_TEXT | ANTHROPIC-STRUCTURED-TEXT-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01] + 7 request assertion(s) |
| LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01 | litellm-zai | json_schema | CONDITIONAL | EXPLICIT_UNSUPPORTED | LITELLM-ZAI-EXPLICIT-UNSUPPORTED-400-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete); failure seed LiteLLM #37720 (Book §1.4, still Open) | golden/litellm-zai.json contracts[LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-BOUNDARY-INCOMPLETE-01 | litellm-zai | json_schema | CONDITIONAL | INCOMPLETE | LITELLM-ZAI-INCOMPLETE-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/litellm-zai.json contracts[LITELLM-ZAI-BOUNDARY-INCOMPLETE-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-BOUNDARY-REFUSAL-01 | litellm-zai | json_schema | CONDITIONAL | REFUSAL | LITELLM-ZAI-REFUSAL-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/litellm-zai.json contracts[LITELLM-ZAI-BOUNDARY-REFUSAL-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-JSONSCHEMA-BASIC-01 | litellm-zai | json_schema | CONDITIONAL | STRUCTURED_TEXT | LITELLM-ZAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-JSONSCHEMA-BASIC-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-JSONSCHEMA-NESTED-01 | litellm-zai | json_schema | CONDITIONAL | STRUCTURED_TEXT | LITELLM-ZAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-JSONSCHEMA-NESTED-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01 | litellm-zai | json_schema | CONDITIONAL | STRUCTURED_TEXT | LITELLM-ZAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-MODE-SWITCH-01 | litellm-zai | json_object | NATIVE | JSON_OBJECT_TEXT | LITELLM-ZAI-JSON-OBJECT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-MODE-SWITCH-01] + 5 request assertion(s) |
| LITELLM-ZAI-RESPONSE-JSON-OBJECT-01 | litellm-zai | json_object | NATIVE | JSON_OBJECT_TEXT | LITELLM-ZAI-JSON-OBJECT-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-RESPONSE-JSON-OBJECT-01] + 5 request assertion(s) |
| LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01 | litellm-zai | json_schema | CONDITIONAL | STRUCTURED_TEXT | LITELLM-ZAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-RESPONSE-TOOL-ARGS-01 | litellm-zai | json_tool | EMULATED_TOOL | TOOL_ARGUMENTS | LITELLM-ZAI-TOOL-ARGS-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-RESPONSE-TOOL-ARGS-01] + 7 request assertion(s) |
| OPENAI-BOUNDARY-INCOMPLETE-01 | openai-node | json_schema | NATIVE | INCOMPLETE | OPENAI-INCOMPLETE-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/openai-node.json contracts[OPENAI-BOUNDARY-INCOMPLETE-01] + 7 request assertion(s) |
| OPENAI-BOUNDARY-PROVIDER-ERROR-01 | openai-node | json_schema | NATIVE | PROVIDER_ERROR | OPENAI-PROVIDER-ERROR-500-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/openai-node.json contracts[OPENAI-BOUNDARY-PROVIDER-ERROR-01] + 7 request assertion(s) |
| OPENAI-BOUNDARY-REFUSAL-01 | openai-node | json_schema | NATIVE | REFUSAL | OPENAI-REFUSAL-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/openai-node.json contracts[OPENAI-BOUNDARY-REFUSAL-01] + 7 request assertion(s) |
| OPENAI-JSONSCHEMA-BASIC-01 | openai-node | json_schema | NATIVE | STRUCTURED_TEXT | OPENAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/openai-node.json contracts[OPENAI-JSONSCHEMA-BASIC-01] + 7 request assertion(s) |
| OPENAI-JSONSCHEMA-NESTED-01 | openai-node | json_schema | NATIVE | STRUCTURED_TEXT | OPENAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/openai-node.json contracts[OPENAI-JSONSCHEMA-NESTED-01] + 7 request assertion(s) |
| OPENAI-JSONSCHEMA-STRICT-FALSE-01 | openai-node | json_schema | NATIVE | STRUCTURED_TEXT | OPENAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/openai-node.json contracts[OPENAI-JSONSCHEMA-STRICT-FALSE-01] + 7 request assertion(s) |
| OPENAI-MODE-SWITCH-01 | openai-node | json_object | NATIVE | JSON_OBJECT_TEXT | OPENAI-JSON-OBJECT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/openai-node.json contracts[OPENAI-MODE-SWITCH-01] + 5 request assertion(s) |
| OPENAI-RESPONSE-JSON-OBJECT-01 | openai-node | json_object | NATIVE | JSON_OBJECT_TEXT | OPENAI-JSON-OBJECT-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/openai-node.json contracts[OPENAI-RESPONSE-JSON-OBJECT-01] + 5 request assertion(s) |
| OPENAI-RESPONSE-STRUCTURED-TEXT-01 | openai-node | json_schema | NATIVE | STRUCTURED_TEXT | OPENAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/openai-node.json contracts[OPENAI-RESPONSE-STRUCTURED-TEXT-01] + 7 request assertion(s) |
| OPENAI-RESPONSE-TOOL-ARGS-01 | openai-node | json_tool | EMULATED_TOOL | TOOL_ARGUMENTS | OPENAI-TOOL-ARGS-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/openai-node.json contracts[OPENAI-RESPONSE-TOOL-ARGS-01] + 7 request assertion(s) |

## Reasons for CONDITIONAL / NOT_APPLICABLE fixtures

- **ANTHROPIC-MODE-SWITCH-01** (NOT_APPLICABLE): The pinned AI SDK (ai 7.1.0 + @ai-sdk/anthropic 4.0.114) exposes no json_object-only output mode for Anthropic: generateText output is either a structured object (native json_schema) or jsonTool. There is no wire request to assert, so this combination is NOT_APPLICABLE, declared explicitly rather than silently dropped.
- **ANTHROPIC-RESPONSE-JSON-OBJECT-01** (NOT_APPLICABLE): The pinned AI SDK (ai 7.1.0 + @ai-sdk/anthropic 4.0.114) exposes no json_object-only output mode for Anthropic: generateText output is either a structured object (native json_schema) or jsonTool. There is no wire request to assert, so this combination is NOT_APPLICABLE, declared explicitly rather than silently dropped.
- **LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess. This fixture pins the EXPLICIT_UNSUPPORTED resolution: PASS iff the SDK surfaces the explicit 400 unsupported error without silent fallback (LiteLLM #37720 failure class).
- **LITELLM-ZAI-BOUNDARY-INCOMPLETE-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.
- **LITELLM-ZAI-BOUNDARY-REFUSAL-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.
- **LITELLM-ZAI-JSONSCHEMA-BASIC-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.
- **LITELLM-ZAI-JSONSCHEMA-NESTED-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.
- **LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.
- **LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.

## Notes

- `strict:true` for `vercel-ai-anthropic` was an open T005 question (decisions.md D5);
  RESOLVED by T005 (ADR-007, 2026-12-04): `strict:true` is silently dropped —
  no public entry point in the pinned SDK accepts it and the wire carries no
  strict field. The golden already asserts no strict wire field, so no oracle
  changed; the intent's strictness is recorded as dropped, not satisfied.
  The strict slot's `strict:false` fixture is satisfiable with no strictness
  expressed.
- The `vercel-ai-anthropic` `json_object` combinations are NOT_APPLICABLE (2 fixtures):
  the pinned AI SDK exposes no json_object-only output mode for Anthropic.
- The `litellm-zai` `json_schema` combinations are CONDITIONAL (7 fixtures): ADR-001
  lists the three allowed resolutions; T006 records which one the pinned litellm
  1.112.1 actually produces. Silent parameter drop is never an allowed resolution.
- Golden `max_tokens: 64000` for `vercel-ai-anthropic` is the pinned SDK default
  observed in S0; T005 re-verifies it against @ai-sdk/anthropic 4.0.114.
- Golden `tools` / `tool_choice` wire shapes for `json_tool` are written per the
  public provider API shape and flagged for T004–T006 to verify against the pinned
  SDKs; a mismatch is corrected via ADR, not by editing the fixture silently.
- ADR-004 (T004, 2026-12-04): `OPENAI-JSONSCHEMA-NESTED-01` oracle
  corrected — its assertion and golden body said
  `response_format.json_schema.name == "answer"` (copied from BASIC-01)
  while the intent declares `schemaName: "contact_summary"`; both now
  say `"contact_summary"`. No other fixture changed.
- ADR-005 (T005, 2026-12-04): `ANTHROPIC-JSONTOOL-HEADER-NEG-01`
  oracle corrected — the D6 prediction (tool `"answer"` /
  `"Return the answer as JSON."` / `tool_choice {type: "tool", name:
  "answer"}` / synthetic response calling tool `"answer"`) is
  falsified for @ai-sdk/anthropic 4.0.114: the pinned SDK's jsonTool
  is its own fixed tool named `"json"` (`"Respond with a JSON
  object."`), forced via `tool_choice { type: "any",
  disable_parallel_tool_use: true }`. Golden + fixture assertions +
  synthetic response corrected; fixture id, intent, capability and
  the `anthropic-beta`-absent rule unchanged.
- ADR-006 (T005, 2026-12-04): `ANTHROPIC-JSONSCHEMA-NESTED-01`
  oracle corrected — the D6 verbatim-schema prediction is falsified:
  the pinned provider's `sanitizeJsonSchema` drops `minimum` /
  `maximum` / `minLength` / `maxLength` / `minItems` / `maxItems`
  from the wire schema and folds them into synthetic `description`
  strings. Golden body + fixture deep-equals value now record the
  sanitized form; the intent schema is unchanged.
- ADR-007 (T005, 2026-12-04): D5 determined — `strict:true` is
  silently dropped (no public entry point in `ai` 7.1.0 /
  `@ai-sdk/anthropic` 4.0.114; no strict wire field; wire bodies
  carry no `strict` key). The golden already asserts no strict field,
  so no oracle change; the intent's strictness is recorded as dropped,
  not satisfied. ADR-002 refined: the
  `structured-outputs-2025-11-13` beta exists in the SDK but is added
  only for user-defined function tools; neither P040 path sends it.
  Golden `max_tokens: 64000` verified against the pinned SDK (model
  capability `maxOutputTokens: 64e3`, wire bodies carry 64000 on both
  paths); no correction needed.
- ADR-008 (T006, 2026-12-04): ADR-001 RESOLVED — pinned litellm 1.112.1
  is NATIVE_PASSTHROUGH for `zai` + `json_schema`: loopback probe shows
  `response_format` forwarded verbatim (name, strict, schema intact),
  no tool fallback, no local rejection, no silent drop. The HTTP 400
  explicit-unsupported outcome is a provider error surfaced by litellm
  as `BadRequestError` (`ZaiException`, status 400), normalised to
  EXPLICIT_UNSUPPORTED by the runner. `strict:true` / `strict:false`
  both forward verbatim.
- ADR-009 (T006, 2026-12-04): `LITELLM-ZAI-JSONSCHEMA-NESTED-01`
  oracle corrected — same class as ADR-004: the frozen oracle said
  `response_format.json_schema.name` `"answer"` while its intent
  declares `schemaName: "contact_summary"` (copied from BASIC-01).
  Probe shows litellm forwards the name verbatim, so both the fixture
  assertion and the golden contract body now say `"contact_summary"`.
  No other fixture changed.
