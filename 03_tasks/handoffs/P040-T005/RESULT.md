# P040-T005 — RESULT.md

- **TASK_ID:** P040-T005
- **STATUS:** PASS
- **BASE_COMMIT:** eacb129
- **RESULT_COMMIT:** ef29ee2 (work commit on main; contains the 11 work files below plus the handoff scaffolding files written before the commit — TASK.md, BASE_COMMIT.txt, changed_files.txt, commands.txt, exit_codes.txt, stdout.log, stderr.log. This file, SHA256SUMS, diff.patch and decisions.md, plus the PROGRESS.md T005 line, were committed in a second commit on main; see `git log --oneline -3`. RESULT.md cannot contain the hash of the commit that contains it, so RESULT_COMMIT is defined as the work commit.)
- **DATE (UTC):** 2026-12-04 ~07:43–07:54 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (11 work files in ef29ee2; see changed_files.txt)

- `04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.ts` — `runVercelAnthropicAdapter()` + `createVercelAnthropicAdapterRunner()` (plan §4.1). Real `ai` 7.1.0 + `@ai-sdk/anthropic` 4.0.114 public call path only: `generateText` + `Output.object` with public `baseURL` + public injected `fetch` against the loopback Mock Provider. Fake key only, loopback only, `maxRetries: 0` (public option) so one fixture run is exactly one wire request. Native `json_schema` → `output_config.format`; `json_tool` → same call + public provider option `structuredOutputMode: "jsonTool"` (SDK's own fixed `json` tool); `json_object` → explicit `NOT_APPLICABLE` throw, no wire request. Success → `normalizedResult` (output / text / finishReason / toolCalls); `APICallError` → `normalizedError { category: "PROVIDER_ERROR", code: statusCode, messageClass }`; `NoObjectGeneratedError` (refusal / truncated JSON) → `normalizedError` classified from the wire `stop_reason` (`REFUSAL` / `INCOMPLETE` / `ADAPTER_PARSE_ERROR`) with the SDK error name as `messageClass`. jsonTool `toolCalls` are read back from the captured wire response body (the SDK consumes the call into `output`); provenance stated in the source.
- `04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.test.ts` — `npm run test:adapter:vercel-anthropic` (16 tests). Each runnable fixture runs through the real SDK with its own golden synthetic response, judged three ways: fixture `requestAssertions` vs. the captured wire request (test-local evaluator incl. header kinds), full captured body deep-compared to the frozen golden contract (method / path / allowlisted headers incl. absent), SDK-parsed result vs. expected response class. Plus: explicit `json_object` refusal test, the `strict`-drop recursive scan (D5), the two-path beta Header policy test, and the verdict roll-up. Writes `07_evidence/t005/vercel-anthropic-adapter-captures.json`.
- `04_source/src/adapters/vercel-anthropic/README.md` — mapping table + verified wire facts + response-handling notes.
- `04_source/package.json` — added `"test:adapter:vercel-anthropic": "vitest run src/adapters/vercel-anthropic/vercel-anthropic-adapter.test.ts"`.
- `00_control/DECISIONS.md` — new ADR-005 (jsonTool wire shape), ADR-006 (nested schema sanitization), ADR-007 (D5 strict determination + ADR-002 beta-header refinement + max_tokens verification).
- `05_tests/fixtures/clean/anthropic-jsontool-header-neg-01.json` — ADR-005: `$.tools` deep-equals + `$.tool_choice` assertions to the SDK's fixed `json` tool shape.
- `05_tests/fixtures/clean/anthropic-jsonschema-nested-01.json` — ADR-006: `$.output_config.format.schema` deep-equals value to the sanitized wire schema.
- `05_tests/fixtures/clean/PROVENANCE.md` — D5 note marked resolved; ADR-005/006/007 resolution notes appended.
- `05_tests/golden/vercel-ai-anthropic.json` — ADR-005: jsonTool contract tools/tool_choice + synthetic response tool name `"answer"` → `"json"`; ADR-006: NESTED contract body to the sanitized schema.
- `07_evidence/t005/vercel-anthropic-adapter-captures.json` — per-fixture wire observations (deterministic, no timestamps, no credential headers).
- `07_evidence/t005/T005_REPORT.md` — evidence report (verdicts, determined answers, verified wire facts, commands).

## COMMANDS

See `03_tasks/handoffs/P040-T005/commands.txt` (acceptance run) and `stdout.log` / `stderr.log`. Final logged run (2026-12-04 ~07:52 GMT), all from `04_source/`: `npm run test:adapter:vercel-anthropic`, `npm run test:fixtures`, `npm run typecheck`, `npm run build`, `npm run test:adapter:openai`, `npm run verify:s0`, `npm test`.

## EXIT_CODES

| Command | Exit |
|---|---|
| `git log --oneline -1` (base check: eacb129) | 0 |
| `npm run test:adapter:vercel-anthropic` | 0 — 16/16 vitest tests; 8/10 fixture verdicts PASS + 2 NOT_APPLICABLE |
| `npm run test:fixtures` | 0 — 25/25 vitest tests; 30/30 fixtures validated after ADR-005/006 |
| `npm run typecheck` | 0 |
| `npm run build` | 0 |
| `npm run test:adapter:openai` | 0 — 13/13 (regression) |
| `npm run verify:s0` | 0 — S0 PASS 3/3, 0 external requests |
| `npm test` (full suite) | 0 — 108/108 (6 files; src + compiled `dist/` copies both run — pre-existing quirk, `dist/` is gitignored) |

## TEST_COUNTS

- Fixture verdicts: **8/10 PASS + 2/10 NOT_APPLICABLE** (0 EXPECTED_UNSUPPORTED, 0 CONTRACT_VIOLATION, 0 other).
- Adapter suite: **16/16** (10 fixture verdicts + runner identity + explicit json_object refusal + strict-drop scan + two-path beta Header policy + verdict roll-up).
- Fixture validation regression: **25/25** (30/30 fixtures still validate after ADR-005/006).
- Full suite: **108/108**.
- Per-fixture wire requests: exactly **1** per runnable run (8 requests in the fixture tests; the strict-drop and header-policy tests make 3 additional runs, all loopback, all asserted in the suite).
- External requests: **0** (loopback only; mock listens on 127.0.0.1 only; no credential header stored anywhere in observations or evidence — fake key occurs 0 times in the captures file).

## PER-FIXTURE VERDICTS (vercel-ai-anthropic, claude-sonnet-4-5-20250929)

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

## DETERMINED ANSWERS (carry-forward questions)

- **D5 — `strict:true` (ADR-007): SILENTLY DROPPED, no public entry point.** `grep -c strict` is 0 in both `ai` 7.1.0 and `@ai-sdk/anthropic` 4.0.114 public type declarations; `Output.object({ schema })` takes no strict parameter; the provider builds `output_config.format = { type: "json_schema", schema }` with no strict field; captured wire bodies for `strict:true` intents carry no `strict` key at any depth (recursive scan asserted in the suite). The SDK never rejects it and never folds it into the schema. The golden already asserts no strict wire field, so no oracle change; the intent's strictness is recorded as DROPPED, not satisfied. T008 must not require a strict wire field for this adapter.
- **ADR-002 — beta Header (ADR-007 refinement): ABSENT on both paths, conditions pinned.** The value `structured-outputs-2025-11-13` exists in the pinned SDK but is added ONLY when user-defined function tools are sent AND the model supports structured output + strict tools. The native `outputFormat` path sends no tools; the jsonTool path calls the tool preparer with `supportsStructuredOutput: false` for the internal `json` tool. Empirically 0/8 runnable fixture runs carried `anthropic-beta` on either path. Book §6.6 "native missing beta header" mutation stays N/A for 4.0.114. Header sample (both paths): `content-type: application/json`, `anthropic-version: 2023-06-01`, `accept: */*`, no `anthropic-beta`.
- **Golden `max_tokens: 64000`: VERIFIED, no correction.** Model capability table lists `claude-sonnet-4-5` `maxOutputTokens: 64e3`; every T005 wire body carries `max_tokens: 64000` on both paths.
- **ADR-005 — jsonTool wire shape (D6 falsified).** Pinned SDK's jsonTool is its own fixed tool named `"json"` (`"Respond with a JSON object."`), forced via `tool_choice { type: "any", disable_parallel_tool_use: true }`; the intent `schemaName` (`"answer"`) is NOT carried onto the wire on this path — only the schema body is. A synthetic response calling tool `"answer"` makes `generateText` throw `AI_NoOutputGeneratedError`. Golden + fixture assertions + synthetic response corrected via ADR.
- **ADR-006 — nested schema sanitization (D6 falsified).** `sanitizeJsonSchema` drops `minimum` / `maximum` / `minLength` / `maxLength` / `minItems` / `maxItems` from the native wire schema and folds them into synthetic `description` strings (e.g. `name` → `"min length: 1; max length: 80."`). Golden NESTED body + fixture deep-equals value corrected to the sanitized form; intent schema unchanged.

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.test.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/adapters/vercel-anthropic/README.md`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t005/vercel-anthropic-adapter-captures.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t005/T005_REPORT.md`
- `/home/hatch/workspace/projects/P040-providercontract/00_control/DECISIONS.md` (ADR-005, ADR-006, ADR-007)
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T005/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md`

## SHA256

- `04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.ts`: `845a2da079c716ecb256a001fb49cd8582ec2acc19c89deb6be80c571b441628`
- `04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.test.ts`: `59a36e71619f3f3a4f41a7d5707822492667eb39e7b36f3e1343d48500d796d7`
- `04_source/src/adapters/vercel-anthropic/README.md`: `2c8a782d7eea2d641579d6308a076a9718a599cb320ebbb92b6adbaaeabcb651`
- `05_tests/golden/vercel-ai-anthropic.json`: `76262dd9a019c50b14d4675625235ad7f67bd6dd67081689dad7afbad1a4513b` (post-ADR-005/006; pre-change `bdb880106888342edc77b33a54c6680604eb1a185d41d8dd2949c49241c7f37d`)
- `05_tests/fixtures/clean/anthropic-jsontool-header-neg-01.json`: `467dc05762d7dc21e2a30da31f0fd80def25240480db53b232abe972c8695351` (post-ADR-005; pre-change `9823cdcb337d0080e9073ece5ee314a5cc9aeeb2c0a06b3e60f972479e07c65d`)
- `05_tests/fixtures/clean/anthropic-jsonschema-nested-01.json`: `180cc211b7ecb36cf8b3ba71b5863dadc4e0e10b0c9dd07492166e50584c7af8` (post-ADR-006; pre-change `5e900de04407c683f296fd11069ea3685ce14bf553338e62ff97c0c936163da0`)
- Full per-file hashes (11 files): `03_tasks/handoffs/P040-T005/SHA256SUMS`
- `03_tasks/handoffs/P040-T005/diff.patch` SHA-256: `e04e6c8e67d4ef89c0f9f1c3f2aa883e5e4935b64ec0f20b99babf362dc9fe3f`

## KNOWN_LIMITATIONS

1. **ADR-005/006 oracle corrections (not silent edits):** two D6 predictions were falsified by the pinned SDK (jsonTool tool shape; nested schema sanitization) and corrected via ADR with pre-change hashes recorded. The adapter sends the intent schema verbatim; it does not hand-build a tool named `"answer"` to match the old prediction.
2. **D5 strict is dropped, not satisfied:** the seven `strict:true` intents PASS on the wire contract (golden asserts no strict field, which is what the wire shows), but the intent's strictness is unenforced by the pinned SDK. Recorded in ADR-007; T008 must not treat the absence of a strict wire field as a violation for this adapter — and must not claim strictness is enforced either.
3. **jsonTool `toolCalls` provenance:** the SDK consumes the `json` tool call into `output` and surfaces no tool call in the `generateText` result, so the adapter reads `toolCalls` back from the captured wire response body (the same envelope the SDK parsed). Stated in the adapter docstring and README; T007's normalizer may re-derive this from the SDK result instead.
4. **Refusal / incomplete classification is adapter-level:** under `Output.object` the SDK throws `AI_NoObjectGeneratedError` for both; the adapter discriminates via the wire response's `stop_reason`. The SDK error name is recorded as `messageClass`; T007 unifies the taxonomy.
5. **`AdapterRunner` is not in frozen `src/core/types.ts`** (T003 did not declare it): the interface is defined in `vercel-anthropic-adapter.ts` with exactly the plan §4.1 shape, same as T004's OpenAI adapter. T008/T009 may lift it into core via ADR if one shared definition is needed. `src/core/types.ts` was NOT modified.
6. **Test-local assertion evaluator:** the adapter test evaluates fixture `requestAssertions` with a small evaluator in the test file (the assertion kinds the vercel-ai-anthropic fixtures use, header kinds included). The canonical oracle lands in T008 and replaces it; no oracle code was built in T005.
7. **`npm test` double-runs:** vitest picks up compiled tests under gitignored `dist/` as well as `src/` (108 = 2×54), a pre-existing quirk from T003's build output. The acceptance command targets the `src/` file explicitly and is unaffected.
8. **Mock `respond` option unchanged** — the T004 per-fixture selector was reused as-is; the S0 default path is untouched (`npm run verify:s0` re-run: S0 PASS 3/3, 0 external). The regenerated S0 evidence files were restored to HEAD so the T005 diff stays scoped to T005 work.
9. **No EXPECTED_UNSUPPORTED cases:** the pinned SDK supports every runnable path the 10 fixtures exercise through its public API (the 2 `json_object` fixtures are declared NOT_APPLICABLE, not unsupported-at-runtime). No SDK limitation was found that requires an EXPECTED_UNSUPPORTED verdict.

## NEXT_TASK_READY

**Yes — T006 (LiteLLM Z.AI Adapter) is unblocked and can proceed in its own session.** Inputs ready: frozen types + fixtures, the T004/T005 adapters as patterns (real-SDK public path, loopback mock with per-fixture `respond`, three-way fixture judging, deterministic evidence capture), ADR-005/006/007 as the oracle-correction precedent (D6 predictions are verified against the pinned SDK and corrected via ADR, never silently). Notes for T006: ADR-001 still awaits its resolution (which of the three allowed `json_schema` outcomes pinned litellm 1.112.1 actually produces); the `AdapterRunner` interface lives in the adapter files until/unless core adopts it; the mock `respond` selector is available for per-fixture synthetic responses.
