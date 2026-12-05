# P040-T008 — Independent Oracle & 18 Mutations: Evidence Report

- **TASK_ID:** P040-T008
- **STATUS:** PASS
- **BASE_COMMIT:** 6957f2d
- **DATE (UTC):** 2026-12-04 ~08:26–08:40 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## What was built

### Oracle (`04_source/src/oracle/`, independent of all adapters)

- `canonicalize.ts` — canonical JSON (sorted keys, arrays order-preserving,
  strict types), JSON-path lookup, recursive path diff
  (`MISSING` / `UNEXPECTED` / `VALUE_CHANGED` / `TYPE_CHANGED`).
- `header-policy.ts` — lower-cased header names, exact-value compare for
  golden-listed headers, absent-header enforcement, unexpected-header
  detection; volatile headers default to none (no clean fixture lists
  any, and observations only ever carry allowlisted headers).
- `finding-codes.ts` — the finding-code catalogue and the deterministic
  (path, diff-kind, mode) → code table.
- `shape-validator.ts` — payload shape validation against the intent
  schema (§6.4 subset). Text payloads are checked only for root type
  and for properties present in both payload and schema (the frozen
  NESTED fixtures' synthetic `{"answer":"yes"}` does not satisfy the
  nested schema, so missing-required / additional-property are never
  reported for text); tool-call arguments get the full check.
- `oracle.ts` — `judgeFixture`: fixture assertions + full golden body
  diff + header policy, promotions (field-wrong-level relocation,
  mode-swap subsumption, json_tool-as-free-text, missing-ancestor
  suppression), response class via
  `normalizeResponse(observation, { mode: fixture.mode })` (ADR-010),
  adapter-claim consistency (what the adapter recorded vs. the
  wire-derived category — this is what catches mis-normalization
  mutants), shape validation, CONDITIONAL resolution (ADR-001), and
  fail-closed verdict computation.
- No strict wire field is ever required for `vercel-ai-anthropic`
  (ADR-007): all 7 `strict:true` Vercel fixtures PASS on the wire
  contract, and no fixture claims strictness is enforced for that
  adapter.
- The Oracle never imports adapter code and never compares vendor
  bodies to each other.

### Mutations (`04_source/src/mutations/` + `05_tests/fixtures/mutations/`)

- `mutation-schema.ts` — `provider-contract.mutation/v1` validator +
  loader. `mutation-runner.ts` — clean suite, mutation runner,
  canonical run hash.
- 18 mutation fixtures (6 per adapter), generated deterministically
  by `04_source/scripts/build-mutation-fixtures.mjs` from the frozen
  T004/T005/T006 captures; each file records its transform audit
  trail. Re-running the generator reproduces the files byte-identically.
- 17 are `capture-transform` (one transform of a real capture); 1 is
  `synthetic` — see the version-dependent case below.

### Scripts (`04_source/scripts/`, `package.json`)

