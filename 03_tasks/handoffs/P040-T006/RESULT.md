# P040-T006 — RESULT.md

- **TASK_ID:** P040-T006
- **STATUS:** PASS
- **BASE_COMMIT:** 1c3f270
- **RESULT_COMMIT:** b3b9501 (work commit on main; contains the 13 work files below plus the handoff scaffolding files written before the commit — TASK.md, BASE_COMMIT.txt, changed_files.txt, commands.txt, exit_codes.txt, stdout.log, stderr.log. This file, SHA256SUMS, diff.patch and decisions.md, plus the PROGRESS.md T006 line, were committed in a second commit on main; see `git log --oneline -3`. RESULT.md cannot contain the hash of the commit that contains it, so RESULT_COMMIT is defined as the work commit.)
- **DATE (UTC):** 2026-12-04 ~07:55–08:10 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (13 work files in b3b9501; see changed_files.txt)

- `04_source/adapters/litellm-python/runner.py` — full T006 runner (was a stub). Real `litellm.completion()` public API (pinned 1.112.1) via public `api_base` to the loopback Mock Provider; JSONL stdin/stdout protocol (plan §4.4): input one fixture + loopback endpoint + fake API key; output one observation line (or structured `HARNESS_ERROR` + non-zero exit). Mapping: `json_schema` → `response_format` verbatim (name from `intent.schemaName`); `json_object` → `response_format: {type: "json_object"}`; `json_tool` → one function tool + forced `tool_choice`, no `response_format`. `num_retries=0` (public parameter) so one run is exactly one wire request. Provider outcomes (incl. the HTTP 400) exit 0 with `normalized_error` set; harness failures (bad input, non-loopback endpoint, unreachable endpoint, transport failure) emit `HARNESS_ERROR` and exit non-zero. Two runner-level findings fixed in the runner: litellm prints a "Give Feedback / Get Help" banner to stdout when a call raises, so the call runs with the runner's own stdout redirected to a throwaway buffer (JSONL purity; touches no litellm code); litellm synthesises a fake `<Response [500]>` for transport failures, so a provider outcome is recognised only when the attached response's request URL starts with the loopback endpoint.
- `04_source/adapters/litellm-python/tests/test_runner.py` — Python tests (17 tests). Each of the 10 fixtures runs through the real SDK via `runner.py` against a loopback mock serving the fixture's own synthetic response, judged three ways (fixture assertions, full golden body, response class). Plus ADR-001 drop check, json_tool shape check, 4 harness-error tests (unreachable / non-loopback / invalid JSON / empty stdin), roll-up. Writes `07_evidence/t006/litellm-runner-captures.json`.
- `04_source/src/adapters/litellm/litellm-adapter.ts` — Node-side JSONL driver (`runLitellmAdapter()` + `createLitellmAdapterRunner()` + `runLitellmRunner()`, plan §4.1). Spawns the venv Python runner, feeds one input line, reads one output line. The wire capture comes from the caller-owned mock via a `getCapture` callback (the HTTP request is issued by the Python subprocess, so only the mock can observe it); the observation's method/path/headers/body/response come from that real capture, the normalised result/error from the runner's stdout. The driver never fabricates a request body, and cross-checks the runner's `response_status` against the mock's served status. Runner non-zero exit / malformed stdout → throw (harness failure, never swallowed).
- `04_source/src/adapters/litellm/litellm-adapter.test.ts` — `npm run test:adapter:litellm` (16 tests). Each of the 10 fixtures judged three ways (same shape as T004/T005); plus identity, ADR-001 drop check, strict:false check, unreachable-endpoint harness-error check, roll-up. Writes `07_evidence/t006/litellm-adapter-captures.json`.
- `04_source/src/adapters/litellm/README.md` — mapping table + determined answers + file guide.
- `04_source/package.json` — added `"test:adapter:litellm": "vitest run src/adapters/litellm/litellm-adapter.test.ts"`.
- `00_control/DECISIONS.md` — new ADR-008 (ADR-001 resolved: NATIVE_PASSTHROUGH) and ADR-009 (NESTED oracle name correction).
- `05_tests/fixtures/clean/litellm-zai-jsonschema-nested-01.json` — ADR-009: `$.response_format.json_schema.name` assertion `"answer"` → `"contact_summary"` (1 value).
- `05_tests/golden/litellm-zai.json` — ADR-009: NESTED contract body `response_format.json_schema.name` `"answer"` → `"contact_summary"` (1 value).
- `05_tests/fixtures/clean/PROVENANCE.md` — ADR-008/ADR-009 resolution notes appended.
- `07_evidence/t006/litellm-adapter-captures.json` — Node-side per-fixture wire observations (deterministic, no timestamps, no credential headers).
- `07_evidence/t006/litellm-runner-captures.json` — Python-side per-fixture wire observations (same).
- `07_evidence/t006/T006_REPORT.md` — evidence report (verdicts, ADR-001 determination, verified wire facts, commands).

