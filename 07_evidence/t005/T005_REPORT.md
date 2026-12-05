# P040-T005 — Vercel AI Anthropic Adapter: evidence report

- **Date (UTC):** 2026-12-04 ~07:47–07:52 GMT
- **Adapter:** `vercel-ai-anthropic` — `ai` 7.1.0 + `@ai-sdk/anthropic` 4.0.114, model `claude-sonnet-4-5-20250929`
- **Acceptance:** `npm run test:adapter:vercel-anthropic` — **16/16, exit 0**
- **Captures:** `07_evidence/t005/vercel-anthropic-adapter-captures.json`

## Per-fixture verdicts (10)

| Fixture | Mode | Response class | Verdict |
|---|---|---|---|
| ANTHROPIC-JSONSCHEMA-BASIC-01 | json_schema | STRUCTURED_TEXT | PASS |
| ANTHROPIC-JSONSCHEMA-NESTED-01 | json_schema | STRUCTURED_TEXT | PASS |
| ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01 | json_schema | STRUCTURED_TEXT | PASS |
| ANTHROPIC-MODE-SWITCH-01 | json_object | JSON_OBJECT_TEXT | NOT_APPLICABLE |
| ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01 | json_schema | STRUCTURED_TEXT | PASS |
| ANTHROPIC-JSONTOOL-HEADER-NEG-01 | json_tool | TOOL_ARGUMENTS | PASS |
| ANTHROPIC-RESPONSE-JSON-OBJECT-01 | json_object | JSON_OBJECT_TEXT | NOT_APPLICABLE |
| ANTHROPIC-BOUNDARY-REFUSAL-01 | json_schema | REFUSAL | PASS |
| ANTHROPIC-BOUNDARY-INCOMPLETE-01 | json_schema | INCOMPLETE | PASS |
| ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01 | json_schema | PROVIDER_ERROR | PASS |

8 PASS, 2 NOT_APPLICABLE, 0 EXPECTED_UNSUPPORTED, 0 CONTRACT_VIOLATION.

## Determined answers (the T005 carry-forward questions)

### D5 — `strict:true` (ADR-007): silently dropped, no public entry point

- `grep -c strict` is `0` in both `ai` 7.1.0 and `@ai-sdk/anthropic`
  4.0.114 public type declarations; `Output.object({ schema })`
  takes no strict parameter.
- The provider builds `output_config.format = { type: "json_schema",
  schema }` with no strict field; captured wire bodies for
  `strict:true` intents carry no `strict` key at any depth (recursive
  scan asserted in the suite).
- The SDK never rejects it and never folds it into the schema — it
  simply has nowhere to go. The golden (no strict wire field) matches
  the wire, so the fixtures PASS on the wire contract, but the
  intent's strictness is recorded as DROPPED, not satisfied.

### ADR-002 — beta Header (ADR-007 refinement): absent on both paths, conditions pinned down

- Native `outputFormat` path: no `anthropic-beta` (S0 + T005, 6/6
  native runs).
- jsonTool path: no `anthropic-beta` (2/2 runs in the suite: the
  fixture run + the explicit header-policy sample).
- The value `structured-outputs-2025-11-13` does exist in the pinned
  SDK (`src/anthropic-prepare-tools.ts`) but is added ONLY when
  user-defined function tools are sent AND the model supports
  structured output + strict tools. The native path sends no tools;
  the jsonTool path calls the preparer with `supportsStructuredOutput:
  false` for the internal `json` tool. The book §6.6 "native missing
  beta header" mutation stays N/A for 4.0.114.
- Header sample (both paths, every runnable run):
  `content-type: application/json`, `anthropic-version: 2023-06-01`,
  `accept: */*` — and no `anthropic-beta` key. Full per-fixture
  header samples are in the captures file.

### Golden `max_tokens: 64000`: VERIFIED, no correction

- Model capability table: `claude-sonnet-4-5` `maxOutputTokens:
  64e3`; every T005 wire body (both paths) carries
  `max_tokens: 64000`.

## Oracle corrections made (ADR, not silent edits)

- **ADR-005 — jsonTool wire shape.** The D6 prediction (tool
  `"answer"` / `"Return the answer as JSON."` / `tool_choice {type:
  "tool", name: "answer"}`) is falsified: the pinned SDK's jsonTool
  is its own fixed tool named `"json"` (`"Respond with a JSON
  object."`), forced via `tool_choice { type: "any",
  disable_parallel_tool_use: true }`. Golden + fixture assertions +
  synthetic response tool name corrected with pre-change hashes
  recorded. The intent `schemaName` is not carried onto the wire on
  this path; only the schema body is.
- **ADR-006 — nested schema sanitization.** The D6 verbatim-schema
  prediction is falsified: `sanitizeJsonSchema` drops `minimum` /
  `maximum` / `minLength` / `maxLength` / `minItems` / `maxItems` and
  folds them into synthetic `description` strings. Golden NESTED body
  + fixture deep-equals value corrected to the sanitized form;
  intent schema unchanged.

## Verified wire facts

- Native: `POST /v1/messages`, `output_config.format.type =
  "json_schema"`, schema verbatim for basic schemas, sanitized form
  for the nested schema, `max_tokens: 64000`, prompt
  `"Answer with JSON."`.
- jsonTool: `tools: [{ name: "json", description: "Respond with a
  JSON object.", input_schema: <intent schema verbatim> }]`,
  `tool_choice: { type: "any", disable_parallel_tool_use: true }`,
  no `output_config`, `max_tokens: 64000`.
- Response parsing by the real SDK: structured text →
  `output {"answer":"yes"}`, `finishReason "stop"`; jsonTool →
  `output {"answer":"yes"}` with the `json` tool call read back from
  the wire response (`toolu_synth_01`, arguments
  `{"answer":"yes"}`); refusal → `AI_NoObjectGeneratedError` /
  `REFUSAL`; truncated JSON → `AI_NoObjectGeneratedError` /
  `INCOMPLETE`; HTTP 429 → `AI_APICallError` / `PROVIDER_ERROR`
  code `"429"` (exactly 1 wire request — `maxRetries: 0`; the SDK
  default of 2 retries re-hits the mock on 429, observed in probing).
- Loopback only: mock listens on 127.0.0.1; exactly 1 request per
  runnable fixture run; no credential header stored anywhere in
  observations or evidence (fake key occurs 0 times in the captures
  file).

## Commands (all from `04_source/`, exit 0 unless noted)

- `npm run test:adapter:vercel-anthropic` — 16/16
- `npm run test:fixtures` — 25/25 (30/30 fixtures validate after ADR-005/006)
- `npm run test:adapter:openai` — 13/13 (regression)
- `npm run typecheck` — 0
- `npm run build` — 0
- `npm test` — 108/108 (6 files; src + compiled `dist/` copies both run — pre-existing quirk, `dist/` is gitignored)
- `npm run verify:s0` — 0, S0 PASS 3/3, 0 external requests (evidence files restored to HEAD afterwards so the diff stays scoped to T005)
