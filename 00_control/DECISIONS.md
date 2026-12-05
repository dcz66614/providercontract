# P040 ProviderContract — Decisions (ADR log)

Architectural / contract decisions. Each entry records the context, the
decision, and the consequence. Fixture oracles that were disputed at
freeze time were resolved here first — never by guessing in the Oracle
(T008) or by editing a fixture silently.

## ADR-001 — `litellm-zai` + `json_schema` is CONDITIONAL (2026-12-04, T003)

- **Context:** PROJECT_BOOK.md §3.3 explicitly allows two contract
  outcomes for Z.AI `json_schema`: "a supported tool fallback" or "an
  explicit unsupported". S0 proved only that LiteLLM forwards
  `response_format: json_object` intact; it did not run `json_schema`
  against the Z.AI path, and the book's failure seed (LiteLLM #37720,
  still Open) is about `response_format` being silently dropped.
- **Decision:** All seven `litellm-zai` + `json_schema` fixtures declare
  capability `CONDITIONAL` and carry the allowed resolutions in
  `expected.reason`: `NATIVE_PASSTHROUGH` (response_format forwarded
  intact), `EMULATED_TOOL_FALLBACK` (forced tool call),
  `EXPLICIT_UNSUPPORTED` (clear provider/SDK error). Silent parameter
  drop is not an allowed resolution and is always a
  `CONTRACT_VIOLATION`.
- **Consequence:** T006 records which resolution the pinned litellm
  1.112.1 actually produces; T008 may only accept one of the three
  listed resolutions. The golden contract records the primary wire shape
  (response_format forwarded intact).

## ADR-002 — No `anthropic-beta` header on the native Anthropic path in 4.0.114 (2026-12-04, T003)

- **Context:** PROJECT_BOOK.md §6.6 lists "native 模式缺失 beta Header"
  as a known mutation, which presumes the native path sends a
  structured-outputs beta header. S0 observed the opposite for the
  pinned SDK: `@ai-sdk/anthropic` 4.0.114 sent `anthropic-version:
  2023-06-01` and NO `anthropic-beta` header on the native
  `output_config.format.type=json_schema` path
  (`07_evidence/s0/captures/vercel-ai-anthropic.json`).