## COMMANDS

See `03_tasks/handoffs/P040-T006/commands.txt` (acceptance + regression run) and `stdout.log` / `stderr.log`. Final logged run (2026-12-04 ~08:03–08:07 GMT), all from `04_source/`: `python3 -m pytest adapters/litellm-python/tests -q`, `npm run test:adapter:litellm`, `npm run test:fixtures`, `npm run typecheck`, `npm run build`, `npm run test:adapter:openai`, `npm run test:adapter:vercel-anthropic`, `npm run verify:s0`.

## EXIT_CODES

| Command | Exit |
|---|---|
| `git log --oneline -1` (base check: 1c3f270) | 0 |
| `python3 -m pytest adapters/litellm-python/tests -q` | 0 — 19 passed (17 runner + 2 S0) in 92.76s |
| `npm run test:adapter:litellm` | 0 — 16/16 vitest tests; 10/10 fixture verdicts PASS in 85.44s |
| `npm run test:fixtures` | 0 — 25/25 vitest tests; 30/30 fixtures validated after ADR-009 |
| `npm run typecheck` | 0 |
| `npm run build` | 0 |
| `npm run test:adapter:openai` | 0 — 13/13 (regression) |
| `npm run test:adapter:vercel-anthropic` | 0 — 16/16 (regression) |
| `npm run verify:s0` | 0 — S0 PASS 3/3, 0 external requests (regression) |

## TEST_COUNTS

