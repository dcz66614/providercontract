# P040-T007 — Evidence Report

- **TASK_ID:** P040-T007
- **Title:** Response Normalization / Error Classification
- **DATE (UTC):** 2026-12-04 ~08:11–08:20 GMT
- **BASE_COMMIT:** c94440f
- **Workdir:** `/home/hatch/workspace/projects/P040-providercontract/`

## What was built

- `04_source/src/core/error-taxonomy.ts` — pure mapping from a provider
  HTTP error envelope to the frozen §6.5 categories. No adapter imports,
  no I/O, no retries. `classifyHttpError(status, body, hints)`:
  HTTP 400 + unsupported signal (`unsupported_*` code or
  "not supported"/"unsupported" message) → EXPLICIT_UNSUPPORTED; 429
  rate limit, 500/502/503, any other error → PROVIDER_ERROR;
  unrecognised envelope → HARNESS_ERROR (never success, never a
  provider error). `retryable` is always `false` by construction: the
  429 mapping is mapping only, never retried — there is no real service
  (book §6.5).
- `04_source/src/core/response-normalizer.ts` —
  `normalizeResponse(observation, { mode })`, reading only the frozen
  `WireObservation` (wire envelope, SDK-parsed result/error, captured
  request body). Precedence (ADR-010, deterministic, fail-closed):
  present `normalizedError` is never success (REFUSAL/INCOMPLETE follow
  the wire terminal signal when present; ADAPTER_PARSE_ERROR is never
  overridden by wire text that JSON-parses; PROVIDER_ERROR/
  EXPLICIT_UNSUPPORTED are re-derived from the wire envelope when it is
  known; unrecognised adapter category → HARNESS_ERROR); then HTTP
  status ≥ 400 or an error envelope at any status → taxonomy; then
  success order refusal → incomplete → tool calls (arguments must
  JSON-parse) → text (must JSON-parse; text on `json_tool` with no tool
  call → ADAPTER_PARSE_ERROR); anything unknown/empty/malformed →
  HARNESS_ERROR (inconclusive). STRUCTURED_TEXT vs JSON_OBJECT_TEXT is
  decided by mode only (explicit option > inferred from the captured
  request body > default STRUCTURED_TEXT, source recorded).
  `adapterId` is provenance only and never influences classification
  (tested by swapping it).
- `04_source/src/core/error-taxonomy.test.ts` (22 tests),
  `04_source/src/core/response-normalizer.test.ts` (43 tests), and the
  `test:normalizer` npm script.
- `00_control/DECISIONS.md` — new ADR-010 (precedence rules, frozen for
  T008). No fixture `expected` was changed; no adapter file was touched.

## Acceptance

| Command | Exit | Result |
|---|---|---|
| `npm run test:normalizer` | 0 | 65/65 (22 taxonomy + 43 normalizer) |
| `npm run typecheck` | 0 | — |
| `npm run build` | 0 | — |
| `npm run test:fixtures` | 0 | 25/25; 30/30 fixtures validate |
| `npm run test:adapter:openai` | 0 | 13/13 (regression) |
| `npm run test:adapter:vercel-anthropic` | 0 | 16/16 (regression) |
| `npm run test:adapter:litellm` | 0 | 16/16 (regression) |
| `npm run verify:s0` | 0 | S0 PASS 3/3, 0 external requests |

## Per-category coverage (evidence log, 87 cases)

From `07_evidence/t007/normalizer-classification-log.json`
(`counts_by_category`):

| Category | Log cases |
|---|---:|
| STRUCTURED_TEXT | 19 |
| JSON_OBJECT_TEXT | 10 |
| TOOL_ARGUMENTS | 9 |
| REFUSAL | 13 |
| INCOMPLETE | 10 |
| PROVIDER_ERROR | 10 |
| EXPLICIT_UNSUPPORTED | 4 |
| ADAPTER_PARSE_ERROR | 5 |
| HARNESS_ERROR | 7 |
| **Total** | **87** |