- **Decision:** The T003 golden asserts `anthropic-beta` ABSENT on the
  native `json_schema` path and on the `jsonTool` path (the latter is
  also the book §7.2 example's explicit rule, Vercel AI #11850 class).
  The golden records the pinned SDK's observed wire behaviour; it does
  not assert a header the SDK never sends.
- **Consequence:** T008 must treat the book §6.6 "native missing beta
  header" mutation as version-dependent for 4.0.114: if the header is
  never sent, removing it is not a detectable mutation and the case is
  N/A for this version, not a missed detection. If a later SDK version
  starts sending the header, the golden is updated via ADR.

## ADR-003 — Fixture schema extensions beyond plan §4.2 (2026-12-04, T003)

- **Context:** Plan §4.2 `ContractFixture` is the contract, but two
  things the book requires have no field there: book §7.1 says every
  fixture has an `expected_verdict`, and book §3.3 / §7.1 require
  unsupported / N/A combinations to be declared with their reason.
  The book example (§7.2) also spells the response reference
  `synthetic_response_id` (snake_case) while plan §4.2 spells it
  `syntheticResponseId` (camelCase).
- **Decision:** Two additive optional fields inside `expected`:
  `reason` (required by the validator for CONDITIONAL /
  EXPLICIT_UNSUPPORTED / NOT_APPLICABLE) and `expectedVerdict`
  (`PASS` | `EXPECTED_UNSUPPORTED` | `NOT_APPLICABLE`, must agree with
  `capability`). The field name is `syntheticResponseId` (plan §4.2
  wins over the book example, per the T003 brief).
- **Consequence:** `fixture-schema.ts` enforces all of the above; no
  plan §4.2 field was renamed or removed.

## ADR-004 — OPENAI-JSONSCHEMA-NESTED-01 oracle name corrected to `contact_summary` (2026-12-04, T004)

- **Context:** The frozen oracle for `OPENAI-JSONSCHEMA-NESTED-01`
  contradicts its own intent. The fixture's `intent.schemaName` is
  `"contact_summary"` (and the schema itself carries
  `"title": "ContactSummary"`), but the fixture's request assertion
  (`$.response_format.json_schema.name` == `"answer"`) and the golden
  contract body (`response_format.json_schema.name` == `"answer"`) were
  copied verbatim from `OPENAI-JSONSCHEMA-BASIC-01`, whose intent
  schemaName genuinely is `"answer"`. A faithful adapter maps
  `intent.schemaName` verbatim onto the wire — hard-coding `"answer"`
  for this fixture would be faking the golden, and judging the
  faithful wire request against the copied oracle would be a false
  CONTRACT_VIOLATION. All nine other openai-node fixtures are
  consistent (their intents all declare schemaName `"answer"`).
- **Decision:** Correct exactly two values, both `"answer"` ->
  `"contact_summary"`: (1) the `body-path-equals` assertion on
  `$.response_format.json_schema.name` in
  `05_tests/fixtures/clean/openai-jsonschema-nested-01.json`; (2) the
  `response_format.json_schema.name` field of the
  `OPENAI-JSONSCHEMA-NESTED-01` contract in
  `05_tests/golden/openai-node.json`. No other field, fixture, or
  golden changes. The adapter sends `intent.schemaName` verbatim for
  every fixture; T008 compares against the corrected golden.
- **Pre-change SHA-256:** fixture
  `1c4400955b09285dc94871d60fd2870a207902455169ae6a0bc2730f1a81dbb1`;
  golden
  `d6be2282980ca8bc23327471ff3f76efdfec8df8e45dd01736d5477ff5c55634`.
  Post-change hashes are recorded in the T004 handoff SHA256SUMS.
- **Consequence:** `npm run test:fixtures` still validates 30/30
  (the validator does not cross-check name vs. schemaName — that gap
  is noted for T008, not silently patched here); the T004 adapter
  test judges NESTED against the corrected oracle and passes on the
  faithful wire request.

## D4 — `vercel-ai-anthropic` has no `json_object`-only mode (2026-12-04, T003)

- The pinned AI SDK (`ai` 7.1.0 + `@ai-sdk/anthropic` 4.0.114) exposes
  no `json_object`-only output mode for Anthropic: `generateText`
  output is either a structured object (native `json_schema`) or
  `jsonTool`. Both `json_object` fixtures for this adapter are therefore
  `NOT_APPLICABLE` with an explicit reason and an empty assertion list,
  and their golden contracts are `null`. This is a declared
  non-capability, not a dropped combination.

## D5 — `strict:true` for `vercel-ai-anthropic` is an open T005 question (2026-12-04, T003)

- The pinned Anthropic native `output_config.format` carries no strict
  wire field, so the strict slot for this adapter uses `strict:false`
  (satisfiable with no strictness expressed). Whether `strict:true` is
  silently dropped, explicitly rejected, or folded into the schema by
  the pinned SDK is a T005 determination; no `strict:true` fixture is
  asserted for this adapter in the frozen set of 30. Recorded here and
  in `05_tests/fixtures/clean/PROVENANCE.md`, not silently dropped.

## D6 — Golden `tools` / `tool_choice` shapes are predictions for T004–T006 to verify (2026-12-04, T003)

- The `json_tool` golden bodies are written per the public provider API
  shape (OpenAI-style function tools for `openai-node` /
  `litellm-zai`; Anthropic `input_schema` tools for
  `vercel-ai-anthropic`). T004–T006 verify each exact wire shape
  against the pinned SDK and correct a mismatch via ADR — never by
  editing a frozen fixture silently.

## D7 — Fixture count is fixed at 30 (2026-12-04, T003)

- 10 per adapter: 4 request-mapping (basic schema, nested schema,
  strict true/false, mode switch), 3 response (structured text, tool
  arguments, JSON object), 3 boundary (refusal, incomplete, Provider
  Error / explicit unsupported). `npm run test:fixtures` fails the suite
  if the count, the per-adapter split, or any fixture's validation
  fails. No fixture is deleted, re-oracled, or reclassified to get
  green.

## D8 — Fixture validation suite lives under `src/core/` (2026-12-04, T003)

- `tsconfig.json` sets `rootDir: src`, so a test file outside `src/`
  would not be covered by `npm run typecheck` and would break
  `npm run build`. The `test:fixtures` vitest suite therefore lives at
  `04_source/src/core/fixture-validation.test.ts` (typechecked, and
  runnable by both `npm run test:fixtures` and `npm test`). It reads the
  fixture JSONs from `05_tests/` by absolute path, so the fixtures
  themselves stay in the plan's `05_tests/` layout.

## D9 — `json_tool` tool description is a fixed synthetic string (2026-12-04, T004)

- The frozen fixture intent (`ContractFixture.intent`) carries no
  `description` field, but the frozen golden predicts the function
  description `"Return the answer as JSON."` (D6 prediction, verified
  exact by T004 against openai 7.69.0 — the SDK forwards `tools`
  verbatim, so the golden shape holds as written, no ADR correction
  needed). The adapter therefore uses that fixed synthetic string for
  every `json_tool` call; the rule is stated in
  `src/adapters/openai/openai-adapter.ts`, not hidden in the test.

## ADR-005 — `vercel-ai-anthropic` jsonTool wire shape is the SDK's fixed `json` tool (2026-12-04, T005)

- **Context:** The frozen oracle for
  `ANTHROPIC-JSONTOOL-HEADER-NEG-01` (book §7.2 example id, verbatim)
  is a D6 prediction: `tools[0]` named `"answer"` with description
  `"Return the answer as JSON."`, `tool_choice` `{type: "tool", name:
  "answer"}`, and the synthetic response `ANTHROPIC-TOOL-RESPONSE-01`
  calling tool `"answer"`. The pinned SDK's public jsonTool path
  (`generateText` + `Output.object` + provider option
  `structuredOutputMode: "jsonTool"`) does none of that: the provider
  builds its own JSON response tool internally (dist
  `src/anthropic-language-model.ts`: `jsonResponseTool = { type:
  "function", name: "json", description: "Respond with a JSON object.",
  inputSchema: responseFormat.schema }`) and forces it via
  `tool_choice: { type: "any", disable_parallel_tool_use: true }`.
  There is no public entry point to rename the tool. Empirically
  (T005 probe, loopback capture): the wire request carries exactly
  that shape, and a synthetic `tool_use` calling `"answer"` makes
  `generateText` throw `AI_NoOutputGeneratedError: No output
  generated.` — the SDK only recognises a call to its own `"json"`
  tool as output. The D6 prediction is therefore falsified on all
  four points (tool name, tool description, tool_choice shape,
  synthetic response tool name).
- **Decision:** Correct exactly the predicted wire shape, all inside
  the two frozen files that carry it:
  (1) `05_tests/golden/vercel-ai-anthropic.json` —
  `ANTHROPIC-JSONTOOL-HEADER-NEG-01` contract body `tools` →
  `[{ name: "json", description: "Respond with a JSON object.",
  input_schema: <intent schema verbatim> }]`, `tool_choice` →
  `{ type: "any", disable_parallel_tool_use: true }`, and synthetic
  response `ANTHROPIC-TOOL-RESPONSE-01` `tool_use` name `"answer"` →
  `"json"`; (2)
  `05_tests/fixtures/clean/anthropic-jsontool-header-neg-01.json` —
  the `$.tools` deep-equals value and the `$.tool_choice` assertions
  to the same shape (`tool_choice.type` `"any"`,
  `tool_choice.disable_parallel_tool_use` `true`, no `tool_choice.name`
  assertion — the SDK's choice carries no name). The fixture id, the
  intent (`schemaName: "answer"`, schema, `strict: true`), the
  `header-absent: anthropic-beta` assertion, the `body-path-absent:
  $.output_config` assertion and the `EMULATED_TOOL` capability are
  unchanged: the beta-header rule — the actual point of the book §7.2
  example — still holds, and is verified by the run (no
  `anthropic-beta` on either path).
- **Pre-change SHA-256:** golden
  `bdb880106888342edc77b33a54c6680604eb1a185d41d8dd2949c49241c7f37d`;
  fixture
  `9823cdcb337d0080e9073ece5ee314a5cc9aeeb2c0a06b3e60f972479e07c65d`.
  Post-change hashes are recorded in the T005 handoff SHA256SUMS.
- **Consequence:** On the jsonTool path the intent's `schemaName`
  (`"answer"`) is NOT carried onto the wire — only the schema body is
  (`input_schema` verbatim); the tool name is SDK-fixed. That is the
  pinned SDK's faithful behaviour, not an adapter shortcut, and T008
  compares against the corrected golden. The adapter sends the intent
  schema verbatim; it does not hand-build a tool named `"answer"` to
  match the old prediction.

## ADR-006 — Native `output_config` schema is sanitized by the pinned Anthropic provider (2026-12-04, T005)

- **Context:** The frozen oracle for
  `ANTHROPIC-JSONSCHEMA-NESTED-01` predicts the intent schema verbatim
  in `output_config.format.schema` (D6 prediction). The pinned
  provider does not forward the schema verbatim: `sanitizeJsonSchema`
  (dist `src/anthropic-language-model.ts`) drops the constraint
  keywords `minimum` / `maximum` / `minLength` / `maxLength` /
  `minItems` / `maxItems` / `enum`-adjacent constraints from the wire
  schema and folds them into synthetic `description` strings
  (`getConstraintDescription`), because Anthropic native structured
  outputs do not accept those keywords. Empirically (T005 probe,
  loopback capture of the nested fixture): `name` →
  `{ type: "string", description: "min length: 1; max length: 80." }`,
  `age` → `{ type: "integer", description: "minimum: 0; maximum:
  150." }`, `postcode` → `{ type: "string", description: "min length:
  3; max length: 10." }`, `tags` → `{ type: "array", items: { type:
  "string" }, description: "min items: 0; max items: 5." }`,
  `status` keeps `enum` + `type` with no description, top-level
  `title` / `description` / `required` / `additionalProperties: false`
  are kept. The basic-schema fixtures carry no constraint keywords and
  are unaffected (wire schema verbatim, verified in S0 and T005).
- **Decision:** Correct exactly the predicted wire schema, in two
  places: (1) the `ANTHROPIC-JSONSCHEMA-NESTED-01` contract body in
  `05_tests/golden/vercel-ai-anthropic.json`; (2) the
  `body-path-deep-equals` value on `$.output_config.format.schema` in
  `05_tests/fixtures/clean/anthropic-jsonschema-nested-01.json` —
  both to the sanitized form above. The fixture intent schema is
  unchanged (it is the intent, not the wire form).
- **Pre-change SHA-256:** golden
  `bdb880106888342edc77b33a54c6680604eb1a185d41d8dd2949c49241c7f37d`;
  fixture
  `5e900de04407c683f296fd11069ea3685ce14bf553338e62ff97c0c936163da0`.
  Post-change hashes are recorded in the T005 handoff SHA256SUMS.
- **Consequence:** The constraint keywords are preserved as
  description text on the wire, not silently lost — the provider's
  faithful mapping of Anthropic's native limits. T008 compares the
  NESTED fixture against the corrected golden; the validator still
  checks the intent schema against the §6.4 keyword subset (the intent
  is untouched).

## ADR-007 — `strict:true` has no public entry point in the pinned SDK; beta-header conditions refined (2026-12-04, T005)

- **Context:** D5 (open T005 question): the frozen intent carries
  `strict:true` on seven `vercel-ai-anthropic` fixtures, but the pinned
  native format shows no strict wire field. ADR-002 (open T005
  refinement): S0 observed no `anthropic-beta` header on the native
  path, contra the book §6.6 presumption — but the SDK source does
  contain a `structured-outputs-2025-11-13` beta, so the exact
  conditions needed determining.
- **Decision (D5 — strict):** `strict:true` is silently dropped at the
  adapter boundary, because no public entry point accepts it:
  `grep -c strict` is `0` in both `ai` 7.1.0 and `@ai-sdk/anthropic`
  4.0.114 public type declarations (`Output.object({ schema })` takes
  no strict parameter); the provider builds
  `output_config.format = { type: "json_schema", schema }` with no
  strict field; and the captured wire bodies for `strict:true`
  intents carry no `strict` key anywhere (T005 suite asserts this by
  recursive scan). The SDK never rejects it and never folds it into
  the schema — it simply has nowhere to go. The frozen golden (no
  strict wire field) therefore matches the wire and the fixtures PASS
  on the wire contract, but the intent's `strict:true` is recorded as
  DROPPED, not satisfied: T008 must not require a strict wire field
  for this adapter, and no fixture may claim strictness is enforced.
  The `strict:false` fixture is satisfiable as written (no strictness
  expressed, none required).
- **Decision (ADR-002 refinement — beta header):** The beta value
  `structured-outputs-2025-11-13` exists in the pinned SDK (dist
  `src/anthropic-prepare-tools.ts`) but is added ONLY when
  user-defined function tools are sent AND the model supports
  structured output + strict tools. Neither P040 path meets that:
  the native `outputFormat` path sends no tools (prepareTools is
  never called), and the jsonTool path calls prepareTools with
  `supportsStructuredOutput: false` for the internal `json` tool.
  Empirically: 0 of the 8 runnable T005 fixture runs carried an
  `anthropic-beta` header on either path (captures in
  `07_evidence/t005/`). ADR-002 stands: the golden asserts
  `anthropic-beta` absent on both paths. The book §6.6 "native
  missing beta header" mutation stays N/A for 4.0.114 — removing a
  header the SDK never sends is not a detectable mutation.
- **Verified, no correction needed (golden prediction):** `max_tokens:
  64000` — the model capability table lists `claude-sonnet-4-5`
  `maxOutputTokens: 64e3`, and every T005 wire body carries
  `max_tokens: 64000` on both paths.

## ADR-008 — ADR-001 resolved: pinned litellm 1.112.1 is NATIVE_PASSTHROUGH for `zai` + `json_schema` (2026-12-04, T006)

- **Context:** ADR-001 left `litellm-zai` + `json_schema` CONDITIONAL
  with three allowed resolutions (`NATIVE_PASSTHROUGH`,
  `EMULATED_TOOL_FALLBACK`, `EXPLICIT_UNSUPPORTED`) and required T006
  to determine empirically which one pinned litellm 1.112.1 produces.
  S0 had proved only `json_object` forwarding; the book's failure seed
  (LiteLLM #37720, still Open) is about `response_format` being
  silently dropped.
- **Decision (determined, not assumed):** The resolution is
  **NATIVE_PASSTHROUGH**. Loopback probe (T006, real
  `litellm.completion()`, model `zai/glm-5.3`, mock on 127.0.0.1):
  `json_schema` basic, nested and `strict:false` intents each produced
  exactly one `POST /chat/completions` whose body carries
  `response_format: {type: "json_schema", json_schema: {name, strict,
  schema}}` verbatim — name, strict flag and schema body all intact,
  no tool fallback, no local rejection, no silent drop. `json_object`
  and `json_tool` (`tools` + forced `tool_choice`) also forward
  verbatim. The 400 case is a *provider* outcome, not a local one:
  when the mock returns HTTP 400 with
  `code: "unsupported_response_format"`, litellm raises
  `litellm.BadRequestError` (`ZaiException`, `status_code` 400), which
  the runner normalises to `EXPLICIT_UNSUPPORTED` — that is the
  resolution the boundary fixture pins, and it is reached through the
  provider's error, not through litellm refusing the call itself.
- **Pre-change SHA-256:** no fixture or golden change (the golden
  already records the NATIVE_PASSTHROUGH wire shape as its primary
  contract; the probe confirms it, it does not correct it).
- **Consequence:** T008 may accept `NATIVE_PASSTHROUGH` for all seven
  `litellm-zai` + `json_schema` fixtures. A silent drop of
  `response_format` remains a `CONTRACT_VIOLATION` in every case — the
  runner's per-fixture checks assert the field is present, so a future
  litellm version that drops it fails loudly instead of passing.
  `strict:true` / `strict:false` are both forwarded verbatim (unlike
  the Vercel adapter's D5 drop in ADR-007).

## ADR-009 — `litellm-zai` NESTED oracle name corrected to `contact_summary` (2026-12-04, T006)

- **Context:** Same class as ADR-004 (OpenAI NESTED). The frozen
  oracle for `LITELLM-ZAI-JSONSCHEMA-NESTED-01` contradicts its own
  intent. The fixture's `intent.schemaName` is `"contact_summary"`
  (and the schema itself carries `"title": "ContactSummary"`), but the
  fixture's request assertion (`$.response_format.json_schema.name` ==
  `"answer"`) and the golden contract body
  (`response_format.json_schema.name` == `"answer"`) were copied
  verbatim from `LITELLM-ZAI-JSONSCHEMA-BASIC-01`, whose intent
  schemaName genuinely is `"answer"`. Probe evidence (T006 loopback
  capture of the nested fixture): litellm forwards the name verbatim,
  so the faithful wire request carries `"contact_summary"` — judging
  it against the copied oracle would be a false CONTRACT_VIOLATION.
  All nine other litellm-zai fixtures are consistent (their intents
  all declare schemaName `"answer"`).
- **Decision:** Correct exactly two values, both `"answer"` ->
  `"contact_summary"`: (1) the `body-path-equals` assertion on
  `$.response_format.json_schema.name` in
  `05_tests/fixtures/clean/litellm-zai-jsonschema-nested-01.json`;
  (2) the `response_format.json_schema.name` field of the
  `LITELLM-ZAI-JSONSCHEMA-NESTED-01` contract in
  `05_tests/golden/litellm-zai.json`. No other field, fixture, or
  golden changes. The runner sends `intent.schemaName` verbatim for
  every fixture; T008 compares against the corrected golden.
- **Pre-change SHA-256:** fixture
  `44cdb5173e7bcac433b4e42b72591eb5f42073f8b33e1bf466dcf439e7811e85`;
  golden
  `e666fa31cd51f98c95c655046102690b1715e9c4596e1c81daa9709f7d4d2598`.
  Post-change hashes are recorded in the T006 handoff SHA256SUMS.
- **Consequence:** `npm run test:fixtures` still validates 30/30
  (the validator does not cross-check name vs. schemaName — that gap
  is noted for T008, not silently patched here); the T006 adapter
  tests judge NESTED against the corrected oracle and pass on the
  faithful wire request.

## ADR-010 — Response-normalizer precedence rules (2026-12-04, T007)

- **Context:** The three adapters surface the same provider outcome
  differently (T004: OpenAI parses refusal/incomplete into
  `normalizedResult`; T005: Vercel throws `AI_NoObjectGeneratedError`
  and classifies via wire `stop_reason`; T006: litellm returns
  refusal/incomplete as normal completions). T007's normalizer
  (`src/core/response-normalizer.ts` + `src/core/error-taxonomy.ts`)
  unifies them from the `WireObservation` alone; T008's oracle will
  compare its category against each fixture's frozen
  `expected.responseClass`, so the precedence must be frozen here.
- **Decision (precedence, deterministic, fail-closed):**
  1. A present `normalizedError` is never success. REFUSAL/INCOMPLETE
     follow the wire's terminal signal when the wire carries one
     (`refusal` field / `stop_reason: refusal` /
     `finish_reason: length` / `stop_reason: max_tokens`), else the
     adapter's category. ADAPTER_PARSE_ERROR is never overridden by
     wire text that happens to JSON-parse (the SDK threw).
     PROVIDER_ERROR/EXPLICIT_UNSUPPORTED are re-derived from the wire
     error envelope when it is a known envelope, else the adapter's
     category is kept. An unrecognised adapter category string is
     HARNESS_ERROR.
  2. HTTP status >= 400, or an error envelope at any status, is
     classified by `classifyHttpError`: 400 + unsupported signal
     (`unsupported_*` code or "not supported"/"unsupported" message)
     → EXPLICIT_UNSUPPORTED; 429 (rate limit), 500/502/503 and any
     other error → PROVIDER_ERROR; an unrecognised error envelope →
     HARNESS_ERROR. `retryable` is always false — the 429 mapping is
     mapping only, never retried (book §6.5; no real service exists).
  3. On a success envelope: refusal → incomplete → tool calls
     (arguments must JSON-parse) → text content (must JSON-parse).
     Text on a `json_tool` run with no tool call is
     ADAPTER_PARSE_ERROR.
  4. Unknown envelope shapes, missing/empty success content, and
     malformed observations are HARNESS_ERROR (inconclusive), never
     success.
- **Decision (STRUCTURED_TEXT vs JSON_OBJECT_TEXT):** the wire text is
  identical in both cases; only the requested mode distinguishes
  them. Mode comes from the caller's explicit `mode` option, else is
  inferred from the captured `requestBody`
  (`response_format.type`; Anthropic `output_config.format` /
  `tools`-without-`output_config`), else defaults to
  STRUCTURED_TEXT with the source recorded in `detail.modeSource`.
  `adapterId` never influences the classification (tested by swap).
- **Consequence:** Verified against the real T004/T005/T006 captured
  observations: 28/28 runnable fixtures normalize to their frozen
  `expected.responseClass` (the 2 vercel-ai-anthropic `json_object`
  fixtures are NOT_APPLICABLE per D4 and produce no observation).
  T008 compares `normalizeResponse(observation, { mode })` against
  `expected.responseClass`; no fixture `expected` was changed.

## ADR-011 — Vercel native-beta mutation is version-dependent; synthetic basis with contract override (2026-12-04, T008)

- **Context:** PROJECT_BOOK.md §6.6 lists "native 模式缺失 beta Header"
  as a known Vercel mutation, which presumes the native path sends a
  structured-outputs beta header. ADR-002/ADR-007 already record the
  opposite for the pinned `@ai-sdk/anthropic` 4.0.114: the header is
  never sent on the native path (0 of 8 runnable T005 fixture runs
  carried one), so removing it from a real capture is a no-op and any
  detector that flagged the clean capture would be a false positive.
  The T008 brief requires 18/18 detection with an expected finding
  code each, and forbids lowering the threshold or deleting the
  mutant; the brief also says to check the fixture oracle first when
  a mutation is not detected.
- **Decision (oracle re-checked, oracle is correct):** the frozen
  golden (which asserts `anthropic-beta` ABSENT on the native path)
  is correct for 4.0.114. The mutation is therefore built as
  `basis: synthetic` with a `contract_override`: the frozen native
  contract plus the beta header the book presumes, and a
  `pre_mutation_observation` (the beta-carrying request). The runner
  proves the pre-mutation observation PASSES the override contract
  and the mutant (header removed) fails with `BETA_HEADER_MISSING`,
  so the detector's header-present logic is genuinely exercised.
  The frozen golden is untouched; `judgeFixture` skips the base
  fixture's request assertions for override judgements (they encode
  the frozen beta-absent reality the override contradicts by
  design). If a later SDK version starts sending the header on the
  native path, re-base this fixture as a capture-transform via ADR.
- **Consequence:** 18/18 detection holds without faking a golden or
  a false positive. The synthetic basis is visible in the mutation
  fixture, the T008 report, and this ADR — it is not hidden.

## ADR-012 — Oracle shape-validation scope and adapter-claim consistency (2026-12-04, T008)

- **Context:** T007's normalizer does no shape validation (limitation
  2): valid JSON with the wrong shape is still a success category
  there. The T008 brief makes shape validation the Oracle's job. But
  the frozen synthetic responses are a fixed `{"answer":"yes"}` for
  every fixture, including the three NESTED fixtures whose schemas
  require `name` / `age` / `address` / `tags` / `status` — a full
  required/additionalProperties check on text payloads would
  false-positive on clean fixtures.
- **Decision (shape scope):** text payloads (STRUCTURED_TEXT /
  JSON_OBJECT_TEXT) are checked only for root type and for the type /
  enum / constraint of properties present in BOTH the payload and the
  intent schema; missing-required and additional-property are never
  reported for text. Tool-call arguments (json_tool mode, where the
  arguments ARE the structured output and every clean fixture uses
  the basic answer schema) get the full check, including `required`
  and `additionalProperties: false`. The schema reference is the
  intent schema; its property/type set agrees with the golden wire
  schema (ADR-006 sanitization only folds constraint keywords into
  descriptions). The Oracle also catches wire schema-name mismatches
  (`SCHEMA_NAME_MISMATCH`) via the golden body diff — the gap ADR-004
  notes the fixture validator does not cover.
- **Decision (adapter-claim consistency):** the wire-derived
  normalizer alone cannot detect a mis-normalization, because it
  trusts the wire (ADR-010). The Oracle therefore additionally
  derives what the adapter itself recorded (`normalizedResult` /
  `normalizedError`) and compares it with the wire-derived category:
  success recorded over a provider error → `PROVIDER_ERROR_AS_SUCCESS`,
  over incomplete → `INCOMPLETE_AS_SUCCESS`, text recorded over a
  tool call → `TOOL_CALL_NOT_NORMALIZED`, and so on. This layer is
  what detects the three response-side mutants; all 28 clean
  captures are claim-consistent, so it contributes 0 false positives.
- **Consequence:** valid-JSON-but-wrong-shape text is caught
  (`SHAPE_MISMATCH`, `TOOL_ARGS_INCOMPLETE`); clean FPR stays 0/30.
  A future fixture whose synthetic response is designed to satisfy
  its full schema may lift the text-payload restriction via ADR.

## ADR-013 — `contract:mutations` now routes through the CLI (2026-12-04, T009)

- **Context:** T008 shipped `contract:mutations` as `node scripts/run-mutations.mjs`
  (frozen-capture Oracle run + T008 evidence files). T009 adds a `mutations`
  CLI command that does the same judgement and additionally writes a
  `provider-contract.report/v1` JSON + Markdown pair. Two entry points for
  the same suite would drift.
- **Decision:** `contract:mutations` now runs `node scripts/provider-contract.mjs mutations`.
  The CLI command reuses the T008 runner (`loadProjectInputs` + `runMutations` +
  `runCleanSuite`) unchanged and still writes the same two T008 evidence files
  (`07_evidence/t008/clean-suite-results.json`, `mutation-results.json`);
  verified byte-identical to the committed T008 files. `scripts/run-mutations.mjs`
  is kept on disk (unused) so the T008 handoff's documented command still exists
  as a file, but it is no longer wired to any npm script.
- **Consequence:** one canonical mutation path; the CLI report is the new
  machine-readable output for the suite.

## ADR-014 — Run-report shape: a run report wraps per-fixture `provider-contract.report/v1` entries (2026-12-04, T009)

- **Context:** the frozen `ProviderContractReport` type (T003) describes ONE
  fixture (one adapter, one fixture_id, its findings). A whole-suite run
  covers 3 adapters × 30 fixtures, so a single flat object cannot hold it
  without inventing a new schema version.
- **Decision:** a run report keeps `schema_version: "provider-contract.report/v1"`
  and adds run-level fields (`kind: "run"`, `run_id`, `suite`, run-level
  `status`/`summary`, `adapters`, `durationMs`, `runHash`, `selfHash`) plus a
  `results` array whose entries ARE the frozen per-fixture reports (each with
  a single-entry `summary`, total 1). Each entry additionally carries the full
  Oracle verdict, the wire observation it was judged from (null for
  NOT_APPLICABLE), its duration, and an optional `harnessError`. `verify-report`
  recomputes summary counts, overall status (worst verdict; N/A and
  EXPECTED_UNSUPPORTED never fail a run), `runHash` (canonical verdict hash),
  and `selfHash` from the JSON alone; anything not re-derivable is an error.
  Mutation reports use the same shape with `suite: "mutations"` plus a
  `mutationSummary`; entry identity there is `mutation_id` (several mutants
  share one base fixture), so uniqueness checks and `compare` key on
  `mutation_id ?? fixture_id`.
- **Consequence:** `compare` ignores run metadata (run_id, timestamps,
  durations) and exits 0 only when verdicts and finding codes are identical
  (diff-like semantics: 1 when they differ, 2 on usage/input errors).
  `run`/`mutations` exit 1 on any failing verdict, never 0.

## ADR-015 — Mutation Lab replays the frozen judged mutation run; it is not a live re-run (2026-12-04, T010)

- **Context:** Book §5.1 shows Mutation Lab as “[mutation ▼] [Inject] [Re-run]” and
  §4 asks the user to “run Mutation Lab, confirm the detector finds the problem”. A live
  adapter re-run from the browser would need the full live suite (~64–71 s, LiteLLM leg
  dominates, T009) and a server round-trip the UI does not have; the UI is a static
  local page over bundled report data.
- **Decision:** The Lab's Inject + Re-run replays the frozen judged mutation report
  (`mutations-report.json`, the T008 Oracle judgement over the 18 frozen mutation
  fixtures, 18/18 detected) for the selected mutation and reports DETECTED / MISSED
  against the expected finding code. The panel states in plain text that this is an
  offline replay of frozen judged data and does not execute a live adapter run.
- **Consequence:** The Lab demonstrates detection against frozen evidence; it does not
  prove a fresh live run would detect the same mutation. A live re-run button is a
  T011-or-later server-side feature, not claimed here.

## ADR-016 — `npm run build` now also builds the UI; Vitest no longer double-runs `dist/` tests (2026-12-04, T010)

- **Context:** The task card requires the UI to be buildable, but `npm run build` was
  `tsc` only. Separately, T009 recorded that `npm test` ran every test twice (src +
  compiled `dist/`), inflating the count to 408.
- **Decision:** `build` is now `tsc -p tsconfig.json && vite build` (UI to `dist-web/`,
  git-ignored). A `vitest.config.ts` excludes `dist/` and `tests-e2e/` (Playwright page
  tests need a browser + dev server, not the unit runner). No test was deleted; the
  full suite now reports its true count, 204 tests / 10 files.
- **Consequence:** `test:cli` (which runs `build`) now builds the UI as well. T011's
  gate counts should use the 204 baseline, not T009's doubled 408.

## ADR-017 — Run-report entries carry `droppedIntentFields` (additive, ADR-014 addendum); ADR-007 exception recorded against book §3.3 (2026-12-04, T013)

- **Context:** T012/F-04: the pinned Vercel AI SDK drops the declared `strict:true` intent on 7 `vercel-ai-anthropic` fixtures (6 `json_schema` + 1 `json_tool`) — the SDK has no public strict entry point — yet the fixtures PASS and the drop is invisible in run reports. PROJECT_BOOK.md §3.3 says silent parameter drop is always a `CONTRACT_VIOLATION`; ADR-007 carved an exception (no public entry point exists) without amending that blanket rule or surfacing the drop.
- **Decision:** (a) The ADR-007 exception is hereby recorded explicitly against book §3.3: for `vercel-ai-anthropic` fixtures with intent `strict:true`, dropping `strict` is a documented SDK limitation, not a CONTRACT_VIOLATION — failing these fixtures would make the suite unpassable for faithful SDK behaviour. The exception covers exactly this adapter + field; no other silent drop is excepted. (b) The drop is surfaced on the report: each run-report entry gains an optional additive field `droppedIntentFields: string[]` (present only when non-empty), populated by the live runner and the mutations CLI from the fixture's adapter + intent, rendered as a "Dropped intent fields" section in the Markdown export and as a note in the UI cell detail. (c) ADR-014 is amended additively only: no existing field is removed or renamed, `schema_version` stays `provider-contract.report/v1`, reports written before T013 still validate, and the determinism `runHash` is unchanged (it covers Oracle verdicts only).
- **Consequence:** a reader of the matrix or the run report can now see that 7 vercel fixtures PASS with `strict` dropped. `verify:report` validates the new field when present (non-empty string array) and ignores its absence. The frozen runHash `d975d0d5…b96c` and determinism hash `cd482cbf…5da4b` are unchanged (verified by re-running both gates in T013).

## ADR-018 — Normalizer: an adapter REFUSAL/INCOMPLETE error contradicting a clean success wire is HARNESS_ERROR (ADR-010 addendum) (2026-12-04, T013)

- **Context:** T012/F-02: in `normalizeResponse` step 1, when the adapter reported REFUSAL/INCOMPLETE and the wire carried no terminal signal, the normalizer fell back to the adapter's category. The "wire-derived" category was then the adapter's own claim, `checkAdapterClaim` compared the claim against itself, and `judgeFixture` returned PASS with zero findings for a success wire + adapter REFUSAL error on a refusal fixture (T012 Probe A). ADR-012's claim-consistency layer was one-directional: it caught success-over-error, never error-over-success. No live adapter can produce this observation through the real SDK paths (the SDK's error derives from the same wire envelope), so no live verdict changes; the hole is in the Oracle's advertised independence.
- **Decision:** when the wire carries no terminal signal AND is a clean success envelope (2xx status, recognised OpenAI/Anthropic shape, with text or tool-call content), an adapter REFUSAL/INCOMPLETE error is HARNESS_ERROR (inconclusive), never the adapter's category. When the wire is not a clean success envelope (no content to judge from), the adapter's category still stands, flagged in `detail.warnings` — the old fallback is kept for exactly the cases where the wire proves nothing. The PROVIDER_ERROR / EXPLICIT_UNSUPPORTED branch is untouched (it already re-derives from the wire error envelope when one exists). ADR-010's precedence is amended by this addendum only; no other step changes.
- **Consequence:** Probe A now judges HARNESS_ERROR (`RESPONSE_INCONCLUSIVE`), not PASS. All 28 clean fixtures still judge the same (their refusal/incomplete captures carry wire terminal signals), so the frozen runHash and determinism hash are unchanged. A regression case for the Probe-A observation is now asserted in the normalizer and Oracle unit tests.