- Fixture verdicts: **10/10 PASS** (0 EXPECTED_UNSUPPORTED verdicts — see note below, 0 CONTRACT_VIOLATION, 0 other). The boundary fixture's verdict is PASS *because* the SDK surfaced the pinned EXPLICIT_UNSUPPORTED resolution (HTTP 400 → `BadRequestError` → `normalizedError.category === "EXPLICIT_UNSUPPORTED"`); its `expectedVerdict` is PASS and its `responseClass` is EXPLICIT_UNSUPPORTED.
- Python suite: **19/19** (10 fixture verdicts + ADR-001 drop check + json_tool shape check + 4 harness-error tests + roll-up + 2 pre-existing S0 tests).
- Node adapter suite: **16/16** (10 fixture verdicts + runner identity + ADR-001 drop check + strict:false check + unreachable-endpoint harness-error check + verdict roll-up).
- Fixture validation regression: **25/25** (30/30 fixtures still validate after ADR-009).
- Full regression: openai 13/13, vercel-anthropic 16/16, S0 PASS 3/3.
- Per-fixture wire requests: exactly **1** per run (10 in each suite's fixture tests; the extra drop/strict/harness tests make 3 additional runs in each suite, all loopback, all asserted).
- External requests: **0** (loopback only; mock listens on 127.0.0.1 only; no credential header stored anywhere in observations or evidence — the fake key occurs 0 times in both captures files).

## PER-FIXTURE VERDICTS (litellm-zai, zai/glm-5.3 → wire model glm-5.3)

| Fixture | Mode | Response class | Verdict |
|---|---|---|---|
| LITELLM-ZAI-JSONSCHEMA-BASIC-01 | json_schema | STRUCTURED_TEXT | PASS |
| LITELLM-ZAI-JSONSCHEMA-NESTED-01 | json_schema | STRUCTURED_TEXT | PASS |
| LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01 | json_schema | STRUCTURED_TEXT | PASS |
| LITELLM-ZAI-MODE-SWITCH-01 | json_object | JSON_OBJECT_TEXT | PASS |
| LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01 | json_schema | STRUCTURED_TEXT | PASS |
| LITELLM-ZAI-RESPONSE-TOOL-ARGS-01 | json_tool | TOOL_ARGUMENTS | PASS |
| LITELLM-ZAI-RESPONSE-JSON-OBJECT-01 | json_object | JSON_OBJECT_TEXT | PASS |
| LITELLM-ZAI-BOUNDARY-REFUSAL-01 | json_schema | REFUSAL | PASS |
| LITELLM-ZAI-BOUNDARY-INCOMPLETE-01 | json_schema | INCOMPLETE | PASS |
| LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01 | json_schema | EXPLICIT_UNSUPPORTED | PASS |

## DETERMINED ANSWERS (ADR-001 + carry-forward questions)

- **ADR-001 — `json_schema` resolution (ADR-008): NATIVE_PASSTHROUGH.** Pinned litellm 1.112.1 forwards `response_format: {type: "json_schema", json_schema: {name, strict, schema}}` verbatim for `zai/glm-5.3` — name, strict flag and schema body all intact, no tool fallback, no local rejection, no silent drop. Verified by loopback probe (basic / nested / strict:false) and by all 7 `json_schema` fixture runs (each exactly 1 `POST /chat/completions`, full body deep-equal to the golden contract). `strict:true` and `strict:false` both forward verbatim (unlike the Vercel adapter's D5 drop in ADR-007). Headers on every run: `content-type: application/json`, `accept: application/json`. A silent drop would fail the `$.response_format.type` assertion and the golden body comparison in both suites — it is a CONTRACT_VIOLATION, never a pass.
- **Boundary fixture — EXPLICIT_UNSUPPORTED via the provider error.** The mock returns HTTP 400 with `code: "unsupported_response_format"`; litellm raises `litellm.BadRequestError` (`ZaiException`, `status_code` 400); the runner normalises it to `normalizedError {category: "EXPLICIT_UNSUPPORTED", code: "400", messageClass: "BadRequestError"}` with `responseStatus: 400` and the full synthetic error envelope as `responseBody`. The request side is the normal `json_schema` request. This is the LiteLLM #37720 failure class, surfaced explicitly — not a silent drop.
- **ADR-009 — NESTED oracle name (same class as ADR-004).** The frozen oracle said `response_format.json_schema.name` `"answer"` while the intent declares `schemaName: "contact_summary"` (copied from BASIC-01). Probe shows litellm forwards the name verbatim, so the fixture assertion and golden contract body were corrected to `"contact_summary"` via ADR (pre-change hashes in DECISIONS.md / SHA256SUMS). All nine other litellm-zai fixtures declare `"answer"`.
- **D6 tools/tool_choice prediction: VERIFIED exact, no correction.** `tools: [{type: "function", function: {name: "answer", description: "Return the answer as JSON.", parameters: <intent schema>}}]`, `tool_choice: {type: "function", function: {name: "answer"}}`, no `response_format` on the json_tool path; the synthetic tool call parses back as `tool_calls: [{id: "call_synth_01", name: "answer", arguments: "{\"answer\":\"yes\"}"}]`, `finish_reason: "tool_calls"`.
- **Refusal / incomplete are normal completions for litellm** (unlike the Vercel adapter, which throws): refusal arrives as `content: null, refusal: "I can't help with that."`, `finish_reason: "stop"`; truncation as `finish_reason: "length"` with content `'{"answer":"ye'`. Both are recorded in `normalizedResult`; T007's normalizer unifies this later.

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/04_source/adapters/litellm-python/runner.py`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/adapters/litellm-python/tests/test_runner.py`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/adapters/litellm/litellm-adapter.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/adapters/litellm/litellm-adapter.test.ts`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/adapters/litellm/README.md`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t006/litellm-adapter-captures.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t006/litellm-runner-captures.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t006/T006_REPORT.md`
- `/home/hatch/workspace/projects/P040-providercontract/00_control/DECISIONS.md` (ADR-008, ADR-009)
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T006/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md`

## SHA256

- `04_source/adapters/litellm-python/runner.py`: `9a13ce976780f6887504d1f9e6b07ff413b7afe50c6c6ec1b6e9fe2e0e9888b4`
- `04_source/adapters/litellm-python/tests/test_runner.py`: `a6e40626af4dcff99f1853598467b6edbb6a6b8d2ffe476069be04b4962bfd3e`
- `04_source/src/adapters/litellm/litellm-adapter.ts`: `1f01dc13b2c69215640e2f3cd2bbc0c31d3c4483ff55a64f208cafe4df822c86`
- `04_source/src/adapters/litellm/litellm-adapter.test.ts`: `f41d6de1e252b1e7368f018bda339344ddc23274613fad3ad21bf2187fd6f9be`
- `04_source/src/adapters/litellm/README.md`: `c5f126231d6d77dab1c5e26ae0b296ba12cec4d8cc7d7e2839faf8a80a9c7f5d`
- `05_tests/golden/litellm-zai.json`: `e37077d5212599fb72945fb543dffa401c9e3e2a828f353ae4c19ca5caa3e467` (post-ADR-009; pre-change `e666fa31cd51f98c95c655046102690b1715e9c4596e1c81daa9709f7d4d2598`)
- `05_tests/fixtures/clean/litellm-zai-jsonschema-nested-01.json`: `dedbe32ce5f30084ca9ca80c78470dcc0f41a88fd770e0ad4606be8417400107` (post-ADR-009; pre-change `44cdb5173e7bcac433b4e42b72591eb5f42073f8b33e1bf466dcf439e7811e85`)
- Full per-file hashes (13 files): `03_tasks/handoffs/P040-T006/SHA256SUMS`
- `03_tasks/handoffs/P040-T006/diff.patch` SHA-256: `76b788f8f411ecd09bca86d193979914de11bc756c1ea7b8ad96b6543995c5b9`

## KNOWN_LIMITATIONS

1. **ADR-009 oracle correction (not a silent edit):** the frozen NESTED oracle said `name: "answer"` while its intent declares `schemaName: "contact_summary"` (copied from BASIC-01, same class as ADR-004). Two values corrected via ADR with pre-change hashes recorded; the runner sends `intent.schemaName` verbatim. The fixture validator does not cross-check name vs. schemaName — that gap is noted in ADR-009 for T008, not patched here.
2. **D6 verified, no correction needed:** the golden `tools` / `tool_choice` shape matches litellm 1.112.1 exactly (full-body deep equality in both suites — the SDK forwards `tools` verbatim).
3. **Node driver takes the mock capture from the caller:** the HTTP request is issued by the Python subprocess, so only the test-owned mock can observe it. The driver merges that real capture with the runner's stdout and never fabricates a request body; if the runner exits 0 with no capture, the driver throws. T008/T009 may lift the `AdapterRunner` shape if one shared definition is needed. `src/core/types.ts` was NOT modified.
4. **Test-local assertion evaluators:** both suites evaluate fixture `requestAssertions` with small evaluators in the test files (only the kinds the litellm-zai fixtures use). The canonical oracle lands in T008 and replaces them; no oracle code was built in T006.
5. **Refusal / incomplete classification is adapter-level:** litellm returns both as normal completions (refusal field / `finish_reason: "length"`), so the adapter records them in `normalizedResult`; T007's normalizer unifies the taxonomy.
6. **Runner stdout discipline is load-bearing:** litellm prints a banner to stdout on raised calls; the runner redirects its own stdout around the call. If a future litellm version prints to stdout on the *success* path, the driver's exactly-one-JSON-line check fails loudly (harness error), not silently.
7. **Provider-vs-harness discrimination relies on the attached response's request URL** (a real mock response was requested at the loopback endpoint; litellm's synthesised fake 500 was requested at `https://api.openai.com/v1`). If a future litellm version synthesises a response whose request URL mimics the endpoint, a dead endpoint could be misread as a provider outcome; the mock's own request count (asserted per run in both suites) is the backstop.
8. **Mock `respond` option unchanged** — the T004 per-fixture selector was reused as-is; the S0 default path is untouched (`npm run verify:s0` re-run: S0 PASS 3/3, 0 external). The regenerated S0 evidence files were restored to HEAD so the T006 diff stays scoped to T006 work.
9. **Suite runtime:** the two acceptance suites take ~95s (pytest, 12 runner spawns) + ~85s (Node, 13 runner spawns) because each fixture run imports litellm fresh (~6s). No parallelisation was attempted (VM memory is tight).
10. **No EXPECTED_UNSUPPORTED *verdicts*:** all 10 fixtures carry `expectedVerdict: PASS`; the EXPLICIT_UNSUPPORTED *resolution* is the boundary fixture's expected response class, reached through the provider's 400 error. No SDK limitation was found that requires an EXPECTED_UNSUPPORTED verdict.

## NEXT_TASK_READY

**Yes — T007 (Response Normalization / Error Classification) is unblocked and can proceed in its own session.** Inputs ready: frozen types + fixtures, all three adapters as patterns (real-SDK public paths, loopback mocks with per-fixture `respond`, three-way fixture judging, deterministic evidence capture), ADR-008/009 as the oracle-correction precedent. Notes for T007: litellm returns refusal/incomplete as normal completions (refusal field / `finish_reason: "length"`) while the Vercel adapter throws `NoObjectGeneratedError` for the same classes — the normalizer must unify these; the `EXPLICIT_UNSUPPORTED` category (400 + `unsupported_response_format`) is already produced by the litellm runner and the boundary fixture pins it; the `AdapterRunner` interface lives in the adapter files until/unless core adopts it.