- `test:oracle` — unit tests (`src/oracle`, `src/mutations`) + contract
  tests (`05_tests/contract`, run via `vitest run --root ..` because
  vitest's default root cannot see files outside `04_source/`).
- `contract:mutations` — `scripts/run-mutations.mjs` (builds, runs the
  clean suite + all 18 mutations, writes evidence JSON).
- `verify:determinism` — `scripts/verify-determinism.mjs` + worker:
  N fresh `node` processes, one SHA-256 per run.

## Results

| Gate | Result |
|---|---|
| Known-mutation detection | **18/18**, each with its expected finding code, verdict CONTRACT_VIOLATION |
| Clean false positives | **0/30** (28 PASS + 2 NOT_APPLICABLE, budget ≤ 1/30) |
| Determinism (process-level) | **100/100 identical SHA-256** — `cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b` |
| Determinism (in-process, contract test) | 100/100 identical |
| `npm run test:oracle` | 43/43 (34 unit + 9 contract) |
| Full `npm test` | 338/338, 16 files |
| `npm run typecheck` | exit 0 |
| `npm run test:fixtures` | 25/25 (30/30 fixtures valid) |
| `npm run test:normalizer` | 65/65 (regression) |
| Adapter suites | openai 13/13, vercel-anthropic 16/16, litellm 16/16 (regression) |
| `npm run verify:s0` | S0 PASS, 0 external requests (regression) |

## Mutation table (all DETECTED)

| Mutation | Expected code | Found codes |
|---|---|---|
| OPENAI-DROP-RESPONSE-FORMAT-01 | PARAM_DROPPED | PARAM_DROPPED |
| OPENAI-SCHEMA-MODE-SWAP-01 | MODE_SWAPPED | MODE_SWAPPED |
| OPENAI-DROP-SCHEMA-01 | SCHEMA_DROPPED | SCHEMA_DROPPED |
| OPENAI-STRICT-FLIP-01 | STRICT_FLIPPED | STRICT_FLIPPED |
| OPENAI-FIELD-WRONG-LEVEL-01 | FIELD_WRONG_LEVEL | FIELD_WRONG_LEVEL |
| OPENAI-PROVIDER-ERROR-AS-SUCCESS-01 | PROVIDER_ERROR_AS_SUCCESS | PROVIDER_ERROR_AS_SUCCESS |
| ANTHROPIC-NATIVE-MISSING-BETA-01 | BETA_HEADER_MISSING | BETA_HEADER_MISSING |
| ANTHROPIC-JSONTOOL-BETA-UNEXPECTED-01 | BETA_HEADER_UNEXPECTED | BETA_HEADER_UNEXPECTED |
| ANTHROPIC-LOSE-OUTPUT-SCHEMA-01 | SCHEMA_DROPPED | SCHEMA_DROPPED |
| ANTHROPIC-JSONTOOL-NOT-FORCED-01 | TOOL_NOT_FORCED | TOOL_NOT_FORCED ×2 (two paths) |
| ANTHROPIC-LOSE-TOOL-USE-ARGS-01 | TOOL_ARGS_INCOMPLETE | TOOL_ARGS_INCOMPLETE |
| ANTHROPIC-INCOMPLETE-AS-SUCCESS-01 | INCOMPLETE_AS_SUCCESS | INCOMPLETE_AS_SUCCESS |
| LITELLM-DROP-RESPONSE-FORMAT-01 | PARAM_DROPPED | PARAM_DROPPED |
| LITELLM-LOSE-TOOLS-01 | TOOLS_DROPPED | TOOLS_DROPPED |
| LITELLM-LOSE-TOOL-CHOICE-01 | TOOL_CHOICE_DROPPED | TOOL_CHOICE_DROPPED |
| LITELLM-JSONTOOL-AS-FREE-TEXT-01 | JSON_TOOL_AS_FREE_TEXT | JSON_TOOL_AS_FREE_TEXT |
| LITELLM-JSON-MODE-LEAK-01 | UNSUPPORTED_PARAM_LEAKED | UNSUPPORTED_PARAM_LEAKED |
| LITELLM-TOOL-CALL-NOT-NORMALIZED-01 | TOOL_CALL_NOT_NORMALIZED | TOOL_CALL_NOT_NORMALIZED |

Every mutant produces exactly one finding, except
ANTHROPIC-JSONTOOL-NOT-FORCED-01, which reports the same code at two
paths (`$.tool_choice.type` changed and
`$.tool_choice.disable_parallel_tool_use` missing) — two fields of the
one forced form, both correctly flagged.

## The version-dependent mutation (read this first)

**ANTHROPIC-NATIVE-MISSING-BETA-01** cannot be built as a
capture-transform: ADR-002/ADR-007 record that the pinned
`@ai-sdk/anthropic` 4.0.114 never sends `anthropic-beta` on the native
path, so removing it from a real capture is a no-op — any detector
that flagged the clean capture would be a false positive. The oracle
(the frozen golden, which asserts the header ABSENT) was re-checked
and is correct; the mutation is N/A as a real-SDK regression for this
version, not a missed detection.

Resolution (documented in the mutation fixture and in decisions.md):
the fixture is `basis: synthetic` with a `contract_override` — the
frozen native contract plus the beta header the book presumes — and a
`pre_mutation_observation` (the beta-carrying request). The runner
proves the pre-mutation observation PASSES the override contract and
the mutant (header removed) fails with BETA_HEADER_MISSING, so the
detector's header-present logic is genuinely exercised. The frozen
golden is untouched; no threshold was lowered; no mutant was deleted.
If a later SDK version starts sending the header on the native path,
this fixture should be re-based as a capture-transform via ADR.

## CONDITIONAL resolutions observed (litellm-zai + json_schema)

6 × NATIVE_PASSTHROUGH, 1 × EXPLICIT_UNSUPPORTED (the 400 boundary
fixture). All within the ADR-001 allowed set. Silent drop is never a
resolution: the drop mutant is CONTRACT_VIOLATION (PARAM_DROPPED).

## Shape validation evidence

- Unit tests: `{"answer":123}` against the basic schema →
  SHAPE_MISMATCH at `$.payload.answer`; `{"answer":"yes"}` against the
  nested schema → no findings (scope rule); `{}` tool arguments →
  TOOL_ARGS_INCOMPLETE (missing required `answer`).
- The Oracle catches a schema-name mismatch on the wire
  (`SCHEMA_NAME_MISMATCH`) — the gap ADR-004 notes the fixture
  validator does not cover.

## Known limitations

1. The Oracle contract suite judges the frozen T004/T005/T006
   captures, not live adapter runs. Live adapter → Oracle end-to-end
   is T011's scope; the adapter suites (13/13, 16/16, 16/16) already
   prove the captures come from real SDK runs.
2. The native-beta mutation is synthetic (see above) — it validates
   the detector, not a real regression of the pinned SDK version.
3. Text-payload shape validation deliberately does not report
   missing-required or additional properties (frozen NESTED fixtures'
   synthetic responses would false-positive otherwise); full shape
   checking applies to tool-call arguments only.
4. `ANTHROPIC-JSONTOOL-NOT-FORCED-01` yields two findings with the
   same code at two paths (both are real faults of the one mutant).
5. The Oracle's header policy compares only the headers present in
   the observation (allowlisted by the adapters); a header the
   adapters never persist cannot be judged — by construction the
   allowlist covers every header the goldens assert.
