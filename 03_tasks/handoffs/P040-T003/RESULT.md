# P040-T003 — RESULT.md

- **TASK_ID:** P040-T003
- **STATUS:** PASS
- **BASE_COMMIT:** 80fac7a
- **RESULT_COMMIT:** 0f90fe9 (work commit on main; contains 100% of the T003 work. Handoff paperwork — this file, SHA256SUMS, diff.patch, changed_files.txt — plus the PROGRESS.md T003 line were committed in a second commit on main; see `git log --oneline -3`. RESULT.md cannot contain the hash of the commit that contains it, so RESULT_COMMIT is defined as the work commit.)
- **DATE (UTC):** 2026-12-04 ~07:31–07:40 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (40 in work commit 0f90fe9; see changed_files.txt)

- `04_source/src/core/types.ts` — canonical contract types: intent, capability profile (frozen per adapter × mode), JSON Schema §6.4 subset, response classes (§6.5), request assertions, wire observation, finding, report/v1, golden file
- `04_source/src/core/fixture-schema.ts` — `ContractFixture` (plan §4.2 + ADR-003 extensions), hand-written dependency-free validator (11 rules incl. capability-profile enforcement, §6.4 keyword subset, verdict/capability agreement), golden validator, fixture loader
- `04_source/src/core/fixture-validation.test.ts` — `npm run test:fixtures` suite (25 tests)
- `04_source/src/index.ts` — re-exports canonical types from `core/types.ts` instead of duplicating them (no behaviour change)
- `04_source/package.json` — added `"test:fixtures": "vitest run src/core/fixture-validation.test.ts"`
- `00_control/DECISIONS.md` — new ADR log: ADR-001 (litellm json_schema CONDITIONAL), ADR-002 (no anthropic-beta on native in 4.0.114), ADR-003 (schema extensions), D4–D8
- `05_tests/fixtures/clean/` — exactly 30 fixture JSONs (10 per adapter) + `PROVENANCE.md` (per-fixture source, oracle, response fixture, expected verdict)
- `05_tests/golden/` — `openai-node.json`, `vercel-ai-anthropic.json`, `litellm-zai.json` (expected wire request per fixture + 6 synthetic responses each)
- `PROGRESS.md` — T003 line marked done (second commit)

## COMMANDS

See `03_tasks/handoffs/P040-T003/commands.txt` (acceptance run) and
`stdout.log` / `stderr.log`. Final logged run (2026-12-04 ~07:35 GMT):
`npm run test:fixtures`, `npm run typecheck`, `npm run build` (all from `04_source/`).

## EXIT_CODES

| Command | Exit |
|---|---|
| `git log --oneline -1` (base check: 80fac7a) | 0 |
| `npm run test:fixtures` | 0 — 25/25 vitest tests; 30/30 fixtures validated |
| `npm run typecheck` | 0 |
| `npm run build` | 0 |

## TEST_COUNTS

- Fixture schema validation: **30/30** — every clean fixture validates against the frozen schema + capability profile.
- Per-adapter split: **10/10/10** (openai-node / vercel-ai-anthropic / litellm-zai).
- Per-adapter mode split: 7 json_schema / 2 json_object / 1 json_tool each.
- Per-adapter response classes: STRUCTURED_TEXT x4, TOOL_ARGUMENTS x1, JSON_OBJECT_TEXT x2, REFUSAL x1, INCOMPLETE x1, PROVIDER_ERROR/EXPLICIT_UNSUPPORTED x1.
- Capability distribution: openai-node NATIVE 9 + EMULATED_TOOL 1; vercel-ai-anthropic NATIVE 7 + EMULATED_TOOL 1 + NOT_APPLICABLE 2; litellm-zai CONDITIONAL 7 + NATIVE 2 + EMULATED_TOOL 1.
- Golden cross-checks: 3/3 golden files validate; contract ids == fixture ids per adapter; all 30 syntheticResponseIds resolve; null contracts exactly match the 2 NOT_APPLICABLE fixtures.
- Validator unit tests: 14 mutation cases (all rejected as expected) + 1 control acceptance + golden negative case, all inside the 25-test suite.
- No other test suites exist yet in this project (adapters/oracle land in T004–T008); `npm test` runs this same suite.

## FIXTURE INVENTORY (30)

