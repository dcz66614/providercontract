# P040-T003 — decisions.md

## D1. `litellm-zai` + `json_schema` is CONDITIONAL (ADR-001)

- Book §3.3 allows two outcomes for Z.AI `json_schema`: a supported
  tool fallback or an explicit unsupported. S0 proved only that
  `response_format: json_object` is forwarded intact; it never ran
  `json_schema` down the Z.AI path, and the failure seed (LiteLLM
  #37720, still Open) is about silent dropping.
- All 7 `litellm-zai` + `json_schema` fixtures declare capability
  `CONDITIONAL` with the allowed resolutions in `expected.reason`:
  `NATIVE_PASSTHROUGH`, `EMULATED_TOOL_FALLBACK`,
  `EXPLICIT_UNSUPPORTED`. Silent drop is never an allowed resolution.
- Recorded as ADR-001 in `00_control/DECISIONS.md` (new file — the
  control log did not exist yet). T006 resolves which one pinned
  litellm 1.112.1 actually produces; T008 may only accept a listed
  resolution.

## D2. No `anthropic-beta` header on the native Anthropic path in 4.0.114 (ADR-002)

- Book §6.6 presumes the native path sends a structured-outputs beta
  header ("native 模式缺失 beta Header" mutation). S0 observed the
  opposite for the pinned SDK: `@ai-sdk/anthropic` 4.0.114 sent
  `anthropic-version: 2023-06-01` and NO `anthropic-beta` header on the
  native `output_config.format.type=json_schema` path.
- The golden asserts `anthropic-beta` ABSENT on native and on
  `jsonTool` (the latter is also the book §7.2 example's explicit rule).
- Consequence for T008: the §6.6 "native missing beta header" mutation
  is version-dependent for 4.0.114 — if the header is never sent,
  removing it is not a detectable mutation (N/A for this version, not a
  missed detection).

## D3. Fixture schema extensions beyond plan §4.2 (ADR-003)

- Plan §4.2 is the contract, but book §7.1 requires an
  `expected_verdict` per fixture and §3.3/§7.1 require unsupported/N/A
  combinations to carry their reason. Added two additive fields inside
  `expected`: `reason` (validator-required for CONDITIONAL /
  EXPLICIT_UNSUPPORTED / NOT_APPLICABLE) and `expectedVerdict`
  (PASS | EXPECTED_UNSUPPORTED | NOT_APPLICABLE, must agree with
  `capability` — enforced by the validator).
- Field name is `syntheticResponseId` (plan §4.2) over the book §7.2
  example's `synthetic_response_id`; the plan is the contract per the
  task brief.

## D4. `vercel-ai-anthropic` has no `json_object`-only mode

- Pinned AI SDK (`ai` 7.1.0 + `@ai-sdk/anthropic` 4.0.114) exposes no
  `json_object`-only output mode for Anthropic. Both `json_object`
  fixtures for this adapter are `NOT_APPLICABLE` with an explicit
  reason, empty assertion list, and `null` golden contract.

## D5. `strict:true` for `vercel-ai-anthropic` is an open T005 question

- The pinned Anthropic native `output_config.format` carries no strict
  wire field, so the strict slot for this adapter uses `strict:false`
  (satisfiable with no strictness expressed). Whether `strict:true` is
  silently dropped, explicitly rejected, or folded into the schema is a
  T005 determination; no `strict:true` fixture is asserted for this
  adapter in the frozen 30. Documented in `PROVENANCE.md` and
  `00_control/DECISIONS.md`, not silently dropped.

## D6. Golden `tools` / `tool_choice` shapes are predictions for T004–T006 to verify

- `json_tool` golden bodies are written per the public provider API
  shape (OpenAI-style function tools for `openai-node` / `litellm-zai`;
  Anthropic `input_schema` tools for `vercel-ai-anthropic`). T004–T006
  verify each exact wire shape against the pinned SDK; a mismatch is
  corrected via ADR, never by editing a frozen fixture silently.

## D7. Fixture count is fixed at 30

- 10 per adapter: 4 request-mapping, 3 response, 3 boundary.
  `test:fixtures` fails if the count, the per-adapter split, or any
  fixture's validation fails. One test expectation was fixed during
  this task (not a fixture): the suite initially expected
  STRUCTURED_TEXT x2 per adapter, but the three request-mapping
  fixtures legitimately run against the structured-text synthetic
  response, so the correct count is x4. The fixtures were not changed
  to fit the test.

## D8. Fixture validation suite lives under `src/core/`

- `tsconfig.json` sets `rootDir: src`, so a test file outside `src/`
  would escape `npm run typecheck` and break `npm run build`. The
  `test:fixtures` vitest suite is therefore at
  `04_source/src/core/fixture-validation.test.ts` (typechecked, runnable
  by both `npm run test:fixtures` and `npm test`). It reads fixture
  JSONs from `05_tests/` by absolute path.

## D9. Pre-existing working-tree modifications were NOT touched

- When T003 started, `git status` already showed modified S0 evidence
  files (`07_evidence/s0/*` — a re-run of `verify:s0`, timestamps/ports
  only). Those modifications are not T003's work and were left
  uncommitted; the T003 work commit (`0f90fe9`) contains only the 40
  T003 files listed in `changed_files.txt`.

## D10. Synthetic prompt is frozen

- Every adapter run uses the single synthetic prompt `"Answer with
  JSON."` (`SYNTHETIC_USER_PROMPT` in `core/types.ts`, matching the S0
  prompt) so golden request bodies are comparable across adapters.
  T004–T006 must send exactly this prompt for fixture runs.
