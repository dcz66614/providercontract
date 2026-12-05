# P040-T007 — RESULT.md

- **TASK_ID:** P040-T007
- **STATUS:** PASS
- **BASE_COMMIT:** c94440f
- **RESULT_COMMIT:** 6924762 (work commit on main; contains the 8 work files below plus the handoff scaffolding files written before the commit — TASK.md, BASE_COMMIT.txt, changed_files.txt, commands.txt, exit_codes.txt, stdout.log, stderr.log. This file, SHA256SUMS, diff.patch and decisions.md, plus the PROGRESS.md T007 line, were committed in a second commit on main; see `git log --oneline -3`. RESULT.md cannot contain the hash of the commit that contains it, so RESULT_COMMIT is defined as the work commit.)
- **DATE (UTC):** 2026-12-04 ~08:11–08:25 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (8 work files in 6924762; see changed_files.txt)

- `04_source/src/core/error-taxonomy.ts` — pure HTTP-error → §6.5 mapping. `classifyHttpError(status, body, hints)`: HTTP 400 + unsupported signal (`unsupported_*` code or "not supported"/"unsupported" message) → EXPLICIT_UNSUPPORTED; 429 rate limit, 500/502/503, any other error → PROVIDER_ERROR; unrecognised envelope → HARNESS_ERROR (never success). `retryable` is always `false` by construction (type-level): the 429 mapping is mapping only, never retried — no real service exists (book §6.5). No adapter imports, no I/O.
- `04_source/src/core/response-normalizer.ts` — `normalizeResponse(observation, { mode })`, reading only the frozen `WireObservation`. Precedence (ADR-010, deterministic, fail-closed): present `normalizedError` is never success (REFUSAL/INCOMPLETE follow the wire terminal signal when present; ADAPTER_PARSE_ERROR is never overridden by wire text that JSON-parses; PROVIDER_ERROR/EXPLICIT_UNSUPPORTED are re-derived from the wire envelope when known; unrecognised adapter category → HARNESS_ERROR); then HTTP ≥ 400 or an error envelope at any status → taxonomy; then success order refusal → incomplete → tool calls (arguments must JSON-parse) → text (must JSON-parse; text on `json_tool` with no tool call → ADAPTER_PARSE_ERROR); unknown/empty/malformed → HARNESS_ERROR (inconclusive). STRUCTURED_TEXT vs JSON_OBJECT_TEXT is decided by mode only (explicit > inferred from the captured request body > default STRUCTURED_TEXT, source recorded). `adapterId` never influences classification (tested by swap). No adapter wire mapping changed.
- `04_source/src/core/error-taxonomy.test.ts` — 22 taxonomy unit tests (synthetic envelopes only).
- `04_source/src/core/response-normalizer.test.ts` — 43 normalizer tests: per-category cases, error-fallback set, fail-closed unknown envelopes, cross-adapter unification (adapter-id swap, same-500-envelope, 5-row semantic-equivalence matrix), and the frozen-capture check (28/28 real T004/T005/T006 observations → frozen `expected.responseClass`). Writes `07_evidence/t007/normalizer-classification-log.json`.
- `04_source/package.json` — added `"test:normalizer": "vitest run src/core/error-taxonomy.test.ts src/core/response-normalizer.test.ts"`.
- `00_control/DECISIONS.md` — new ADR-010 (precedence rules, frozen for T008). Purely additive; no prior ADR touched.
- `07_evidence/t007/normalizer-classification-log.json` — deterministic per-case input/output/classification log, 87 cases.
- `07_evidence/t007/T007_REPORT.md` — evidence report (verdicts, per-category coverage, unification evidence, verified wire facts, commands).

## COMMANDS

See `03_tasks/handoffs/P040-T007/commands.txt` (acceptance + regression run) and `stdout.log` / `stderr.log`. Final logged run (2026-12-04 ~08:20 GMT), all from `04_source/`: `npm run test:normalizer`, `npm run typecheck`, `npm run build`, `npm run test:fixtures`, `npm run test:adapter:openai`, `npm run test:adapter:vercel-anthropic`, `npm run test:adapter:litellm`, `npm run verify:s0`.

## EXIT_CODES

| Command | Exit |
|---|---|
| `git log --oneline -1` (base check: c94440f) | 0 |
| `npm run test:normalizer` | 0 — 65/65 vitest tests (22 taxonomy + 43 normalizer) |
| `npm run typecheck` | 0 |
| `npm run build` | 0 |
| `npm run test:fixtures` | 0 — 25/25 vitest tests; 30/30 fixtures validated |
| `npm run test:adapter:openai` | 0 — 13/13 (regression) |
| `npm run test:adapter:vercel-anthropic` | 0 — 16/16 (regression) |
| `npm run test:adapter:litellm` | 0 — 16/16 (regression) |
| `npm run verify:s0` | 0 — S0 PASS 3/3, 0 external requests |

## TEST_COUNTS

- Acceptance suite: **65/65** (22 error-taxonomy + 43 response-normalizer).
- Evidence-log cases: **87** (all nine §6.5 categories present).
- Frozen-capture check: **28/28** runnable fixtures normalize to their frozen `expected.responseClass` (2 vercel-ai-anthropic `json_object` fixtures are NOT_APPLICABLE per D4 and produce no observation).
- Regression: fixtures 25/25, openai 13/13, vercel-anthropic 16/16, litellm 16/16, S0 PASS 3/3.
- External requests: **0** (no SDK, no network, no mock server in this task — all inputs are synthetic JSON already on disk).

## PER-CATEGORY COVERAGE (evidence log, 87 cases)