- openai-node (gpt-4o-mini): OPENAI-JSONSCHEMA-BASIC-01, OPENAI-JSONSCHEMA-NESTED-01, OPENAI-JSONSCHEMA-STRICT-FALSE-01, OPENAI-MODE-SWITCH-01, OPENAI-RESPONSE-STRUCTURED-TEXT-01, OPENAI-RESPONSE-TOOL-ARGS-01, OPENAI-RESPONSE-JSON-OBJECT-01, OPENAI-BOUNDARY-REFUSAL-01, OPENAI-BOUNDARY-INCOMPLETE-01, OPENAI-BOUNDARY-PROVIDER-ERROR-01 (HTTP 500).
- vercel-ai-anthropic (claude-sonnet-4-5-20250929): ANTHROPIC-JSONSCHEMA-BASIC-01, ANTHROPIC-JSONSCHEMA-NESTED-01, ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01, ANTHROPIC-MODE-SWITCH-01 (NOT_APPLICABLE), ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01, ANTHROPIC-JSONTOOL-HEADER-NEG-01 (book §7.2 example id, verbatim), ANTHROPIC-RESPONSE-JSON-OBJECT-01 (NOT_APPLICABLE), ANTHROPIC-BOUNDARY-REFUSAL-01, ANTHROPIC-BOUNDARY-INCOMPLETE-01, ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01 (HTTP 429).
- litellm-zai (zai/glm-5.3): LITELLM-ZAI-JSONSCHEMA-BASIC-01, LITELLM-ZAI-JSONSCHEMA-NESTED-01, LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01, LITELLM-ZAI-MODE-SWITCH-01, LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01, LITELLM-ZAI-RESPONSE-TOOL-ARGS-01, LITELLM-ZAI-RESPONSE-JSON-OBJECT-01, LITELLM-ZAI-BOUNDARY-REFUSAL-01, LITELLM-ZAI-BOUNDARY-INCOMPLETE-01, LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01 (HTTP 400).

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/types.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/fixture-schema.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/fixture-validation.test.ts`
- `/home/hatch/workspace/projects/P040-providercontract/05_tests/fixtures/clean/` (30 JSONs + PROVENANCE.md)
- `/home/hatch/workspace/projects/P040-providercontract/05_tests/golden/` (3 files)
- `/home/hatch/workspace/projects/P040-providercontract/00_control/DECISIONS.md`
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T003/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md`

## SHA256

- `04_source/src/core/types.ts`: see `03_tasks/handoffs/P040-T003/SHA256SUMS`
- `04_source/src/core/fixture-schema.ts`: see SHA256SUMS
- `04_source/src/core/fixture-validation.test.ts`: see SHA256SUMS
- `05_tests/golden/openai-node.json`: see SHA256SUMS
- `05_tests/golden/vercel-ai-anthropic.json`: see SHA256SUMS
- `05_tests/golden/litellm-zai.json`: see SHA256SUMS
- Full per-file hashes (40 files): `03_tasks/handoffs/P040-T003/SHA256SUMS`
- `03_tasks/handoffs/P040-T003/diff.patch` SHA-256: `e2765a3add0965d8dec1b4ec565e99ec4de06bf889a51f731934c345498e844c`

## KNOWN_LIMITATIONS

1. **Two oracle questions were resolved by ADR, not by running an adapter** (there is no Oracle yet; T008 builds it): litellm `json_schema` is CONDITIONAL with three listed resolutions (ADR-001) and the Anthropic native path asserts `anthropic-beta` absent per the S0 observation (ADR-002). T006/T008 must confirm or revise via ADR; the fixtures do not guess.
2. **`strict:true` for `vercel-ai-anthropic` is not asserted** (decisions.md D5): the pinned native format carries no strict wire field. The strict slot uses `strict:false`; whether `strict:true` is silently dropped is a T005 determination.
3. **Golden `tools` / `tool_choice` wire shapes are predictions** (D6): written per the public provider API shape and flagged for T004–T006 to verify against the pinned SDKs; a mismatch is corrected via ADR.
4. **Golden `max_tokens: 64000` for Vercel is the pinned SDK default observed in S0**; T005 re-verifies it.
5. **Pre-existing S0 evidence modifications were left uncommitted** (decisions.md D9): `07_evidence/s0/*` was already modified when T003 started (a `verify:s0` re-run). They are not T003 work and are not in commit 0f90fe9.
6. **No adapter, oracle, CLI, or UI exists yet** — T003 freezes types + fixtures only. Fixture PASS here means schema/capability validation, not a wire verdict; wire verdicts start in T004–T008.
7. **One test expectation was corrected during this task, not a fixture** (D7): STRUCTURED_TEXT per adapter is x4 (request-mapping fixtures reuse that synthetic response), not x2 as first written.

## NEXT_TASK_READY

**Yes — T004 (OpenAI JavaScript Adapter) is unblocked, and T005/T006 can proceed in their own sessions.** Inputs ready: frozen canonical types, 30 validated fixtures, 3 golden files with expected wire requests + synthetic responses, ADRs for the two disputed oracles. Notes for T004–T006: send exactly the synthetic prompt `"Answer with JSON."` for fixture runs (D10); verify the golden `tools`/`tool_choice` shapes against the pinned SDKs and correct via ADR if they differ (D6); T006 must record which ADR-001 resolution litellm 1.112.1 produces for `json_schema`; T005 must determine the `strict:true` behaviour for the Anthropic adapter (D5).