## ADR-019 — `verify:offline` writes its outputs to git-ignored scratch, not committed evidence (2026-12-04, T013)

- **Context:** T012/F-09: `scripts/verify-offline.mjs` wrote `verify-offline.{json,run.log,strace.log}` under committed `07_evidence/runtime_logs/`; the JSON embeds timestamps and durations, so every re-run dirtied the tree (the review started with exactly those 3 files dirty) and broke the T014 freeze precondition of a clean working tree.
- **Decision:** the three outputs now go to `04_source/artifacts/verify-offline/` (git-ignored via `artifacts/`). The committed files under `07_evidence/runtime_logs/` are frozen T011 snapshots and are not updated by re-runs. Nothing else changes: same strace audit, same live-run checks, same frozen runHash comparison.
- **Consequence:** `npm run verify:offline` leaves `git status` clean. T014 must not expect fresh offline evidence under `07_evidence/runtime_logs/`; the live audit output lives in `artifacts/verify-offline/`.

## ADR-020 — Lint rule `no-external-url` is string-aware (T012/F-01 fix) (2026-12-04, T013)

- **Context:** T012/F-01: the `stripTsComments` regex treated the `//` inside any URL literal as a comment start, deleting every `http(s)://` literal before the `no-external-url` rule could see it — the rule could never fire on TS/JS. No non-loopback URL exists in the code today, so nothing leaked; the gate itself was vacuous.
- **Decision:** the TS/JS comment stripper is now a small scanner that blanks comments but copies string and template-literal contents verbatim (code inside `${ ... }` interpolations is scanned as code). The rule set is otherwise unchanged, and the gate is strictly stronger: code that was previously invisible past a `//` inside a string is now visible to every rule. A self-test runs inside every `npm run lint` invocation: a planted external URL in a string literal must trip the rule, a URL in a comment and a loopback URL must not; if the self-test fails, lint fails. Known limitation (documented in the script header): a regex literal containing `//` is not specially recognised; no such literal exists in the scanned tree today.
- **Consequence:** `npm run lint` still exits 0 on the current tree and exits 1 on a planted `fetch("https://api.openai.com/v1")` (verified in T013). No allowlist was added.

