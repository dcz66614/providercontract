# Vercel AI Anthropic adapter (T005)

Real-SDK adapter for `vercel-ai-anthropic`: `ai` 7.1.0 +
`@ai-sdk/anthropic` 4.0.114, model `claude-sonnet-4-5-20250929`.
Public call path only — `generateText` + `Output.object` against a
provider built with `createAnthropic({ baseURL, fetch })` pointing at
the loopback Mock Provider. No real model, no real key (fixed fake
value), no egress. `generateObject` is deprecated in `ai` 7.1.0 and is
not used.

## Mapping (intent → SDK call)

| Fixture mode | SDK call | Wire shape (observed, loopback capture) |
|---|---|---|
| `json_schema` | `generateText({ output: Output.object({ schema: jsonSchema(intent.schema) }) })` (default mode) | `POST /v1/messages`, `output_config.format = { type: "json_schema", schema }`, `max_tokens: 64000` |
| `json_tool` | same `Output.object` call + provider option `structuredOutputMode: "jsonTool"` | `tools: [{ name: "json", description: "Respond with a JSON object.", input_schema: <intent schema verbatim> }]`, `tool_choice: { type: "any", disable_parallel_tool_use: true }`, no `output_config` |
| `json_object` | — (NOT_APPLICABLE, D4) | no request; `run()` throws an explicit `NOT_APPLICABLE` error |

## Verified wire facts (T005, loopback captures in `07_evidence/t005/`)

- **`max_tokens: 64000`** on both paths — the model capability table
  lists `claude-sonnet-4-5` `maxOutputTokens: 64e3`. The T003 golden
  prediction is verified; no correction needed.
- **Beta Header rule (ADR-002 / ADR-007): `anthropic-beta` is absent
  on BOTH paths.** The SDK does contain the
  `structured-outputs-2025-11-13` beta, but it is added only when
  user-defined function tools are sent; the native path sends no
  tools, and the jsonTool path calls the tool preparer with structured
  output disabled for the internal `json` tool. Both paths send
  `anthropic-version: 2023-06-01`. The book §6.6 "native missing beta
  header" mutation is N/A for 4.0.114.
- **`strict:true` is silently dropped (D5 / ADR-007).** No public
  entry point accepts it (`grep -c strict` is 0 in both pinned
  packages' public type declarations); the native
  `output_config.format` has no strict field, and the wire bodies for
  `strict:true` intents carry no `strict` key at any depth (asserted
  by recursive scan in the test). The golden asserts no strict wire
  field, which matches the wire — but the intent's strictness is
  recorded as DROPPED, not satisfied. T008 must not require a strict
  wire field for this adapter.
- **Schema sanitization (ADR-006).** The provider's
  `sanitizeJsonSchema` drops constraint keywords (`minimum` /
  `maximum` / `minLength` / `maxLength` / `minItems` / `maxItems`)
  from the native wire schema and folds them into synthetic
  `description` strings (e.g. `name` →
  `"min length: 1; max length: 80."`). The NESTED golden + fixture
  assertion record the sanitized form; the intent schema is unchanged.
- **jsonTool tool shape (ADR-005).** The SDK's jsonTool is its own
  fixed tool named `"json"`; the intent's `schemaName` (`"answer"`)
  is NOT carried onto the wire on this path — only the schema body is.
  A synthetic response calling tool `"answer"` makes `generateText`
  throw `AI_NoOutputGeneratedError`; the frozen synthetic response now
  calls `"json"`.

## Response handling

- Success → `normalizedResult { output, text, finishReason, toolCalls }`.
- jsonTool: the SDK consumes the `json` tool call into `output` and
  surfaces no tool call in the result, so `toolCalls` are read back
  from the captured wire response body (the same envelope the SDK
  parsed) — see `extractToolCallsFromResponse` in the adapter.
- HTTP 429 → `APICallError` → `normalizedError { category:
  "PROVIDER_ERROR", code: "429", messageClass: "AI_APICallError" }`.
  Retries are disabled (`maxRetries: 0`, public option) so one run is
  exactly one wire request — without it the SDK's default 2 retries
  re-hit the mock on 429.
- Refusal / truncated JSON under `Output.object` → the SDK throws
  `AI_NoObjectGeneratedError`; the adapter classifies it from the wire
  response's `stop_reason` (`refusal` → `REFUSAL`, `max_tokens` →
  `INCOMPLETE`, else `ADAPTER_PARSE_ERROR`) and records the SDK error
  name as `messageClass`. T007's normalizer unifies this later.

## Tests

`npm run test:adapter:vercel-anthropic` — 16 tests: 10 fixture
verdicts (8 PASS + 2 NOT_APPLICABLE), runner identity, explicit
`json_object` refusal, the `strict`-drop scan, the two-path beta
Header policy test, and the verdict roll-up.
