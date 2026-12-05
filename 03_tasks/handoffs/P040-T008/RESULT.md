# P040-T008 — RESULT.md

- **TASK_ID:** P040-T008
- **STATUS:** PASS
- **BASE_COMMIT:** 6957f2d
- **RESULT_COMMIT:** 56926a8 (work commit on main; contains the 52 files
  in changed_files.txt. This file, SHA256SUMS, diff.patch and the
  PROGRESS.md T008 line were committed in a second commit on main; see
  `git log --oneline -3`. RESULT.md cannot contain the hash of the
  commit that contains it, so RESULT_COMMIT is defined as the work
  commit.)
- **DATE (UTC):** 2026-12-04 ~08:26–08:40 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (52 files in 56926a8; see changed_files.txt)

- `04_source/src/oracle/` (new, 8 files) — independent Oracle:
  `canonicalize.ts` (canonical JSON, path lookup, path diff),
  `finding-codes.ts` (finding-code catalogue + (path, kind, mode) →
  code table), `header-policy.ts` (lower-cased names, exact values,
  absent/unexpected enforcement, volatile headers default none),
  `shape-validator.ts` (§6.4-subset payload shape validation),
  `oracle.ts` (`judgeFixture`: assertions + golden body diff + header
  policy, promotions, `normalizeResponse(observation, { mode })`
  vs `expected.responseClass`, adapter-claim consistency, shape
  validation, CONDITIONAL resolution, fail-closed verdicts),
  `oracle-types.ts`, `index.ts`, `oracle.test.ts` (27 unit tests).
- `04_source/src/mutations/` (new, 4 files) — `mutation-schema.ts`
  (`provider-contract.mutation/v1` validator + loader),
  `mutation-runner.ts` (clean suite, mutation runner, canonical run
  hash), `mutation-runner.test.ts` (7 unit tests), `index.ts`.
- `05_tests/fixtures/mutations/` (new, 18 files) — the 18 known
  mutations (§6.6, 6 per adapter), generated deterministically from
  the frozen T004–T006 captures by
  `04_source/scripts/build-mutation-fixtures.mjs`; 17
  capture-transform + 1 synthetic (native-beta, ADR-011).
- `05_tests/contract/` (new, 3 files) — clean-suite, mutation and
  determinism contract tests.
- `04_source/scripts/` (new, 4 files) — `build-mutation-fixtures.mjs`
  (generator), `run-mutations.mjs` (`contract:mutations`),
  `verify-determinism.mjs` + `determinism-worker.mjs`
  (`verify:determinism`).
- `04_source/package.json` — added `test:oracle`,
  `contract:mutations`, `verify:determinism`.
- `00_control/DECISIONS.md` — new ADR-011 (native-beta mutation is
  version-dependent; synthetic basis with contract override) and
  ADR-012 (shape-validation scope, adapter-claim consistency). Purely
  additive; no prior ADR touched.
- `.gitignore` (new, project root) — covers the vitest cache that
  `test:oracle`'s `--root ..` run drops under the project root.
- `07_evidence/t008/` (new, 4 files) — `T008_REPORT.md`,
  `clean-suite-results.json`, `mutation-results.json`,
  `determinism-100-hashes.txt`.
- `03_tasks/handoffs/P040-T008/` scaffolding — TASK.md,
  BASE_COMMIT.txt, changed_files.txt, commands.txt, stdout.log,
  stderr.log, exit_codes.txt, decisions.md.

## COMMANDS

See `03_tasks/handoffs/P040-T008/commands.txt` (final acceptance
sweep) and `stdout.log` / `stderr.log`. All from `04_source/` unless
noted: `git log --oneline -1` (base check), `npm run typecheck`,
`npm run build`, `npm run test:oracle`,
`npm run contract:mutations`,
`npm run verify:determinism -- --runs 100`, `npm run test:fixtures`,
`npm run test:normalizer`, `npm run test:adapter:openai`,
`npm run test:adapter:vercel-anthropic`,
`npm run test:adapter:litellm`, `npm run verify:s0`, `npm test`.

## EXIT_CODES

