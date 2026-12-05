# P040-T004 — RESULT.md

- **TASK_ID:** P040-T004
- **STATUS:** PASS
- **BASE_COMMIT:** 55f196c
- **RESULT_COMMIT:** 7a48eae (work commit on main; contains 100% of the T004 work. Handoff paperwork — this file, SHA256SUMS, diff.patch, changed_files.txt — plus the PROGRESS.md T004 line were committed in a second commit on main; see `git log --oneline -3`. RESULT.md cannot contain the hash of the commit that contains it, so RESULT_COMMIT is defined as the work commit.)
- **DATE (UTC):** 2026-12-04 ~07:37–07:45 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (11 in work commit 7a48eae; see changed_files.txt)

- `04_source/src/adapters/openai/openai-adapter.ts` — `runOpenAIAdapter()` + `createOpenAIAdapterRunner()` (plan §4.1). Real `openai` 7.69.0 public call path only: `chat.completions.create()` with public `baseURL` + public injected `fetch` against the loopback Mock Provider. Fake key only, loopback only, `maxRetries: 0` (public client option) so one fixture run is exactly one wire request. Success → `normalizedResult` (content / refusal / finishReason / toolCalls); SDK `APIError` → `normalizedError { category: "PROVIDER_ERROR", code, messageClass }`, not thrown.
- `04_source/src/adapters/openai/openai-adapter.test.ts` — `npm run test:adapter:openai` (13 tests). Each of the 10 fixtures runs through the real SDK with its own golden synthetic response served by the mock, then is judged three ways: fixture `requestAssertions` vs. the captured wire request, full captured body deep-compared to the frozen golden contract (method / path / allowlisted headers included), SDK-parsed result vs. expected response class. Writes `07_evidence/t004/openai-adapter-captures.json`.
- `04_source/src/adapters/openai/README.md` — mapping table + oracle notes.
- `04_source/src/mock-provider/mock-provider.ts` — additive optional `respond` selector so the mock can serve one synthetic response per fixture; default behaviour unchanged (S0 default path intact).
- `04_source/package.json` — added `"test:adapter:openai": "vitest run src/adapters/openai/openai-adapter.test.ts"`.
- `00_control/DECISIONS.md` — new ADR-004 (NESTED oracle name correction) + D9 (fixed synthetic `json_tool` description).
- `05_tests/fixtures/clean/openai-jsonschema-nested-01.json` — ADR-004: `$.response_format.json_schema.name` assertion `"answer"` → `"contact_summary"` (1 value).
- `05_tests/golden/openai-node.json` — ADR-004: NESTED contract body `response_format.json_schema.name` `"answer"` → `"contact_summary"` (1 value).
- `05_tests/fixtures/clean/PROVENANCE.md` — one ADR-004 correction note appended to Notes.
- `07_evidence/t004/openai-adapter-captures.json` — per-fixture wire observations (deterministic, no timestamps, no credential headers).
- `07_evidence/t004/T004_REPORT.md` — evidence report (verdicts, verified wire facts, commands).

## COMMANDS

See `03_tasks/handoffs/P040-T004/commands.txt` (acceptance run) and `stdout.log` / `stderr.log`. Final logged run (2026-12-04 ~07:44 GMT), all from `04_source/`: `npm run test:adapter:openai`, `npm run test:fixtures`, `npm run typecheck`, `npm run build`.

## EXIT_CODES

| Command | Exit |
|---|---|
| `git log --oneline -1` (base check: 55f196c) | 0 |
| `npm run test:adapter:openai` | 0 — 13/13 vitest tests; 10/10 fixture verdicts PASS |
| `npm run test:fixtures` | 0 — 25/25 vitest tests; 30/30 fixtures validated |
| `npm run typecheck` | 0 |
| `npm run build` | 0 |
| `npm test` (full suite) | 0 — 76/76 (4 files; src + compiled `dist/` copies both run — pre-existing quirk, `dist/` is gitignored) |
| `npm run verify:s0` (mock regression check) | 0 — S0 PASS 3/3, 0 external requests |

## TEST_COUNTS