## ADR-021 — Release docs live beside the ZIP, not inside the frozen tree; FIX-R1 two-stage re-freeze (2026-12-04, FIX-R1)

- **Context:** R1 FAIL P1-R1-01: `08_release/README.md`, `HOW_TO_REPRODUCE.md`, `LOGS_INDEX.md` still named the T014 freeze (`cc1fc95`, 4,422,356 B, SHA-256 `9eec053a…`) after FIX-INDEX re-froze as `c660932` (4,434,777 B, SHA-256 `fb4af548…`). The docs were written in the T014 paperwork phase naming the then-current freeze and were never updated when the ZIP identity changed. A README inside the ZIP cannot name the final ZIP SHA-256: the SHA depends on the frozen tree, which would include the README itself (circular). The same circularity applies to any handoff `RESULT.md` that names its own freeze commit.
- **Decision:** (a) `08_release/` (README, HOW_TO_REPRODUCE, LOGS_INDEX, RELEASE_NOTES, RELEASE_MANIFEST.json, SHA256SUMS, sbom.json, THIRD_PARTY_NOTICES.md, review copies, screenshots, the ZIP, the Git bundle) stays OUT of the frozen git tree — the ZIP is `git archive` of the frozen source+handoff tree only, exactly as T014 designed it (the `e23e113` paperwork commit tracking `08_release/` was convenience, not part of the freeze design, and is reverted by the FIX-R1 source freeze). The release docs are corrected to the final freeze identity AFTER the ZIP is built, verified by `sha256sum -c SHA256SUMS` and by Drive MD5+size, and archived on Drive. (b) Two-stage re-freeze is kept: source freeze S2 (all content fixes + complete T014 / FIX-INDEX / FIX-R1 handoffs in-tree) → regenerate REVIEW_INDEX.md + REVIEW_PACK_01/02.md from S2 → final freeze F2 (S2 tree with ONLY those 3 generated files replaced) → ZIP from F2 → manifest / SHA256SUMS / notes / docs regenerated with the F2 ZIP identity. (c) A handoff `RESULT.md` in the frozen tree names its source freeze and the ZIP built from it (historical record, as T014's RESULT.md names `cc1fc95`); the FINAL freeze + ZIP identity is recorded in `RELEASE_NOTES.md` and `PROGRESS.md` (paperwork, outside the ZIP).
- **Consequence:** the R1 class of bug cannot recur silently: the freeze procedure regenerates every identity-carrying document from the final ZIP, and the stale-freeze sweep (grep for the previous freeze commit / byte count / SHA-256 / row count over every indexed file) must show zero unexplained hits before the R2 draft is written.