| Command | Exit |
|---|---|
| `git log --oneline -1` (base check: 6957f2d) | 0 |
| `npm run typecheck` | 0 |
| `npm run build` | 0 |
| `npm run test:oracle` | 0 — 43/43 (34 unit + 9 contract) |
| `npm run contract:mutations` | 0 — 18/18 detected, clean FPR 0/30 |
| `npm run verify:determinism -- --runs 100` | 0 — 100/100 identical SHA-256 |
| `npm run test:fixtures` | 0 — 25/25 (30/30 fixtures valid) |
| `npm run test:normalizer` | 0 — 65/65 (regression) |
| `npm run test:adapter:openai` | 0 — 13/13 (regression) |
| `npm run test:adapter:vercel-anthropic` | 0 — 16/16 (regression) |
| `npm run test:adapter:litellm` | 0 — 16/16 (regression) |
| `npm run verify:s0` | 0 — S0 PASS 3/3, 0 external requests (regression) |
| `npm test` | 0 — 338/338, 16 files |

## TEST_COUNTS

- Acceptance: **18/18 mutations detected** (each with its expected
  finding code, verdict CONTRACT_VIOLATION); **clean FPR 0/30**
  (28 PASS + 2 NOT_APPLICABLE); **determinism 100/100 identical
  SHA-256** (`cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b`,
  process-level, 100 fresh `node` workers; in-process 100/100 in the
  contract test).
- `test:oracle`: **43/43** — oracle unit 27, mutation-runner unit 7,
  contract 9 (clean suite 5, mutations 3, determinism 1).
- Full `npm test`: **338/338**, 16 files.
- CONDITIONAL resolutions observed (litellm-zai + json_schema): 6 ×
  NATIVE_PASSTHROUGH, 1 × EXPLICIT_UNSUPPORTED (the 400 boundary
  fixture); silent drop is never a resolution.
- The 7 vercel-ai-anthropic `strict:true` fixtures PASS with no strict
  wire field required (ADR-007).

## MUTATION TABLE (all DETECTED)

| Mutation | Expected code | Found |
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