| Category | Cases |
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

Error-fallback coverage: HTTP 400 unsupported (2 synthetic cases + 1 wire-over-adapter case), HTTP 429 rate-limit envelope (Anthropic + OpenAI shapes, `rateLimited: true`, `retryable: false`), HTTP 500 (OpenAI envelope + 503 + error envelope at HTTP 200), truncated/incomplete (4 cases, all three adapters), refusal (4 cases, all three adapters). Unknown envelopes: 7 HARNESS_ERROR cases, all inconclusive, none success.

## CROSS-ADAPTER UNIFICATION EVIDENCE

- **Adapter-id swap:** the same refusal observation with `adapterId` set to each of `openai-node`, `vercel-ai-anthropic`, `litellm-zai` → REFUSAL all three times.
- **Same error envelope:** the identical synthetic HTTP 500 OpenAI envelope presented as each adapter's observation → PROVIDER_ERROR on all three.
- **Semantic-equivalence matrix:** structured-text, json-object-text, tool-arguments, refusal, incomplete — one observation per adapter built from that adapter's frozen golden envelope with the adapter-shaped normalized result/error it really records (OpenAI/litellm: `refusal` field / `finish_reason: length`; Vercel: thrown `AI_NoObjectGeneratedError` + wire `stop_reason`) → one category per row, equal to the frozen expected class, on all three adapters.
- **Frozen captures:** 28/28 real T004/T005/T006 captured wire observations re-normalized to their frozen `expected.responseClass`.

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/error-taxonomy.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/response-normalizer.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/error-taxonomy.test.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/core/response-normalizer.test.ts`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t007/normalizer-classification-log.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t007/T007_REPORT.md`
- `/home/hatch/workspace/projects/P040-providercontract/00_control/DECISIONS.md` (ADR-010)
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T007/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md`

## SHA256

- `04_source/src/core/error-taxonomy.ts`: `6e7e5dd1da52a2d5ef95b808c9245daec3b36c9aae426aae9abc0e22e88e321a`
- `04_source/src/core/response-normalizer.ts`: `a5fb1ae3edacb7d3a25b95b0575df9fe207627acca8d771979e21e13d033d453`
- `04_source/src/core/error-taxonomy.test.ts`: `56f6d5f68841430d41e7b469fd69884bc2214accb094c89bc8b3a022c0375f43`
- `04_source/src/core/response-normalizer.test.ts`: `d5f58980cab4398c29c0d9ac1b761a0f62a6ee89555e1affb001039a1218b7ba`
- `07_evidence/t007/normalizer-classification-log.json`: `2e8659d04260b7d66c322768a96b980f0004ea18ebffde9cf5f719a2b0acc17d`
- `07_evidence/t007/T007_REPORT.md`: `fbef25e0e10036f70756edff36f1aab87d0cea657cfb8b40c4d928eed709cab3`
- `00_control/DECISIONS.md`: `3d8c9a3a9616212ed03c74b40af08e47bcb211e5ff49eb4b783893a65fd9840e`
- `04_source/package.json`: `0b85a021eef507cfa4938f4b7b617135075114c4da7ae8b213168f773b1ee0cb`
- Full per-file hashes (15 files): `03_tasks/handoffs/P040-T007/SHA256SUMS`
- `03_tasks/handoffs/P040-T007/diff.patch` SHA-256: `4df72e4d4bfa1c21df4f991c1c7617974b605b68db02fe73022ca6637d24d8e3`

## KNOWN_LIMITATIONS

1. **STRUCTURED_TEXT vs JSON_OBJECT_TEXT needs the mode:** the wire text is identical JSON in both cases; the split is decided by mode only (explicit > inferred from the captured request body > default STRUCTURED_TEXT, source recorded in `detail.modeSource`). T008 passes the fixture mode explicitly, so the frozen set is unaffected.
2. **No schema validation in the normalizer:** valid-JSON-but-wrong-shape text is only ADAPTER_PARSE_ERROR when the SDK actually threw (its `normalizedError` is present). Shape validation against the intent schema is the oracle's job (T008), not the normalizer's.
3. **Non-JSON body with no SDK error on record is HARNESS_ERROR, not ADAPTER_PARSE_ERROR:** with no SDK parse attempt on record the normalizer cannot tell a transport failure from a parse failure. In practice the adapters always record an error for such a body (step 1 applies first).
4. **Matrix json-object row uses the Vercel native text shape with the `json_object` mode label** (the pinned SDK exposes no `json_object` mode for Anthropic, D4); it proves the mode label, not the adapter, decides the split. The frozen-capture check covers the real Vercel behaviour (no `json_object` observation exists).
5. **`retryable: false` is a type-level fact**, not an observed runtime behaviour — there is no real service to retry against, so no retry path exists to test.
6. **ADR-010 was first inserted in the wrong place in DECISIONS.md** (it briefly displaced the ADR-009 heading during editing); repaired the same session with a scripted move — the final diff is purely additive (+51 lines, zero removed lines, verified with `git diff`).

## NEXT_TASK_READY

**Yes — T008 (Independent Oracle / 18 Mutations) is unblocked and can proceed in its own session.** Inputs ready: frozen types + fixtures + goldens, all three adapters, and now the unified normalizer + taxonomy. Notes for T008: call `normalizeResponse(observation, { mode: fixture.mode })` and compare `category` against `expected.responseClass`; precedence is frozen in ADR-010; the normalizer does not schema-validate payloads (that is the oracle's job); `retryable` is always false; the `test:normalizer` suite (65 tests) is the regression gate for any normalizer change.