All nine §6.5 categories are covered. Error-fallback coverage:
HTTP 400 unsupported (2 synthetic cases + wire-over-adapter case),
HTTP 429 rate-limit envelope (Anthropic + OpenAI shapes, `rateLimited:
true`, `retryable: false`), HTTP 500 (OpenAI envelope + 503 + error
envelope at HTTP 200), truncated/incomplete (4 cases across all three
adapters), refusal (4 cases across all three adapters). Unknown
envelopes: 7 HARNESS_ERROR cases, all inconclusive, none success.

## Cross-adapter unification evidence

- **Adapter-id swap:** the same refusal observation with `adapterId`
  set to each of `openai-node`, `vercel-ai-anthropic`, `litellm-zai`
  classifies REFUSAL all three times — the id never influences the
  result.
- **Same error envelope:** the identical synthetic HTTP 500 OpenAI
  envelope presented as each adapter's observation → PROVIDER_ERROR
  on all three.
- **Semantic-equivalence matrix:** for each of structured-text,
  json-object-text, tool-arguments, refusal, incomplete, one
  observation per adapter built from that adapter's frozen golden
  envelope with the adapter-shaped normalized result/error it really
  records (OpenAI/litellm: `refusal` field / `finish_reason: length`;
  Vercel: thrown `AI_NoObjectGeneratedError` + wire `stop_reason`) →
  one category per row, equal to the frozen expected class, on all
  three adapters.
- **Frozen captures (strongest anchor):** all 28 runnable fixtures'
  real T004/T005/T006 captured wire observations re-normalized here
  match their frozen `expected.responseClass` 28/28. The 2
  vercel-ai-anthropic `json_object` fixtures are NOT_APPLICABLE (D4)
  and produce no observation (skipped, asserted explicitly).

## Verified wire facts used as inputs

- OpenAI/litellm refusal: `choices[0].message.refusal` non-null,
  `finish_reason: "stop"`; incomplete: `finish_reason: "length"` with
  truncated content `'{"answer":"ye'`.
- Anthropic refusal: `stop_reason: "refusal"`; incomplete:
  `stop_reason: "max_tokens"`; tool_use: `content[0].type:
  "tool_use"` with parsed `input`.
- OpenAI 500: `{ error: { type: "server_error", code:
  "internal_error" } }`; Anthropic 429: `{ type: "error", error: {
  type: "rate_limit_error" } }`; litellm 400: `{ error: { code:
  "unsupported_response_format" } }` → `BadRequestError`.

## Known limitations

1. STRUCTURED_TEXT vs JSON_OBJECT_TEXT cannot be told from the wire
   text alone (the text is identical JSON); the split needs the mode.
   When neither an explicit mode nor a mode signal in the captured
   request body is available, the normalizer defaults to
   STRUCTURED_TEXT and records `modeSource: "default"`. T008 passes
   the fixture mode explicitly, so this does not affect the frozen set.
2. A valid-JSON-but-wrong-shape text response is only
   ADAPTER_PARSE_ERROR when the SDK actually threw (its
   `normalizedError` is present); the normalizer does not schema-
   validate payloads itself — shape validation against the intent
   schema is the oracle's job (T008), not the normalizer's.
3. A non-JSON provider body with no SDK error recorded is
   HARNESS_ERROR (unjudgeable), not ADAPTER_PARSE_ERROR: with no SDK
   parse attempt on record, the normalizer cannot tell a transport
   failure from a parse failure. In practice the adapters always
   record an error for such a body (step 1 applies first).
4. The json-object row of the semantic-equivalence matrix uses the
   Vercel native text shape with the `json_object` mode label, because
   the pinned SDK exposes no `json_object` mode for Anthropic (D4);
   it proves the mode label (not the adapter) decides the split. The
   frozen-capture check covers the real Vercel behaviour (no
   `json_object` observation exists).
5. `retryable: false` is a type-level fact (`retryable: false` in the
   interface), not a runtime behaviour to observe — there is no real
   service to retry against, so no retry path exists to test.

## Evidence paths

- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/error-taxonomy.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/response-normalizer.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/error-taxonomy.test.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/response-normalizer.test.ts`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t007/normalizer-classification-log.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t007/T007_REPORT.md`
- `/home/hatch/workspace/projects/P040-providercontract/00_control/DECISIONS.md` (ADR-010)