No finding-code mismatches. Every mutant yields exactly one finding,
except ANTHROPIC-JSONTOOL-NOT-FORCED-01 (the same code at two paths:
`$.tool_choice.type` changed, `$.tool_choice.disable_parallel_tool_use`
missing — two fields of the one forced form).

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t008/T008_REPORT.md`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t008/mutation-results.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t008/clean-suite-results.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t008/determinism-100-hashes.txt`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/oracle/`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/mutations/`
- `/home/hatch/workspace/projects/P040-providercontract/05_tests/fixtures/mutations/`
- `/home/hatch/workspace/projects/P040-providercontract/05_tests/contract/`
- `/home/hatch/workspace/projects/P040-providercontract/00_control/DECISIONS.md` (ADR-011, ADR-012)
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T008/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md`

## SHA256

- `04_source/src/oracle/oracle.ts`: `ca1c7daacd95a44aefc88b3b99d54ad3710d3ddd11b58ca7fd382e5b0adf881a`
- `04_source/src/oracle/canonicalize.ts`: `3c6a49cd1d93e91f41eba4656240b9efd9113b2752828f855dd048e21eff7638`
- `04_source/src/oracle/finding-codes.ts`: `52bc7e3c61331d8fd375caf14ba5aa277a2afd9834d4cbd72bde00cb1205c9a3`
- `04_source/src/oracle/header-policy.ts`: `2fa5cf1b211fa2122db080d593fe2af4fd6c161889375443c17499818669d02e`
- `04_source/src/oracle/shape-validator.ts`: `3e8ce184553dd2601d1b68964c41707068f5c4b4dde03546888748794020925a`
- `04_source/src/oracle/oracle.test.ts`: `a5a46b47a9a02966372ca45db94daefea703976a39cd8b166a0726f03f3b67f0`
- `04_source/src/mutations/mutation-runner.ts`: `b1415a4079611aaf0d9f75e6be9a503cb891436060c96fc79fe326e7b02417d1`
- `04_source/src/mutations/mutation-schema.ts`: `fa458214bdc8dc866ede4b96cd4780512b0eb758810f43af2d3b433943cce51b`
- `04_source/src/mutations/mutation-runner.test.ts`: `7bb997023a23e3aa83f925c26b7c0197491215374d27821ad04bd02880c7e077`
- `04_source/package.json`: `11da020dc3b202fb1a2359ed8be177322ebb07d85362822e5c21edf27c8188df`
- `00_control/DECISIONS.md`: `a599a99fb411c88a44553e4cc2751e695189284d7e55553cefab7478da34b13a`
- `07_evidence/t008/T008_REPORT.md`: `15918a1dcc5e4c0004501c9bd34a59b086b12286b2dcae6175e6835ec685ff8c`
- `07_evidence/t008/mutation-results.json`: `cc4d2e58962482b47d009004237bfb6ba0f621cb28879f9669727d45e77ebaf2`
- `07_evidence/t008/clean-suite-results.json`: `0373fb4202ef54a9ad495ca9d826bd3939dc477049277e128b2888fd11a4b132`
- `07_evidence/t008/determinism-100-hashes.txt`: `897f3b017b33c683264ee2b84f59db7ae06bcabb8b7252db38f955ca74e17c20`
- Full per-file hashes (54 files): `03_tasks/handoffs/P040-T008/SHA256SUMS`
- `03_tasks/handoffs/P040-T008/diff.patch` SHA-256: `383e9c7e83708c06d2675f90e16a52832a9324eef156139674a4566790b816f7`

## KNOWN_LIMITATIONS

1. **ANTHROPIC-NATIVE-MISSING-BETA-01 is synthetic, not a
   capture-transform (ADR-011):** the pinned `@ai-sdk/anthropic`
   4.0.114 never sends `anthropic-beta` on the native path, so no
   real capture can exhibit the fault; the fixture carries a
   `contract_override` (frozen native contract + the beta header the
   book presumes) and a `pre_mutation_observation` that must PASS the
   override. It validates the detector's header-present logic, not a
   real regression of the pinned SDK version. The frozen golden is
   untouched. If a later SDK version sends the header natively,
   re-base as a capture-transform via ADR.
2. **The Oracle contract suite judges frozen T004–T006 captures, not
   live adapter runs.** Live adapter → Oracle end-to-end is T011's
   scope; the adapter suites (13/13, 16/16, 16/16) prove the captures
   come from real SDK runs.
3. **Text-payload shape validation does not report missing-required
   or additional properties** (ADR-012): the frozen NESTED fixtures'
   synthetic `{"answer":"yes"}` does not satisfy the nested schema,
   so those checks would false-positive on clean fixtures. Full shape
   checking applies to tool-call arguments only.
4. **ANTHROPIC-JSONTOOL-NOT-FORCED-01 yields two findings with the
   same code at two paths** (both are real faults of the one mutant).
5. **The header policy judges only headers the adapters persist**
   (allowlisted); a header the adapters never persist cannot be
   judged — by construction the allowlist covers every header the
   goldens assert.
6. **During this task, `npm run test:oracle` initially failed 2 unit
   tests** (my own test reused OpenAI assertions for a litellm
   fixture — a test bug, not an Oracle bug); fixed by giving the
   litellm test its own assertions, then 43/43. Also fixed an
   ancestor-suppression bug in the Oracle (MISSING descendant
   findings were kept) before the final sweep; the final sweep is the
   evidence of record.

## NEXT_TASK_READY

**Yes — T009 (CLI / JSON / Markdown / Compare) is unblocked and can
proceed in its own session.** Inputs ready: the Oracle API
(`judgeFixture` in `src/oracle/oracle.ts`, `runCleanSuite` /
`runMutations` / `canonicalRunHash` in
`src/mutations/mutation-runner.ts`), the 18 mutation fixtures, and the
three npm entry points (`test:oracle`, `contract:mutations`,
`verify:determinism`). Notes for T009: do not change Oracle comparison
semantics or adapter wire mappings; the CLI's `run` should reuse
`judgeFixture` + the frozen captures (live runs are T011's scope
until the CLI wires the adapters in); the determinism hash is over
the canonical verdict JSON — keep it stable.