- Fixture verdicts: **10/10 PASS** (0 EXPECTED_UNSUPPORTED, 0 CONTRACT_VIOLATION, 0 other).
- Adapter suite: **13/13** (10 fixture verdicts + runner identity + fixture/golden coverage + verdict roll-up).
- Fixture validation regression: **25/25** (30/30 fixtures still validate after ADR-004).
- Full suite: **76/76**.
- Per-fixture wire requests: exactly **1** per run (11 requests total incl. the identity/coverage tests' zero; mock request count asserted per run).
- External requests: **0** (loopback only; mock listens on 127.0.0.1 only; no credential header stored anywhere in observations or evidence).

## PER-FIXTURE VERDICTS (openai-node, gpt-4o-mini)

| Fixture | Mode | Response class | Verdict |
|---|---|---|---|
| OPENAI-JSONSCHEMA-BASIC-01 | json_schema | STRUCTURED_TEXT | PASS |
| OPENAI-JSONSCHEMA-NESTED-01 | json_schema | STRUCTURED_TEXT | PASS |
| OPENAI-JSONSCHEMA-STRICT-FALSE-01 | json_schema | STRUCTURED_TEXT | PASS |
| OPENAI-MODE-SWITCH-01 | json_object | JSON_OBJECT_TEXT | PASS |
| OPENAI-RESPONSE-STRUCTURED-TEXT-01 | json_schema | STRUCTURED_TEXT | PASS |
| OPENAI-RESPONSE-TOOL-ARGS-01 | json_tool | TOOL_ARGUMENTS | PASS |
| OPENAI-RESPONSE-JSON-OBJECT-01 | json_object | JSON_OBJECT_TEXT | PASS |
| OPENAI-BOUNDARY-REFUSAL-01 | json_schema | REFUSAL | PASS |
| OPENAI-BOUNDARY-INCOMPLETE-01 | json_schema | INCOMPLETE | PASS |
| OPENAI-BOUNDARY-PROVIDER-ERROR-01 | json_schema | PROVIDER_ERROR | PASS |

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/adapters/openai/openai-adapter.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/adapters/openai/openai-adapter.test.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/adapters/openai/README.md`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t004/openai-adapter-captures.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t004/T004_REPORT.md`
- `/home/hatch/workspace/projects/P040-providercontract/00_control/DECISIONS.md` (ADR-004, D9)
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T004/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md`

## SHA256

- `04_source/src/adapters/openai/openai-adapter.ts`: see `03_tasks/handoffs/P040-T004/SHA256SUMS`
- `04_source/src/adapters/openai/openai-adapter.test.ts`: see SHA256SUMS
- `04_source/src/adapters/openai/README.md`: see SHA256SUMS
- `04_source/src/mock-provider/mock-provider.ts`: see SHA256SUMS
- `05_tests/golden/openai-node.json`: `a44979f200c04dbd1ca6423f7c6cb613182856cffa832bfed05709e0927aeeec` (post-ADR-004; pre-change `d6be2282980ca8bc23327471ff3f76efdfec8df8e45dd01736d5477ff5c55634`)
- `05_tests/fixtures/clean/openai-jsonschema-nested-01.json`: `a1d35babbf5cd910fa136945ca24390bb353ec8c5465932c0cc0f429a0f3a812` (post-ADR-004; pre-change `1c4400955b09285dc94871d60fd2870a207902455169ae6a0bc2730f1a81dbb1`)
- Full per-file hashes (11 files): `03_tasks/handoffs/P040-T004/SHA256SUMS`
- `03_tasks/handoffs/P040-T004/diff.patch` SHA-256: `7c963530db75969b1af603792230d80c5769c6009c9c0819ddd884c838bea103`

## KNOWN_LIMITATIONS

1. **ADR-004 oracle correction (not a silent edit):** the frozen NESTED oracle said `name: "answer"` while its intent declares `schemaName: "contact_summary"` (copied from BASIC-01). Two values corrected via ADR with pre-change hashes recorded; the adapter sends `intent.schemaName` verbatim. The fixture validator does not cross-check name vs. schemaName — that gap is noted in ADR-004 for T008, not patched here.
2. **D6 verified, no correction needed:** the golden `tools` / `tool_choice` shape matches openai 7.69.0 exactly (full-body deep equality in the test — the SDK forwards `tools` verbatim).
3. **D9 fixed description:** the frozen intent carries no `description`, so `json_tool` uses the fixed synthetic description `"Return the answer as JSON."` predicted by the golden; the rule is stated in the adapter source.
4. **`AdapterRunner` is not in frozen `src/core/types.ts`** (T003 did not declare it): the interface is defined in `openai-adapter.ts` with exactly the plan §4.1 shape. T008/T009 may lift it into core via ADR if one shared definition is needed. `src/core/types.ts` was NOT modified.
5. **Test-local assertion evaluator:** the adapter test evaluates fixture `requestAssertions` with a small evaluator in the test file (only the kinds the openai-node fixtures use). The canonical oracle lands in T008 and replaces it; no oracle code was built in T004.
6. **`npm test` double-runs:** vitest picks up compiled tests under gitignored `dist/` as well as `src/` (76 = 2×38), a pre-existing quirk from T003's build output. The acceptance command targets the `src/` file explicitly and is unaffected.
7. **Mock `respond` option is additive only** — the S0 default path is unchanged (`npm run verify:s0` re-run: S0 PASS 3/3, 0 external). The regenerated S0 evidence files were restored to HEAD so the T004 diff stays scoped to T004 work.
8. **No EXPECTED_UNSUPPORTED cases:** openai 7.69.0 supports every path the 10 fixtures exercise through its public API. No SDK limitation was found to record.

## NEXT_TASK_READY

**Yes — T005 (Vercel AI Anthropic Adapter) is unblocked and can proceed in its own session.** Inputs ready: frozen types + fixtures, the T004 adapter as a pattern (real-SDK public path, loopback mock with per-fixture `respond`, three-way fixture judging, deterministic evidence capture), ADR-004/D9 as the oracle-correction precedent. Notes for T005: the `strict:true` question (D5) is theirs; the `AdapterRunner` interface lives in `openai-adapter.ts` until/unless core adopts it; the mock `respond` selector is available for per-fixture synthetic responses.
