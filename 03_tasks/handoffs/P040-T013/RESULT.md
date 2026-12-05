# P040-T013 — Fix T012 findings + independent re-review — RESULT

- **TASK_ID:** P040-T013
- **STATUS:** DONE — all T012 findings closed (11 CLOSED, 0 LIMITATION; F-03
  stays with T014 by design)
- **BASE_COMMIT:** e01489f
- **RESULT_COMMIT (work):** 9c188f2 (21 files, +656/−61)
- **DATE (UTC):** 2026-12-04 ~10:58–11:25 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`
- **REVIEW INPUT:** T012 `06_reviews/independent-review/REVIEW_REPORT.md`
  (FINAL_VERDICT: PASS, 0 P0 / 0 P1, P2×4, P3×8) + open card
  `03_tasks/P040-T011-FIX-01.md` (now CLOSED).

## 1. Per-finding disposition (F-01–F-12 + FIX-01)

| Finding | Sev | Disposition | What changed |
|---|---:|---|---|
| F-01 `no-external-url` vacuous for TS/JS | P2 | **CLOSED** | `04_source/scripts/lint.mjs`: `stripTsComments` is now a string-aware scanner — comments blanked, string/template contents copied verbatim, `${...}` code scanned as code. A built-in self-test runs on every `npm run lint` (planted external URL in a string must trip the rule; comment URL + loopback must not). Rule set unchanged; the gate is strictly stronger. Evidence: `evidence/f01-planted-lint.log` (planted `https://api.openai.com/v1` → FAIL exit 1) + `evidence/f01-clean-lint.log` (PASS exit 0). ADR-020. |
| F-02 Oracle false-pass (success wire + adapter REFUSAL error → PASS) | P2 | **CLOSED** | `04_source/src/core/response-normalizer.ts`: in the REFUSAL/INCOMPLETE branch, when the wire carries no terminal signal AND is a clean success envelope (2xx, recognised OpenAI/Anthropic shape, text/tool-call content), the result is HARNESS_ERROR (inconclusive) instead of trusting the adapter. Fallback to the adapter category kept only when the wire is not a clean success envelope. Re-ran T012 `probe.mjs` against rebuilt `dist/`: Probe A is now `HARNESS_ERROR [RESPONSE_INCONCLUSIVE]`, not PASS; Probe B also non-PASS (`HARNESS_ERROR`); `deepEqual(undefined, null)` false. Evidence: `evidence/f02-probe.log`. Regression asserted in `response-normalizer.test.ts` + `oracle.test.ts` (folded into existing `it` blocks, §6). ADR-018. |
| F-03 release manifest / SHA256SUMS / SBOM absent | P2 | **NOT MINE — stays with T014** | No release artifacts created. `npm run verify:release` still exits 1 with exactly the same 3 failures and 8 passes (see §3). |
| F-04 Vercel `strict:true` dropped, invisible in reports | P2 | **CLOSED** | Additive `droppedIntentFields?: string[]` on run-report entries (`04_source/src/report/report.ts`, helper `droppedIntentFieldsForFixture`); populated by the live runner (`src/cli/live-runner.ts`) and the mutations CLI (`src/cli/cli.ts`) for `vercel-ai-anthropic` fixtures with intent `strict:true` (7 fixtures); rendered as a "Dropped intent fields" section in the Markdown export and as a note in UI `CellDetail.tsx` (+ `src/ui/types.ts`). `validateReport` validates the field when present. ADR-017 records the ADR-007 exception against book §3.3 explicitly and amends ADR-014 additively only (no field removed/renamed, old reports still validate, runHash unchanged). Live run shows 7 entries with `["strict"]` (§3). |
| F-05 / FIX-01 fake-key literal in T006 report prose | P3 | **CLOSED** | `07_evidence/t006/T006_REPORT.md:10`: literal replaced with `` `sk-fake-…` `` (sentence meaning kept). Card `03_tasks/P040-T011-FIX-01.md` marked CLOSED. Privacy scan re-run with the original T011 helper (`/tmp/t011-privacy-scan.mjs`): fake-key literal hits **0** (81 files scanned). Caveat: the same scan flags 2 bare prefix-name mentions (`sk-live` / `sk-proj-` with no key material) in T011's own report prose and its `diff.patch` — those files were written after T011's scan ran, so T011's 0 was measured before they existed; they are mentions of the prefix names, not credentials (see §5). No T011 evidence file was edited. |
| F-06 duplicate `TOOL_NOT_FORCED` codes | P3 | **CLOSED** | `04_source/src/mutations/mutation-runner.ts`: `foundCodes` is now a set (`[...new Set(...)]`). The Oracle verdict's findings are untouched (both paths stay as evidence of the one fault); only the reported code list is deduped. Regenerated `07_evidence/t008/mutation-results.json` now lists `["TOOL_NOT_FORCED"]` once for `ANTHROPIC-JSONTOOL-NOT-FORCED-01` (diff: 1 line removed). |
| F-07 substring loopback checks accept lookalike hosts | P3 | **CLOSED** | `04_source/adapters/litellm-python/runner.py` (`_is_loopback`) and `s0_runner.py` now parse the endpoint with `urllib.parse.urlparse` and compare `hostname` exactly against `{"127.0.0.1", "::1", "localhost"}`. Folded lookalike cases (`http://127.0.0.1.evil.com:8080`, `http://localhost.evil.com:8080`) into the existing `test_runner_refuses_non_loopback_endpoint_without_request` (pytest still 19/19). |
| F-08 stale `s0_runner.py` docstring ("still a stub") | P3 | **CLOSED** | One-line docstring fix: `runner.py` is "(complete since T006)". |
| F-09 `verify:offline` rewrites committed evidence every run | P3 | **CLOSED** | `04_source/scripts/verify-offline.mjs` now writes `verify-offline.{json,run.log,strace.log}` to git-ignored `04_source/artifacts/verify-offline/` (ADR-019). The committed files under `07_evidence/runtime_logs/` are frozen T011 snapshots. Re-run leaves `git status` clean (verified after the `verify:offline` PASS). |
| F-10 UI hardcodes "Adapters 3/3" / "Mutation catalogue 18/18" | P3 | **CLOSED** | `04_source/src/ui/App.tsx`: adapter count derived from the loaded report (`new Set(results.map(r => r.adapter.id)).size`, over the fixed /3 project total); mutation catalogue shows `detected/total` from the loaded report's `mutationSummary` on a mutations suite, else the bundled catalogue size (`18 entries`). Default bundled view still reads 3/3 and 18 entries. E2E 12/12 still passes. |
| F-11 `canonicalize` maps `undefined` to `"null"` | P3 | **CLOSED** | `04_source/src/oracle/canonicalize.ts`: `deepEqual` now returns `a === b` when either side is `undefined`, so `deepEqual(undefined, null)` is false. `canonicalize()` output is unchanged (the `"null"` rendering is deliberate JSON fingerprint semantics, now documented) — no fingerprint or determinism hash moves. Folded asserts into the existing canonicalize `it` block. |
| F-12 LiteLLM runner hardcodes `response_status: 200` | P3 | **CLOSED** | Probed first (`evidence/f12-litellm-status-probe.py` + `f12-probe-output.log`): pinned litellm 1.112.1's success `ModelResponse` exposes **no** HTTP status anywhere — no `status_code`, no `response` attribute, `model_dump()` and `_hidden_params` carry none (mock served HTTP 201 in the probe; the SDK object was blind to it). Fix: `_sdk_response_status()` best-effort read (status_code attr → model_dump → hidden-params raw response); the success payload **omits** `response_status` when the SDK gives none instead of fabricating 200. The Node driver already takes the status from its own mock capture and cross-checks a present value (`litellm-adapter.ts:325`). `test_runner.py` updated: success path asserts the field is absent and takes the served status from the golden synthetic response for the evidence wire dict (regenerated `litellm-runner-captures.json` byte-identical). Error path (400 from exception `status_code`) untouched. |

No finding was registered as a limitation: all 11 fixable findings are CLOSED;
F-03 is T014's by the task brief, not a limitation of this task.

## 2. Files changed (work commit 9c188f2, 21 files)

See `changed_files.txt` (21 files) and `diff.patch` (1139 lines). Summary:

- Source: `scripts/lint.mjs`, `scripts/verify-offline.mjs`,
  `src/core/response-normalizer.ts`, `src/oracle/canonicalize.ts`,
  `src/mutations/mutation-runner.ts`, `src/report/report.ts`,
  `src/cli/live-runner.ts`, `src/cli/cli.ts`, `src/ui/App.tsx`,
  `src/ui/CellDetail.tsx`, `src/ui/types.ts`,
  `adapters/litellm-python/runner.py`, `adapters/litellm-python/s0_runner.py`
- Tests (folded regression assertions only, no new/deleted tests):
  `src/core/response-normalizer.test.ts`, `src/oracle/oracle.test.ts`,
  `adapters/litellm-python/tests/test_runner.py`
- Decisions: `00_control/DECISIONS.md` (ADR-017–ADR-020, new sections only;
  no existing ADR conclusion changed)
- Evidence regenerated by the suites themselves (not hand-edited):
  `07_evidence/t007/normalizer-classification-log.json` (+34 lines: the two
  new F-02 regression log entries),
  `07_evidence/t008/mutation-results.json` (−1 line: F-06 dedupe)
- Docs: `07_evidence/t006/T006_REPORT.md` (F-05 redaction),
  `03_tasks/P040-T011-FIX-01.md` (marked CLOSED)

NOT touched: any fixture JSON, golden file, frozen capture
(`07_evidence/t004/`, `t005/`, `t006/litellm-adapter-captures.json`),
`08_release/` (still empty), any ADR's existing text, `PROJECT_BOOK.md`,
`IMPLEMENTATION_PLAN.md`. The `07_evidence/s0/` files rewritten by my
`verify:s0` re-run (timestamps/baseCommit only) were reverted with
`git checkout -- 07_evidence/s0/` — T002's frozen S0 record is intact; the
S0 PASS re-run is recorded here instead (§3).

## 3. Gate re-run log (all re-run by this agent, serially, from the workdir, on the final code state)

Slow gates were run once each on the final code state; fast gates were
re-run together afterwards and captured in `gates-fast.log`.

| Gate | Result | Evidence |
|---|---|---|
| `npm run lint` | exit 0, PASS, 64 files, 0 violations (self-test included) | `gates-fast.log` |
| `npm run typecheck` | exit 0 | `gates-fast.log` |
| `npm test` | **204/204** (10 files) | run 2026-12-04 11:08 UTC, 96.7s |
| `npm run test:contract` | **9/9** | `gates-fast.log` |
| `npm run test:fixtures` | **25/25** | `gates-fast.log` |
| `npm run test:e2e` | **12/12** Playwright | run 2026-12-04 ~11:10 UTC, 18.8s |
| `npm run test:normalizer` | 65/65 | `gates-fast.log` |
| `npm run test:oracle` | contract 9/9; oracle unit 27/27 | `gates-fast.log` + §6 |
| `npm run test:cli` | 35/35 (includes `build`) | run 2026-12-04 ~11:16 UTC |
| `npm run build` | exit 0 (tsc + vite, dist-web 386.33 kB JS) | run before probe re-run |
| pytest (`python3 -m pytest adapters/litellm-python/tests -q`, from `04_source/`) | **19/19** in 107.2s | run 2026-12-04 ~11:11 UTC |
| `npm run contract:mutations` | **18/18 detected**, clean FPR **0/30** | run 2026-12-04 ~11:14 UTC |
| `npm run verify:determinism -- --runs 100` | **100/100 identical**, hash `cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b` — **UNCHANGED** | `gates-fast.log` |
| `npm run contract:run -- --suite core` | clean **30/30 (28 PASS / 2 NOT_APPLICABLE)**, status PASS, 62.7s, runHash `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c` — **UNCHANGED** | run 2026-12-04 ~11:15 UTC; `04_source/artifacts/run.json` |
| `npm run verify:report -- artifacts/run.json` | PASS (runHash + selfHash match) | run 2026-12-04 ~11:15 UTC |
| `npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json` | **IDENTICAL** (runHash identical, summary delta none) | run 2026-12-04 ~11:15 UTC |
| `npm run doctor` | **8/8** | `gates-fast.log` |
| `npm run verify:offline` | **PASS** — live run PASS, 0 external requests, strace 14 connects all `127.0.0.1`, 0 external-hostname hits, 99.1s ≤120s; outputs now in `04_source/artifacts/verify-offline/`; `git status` clean afterwards | run 2026-12-04 ~11:16 UTC |
| `npm run verify:s0` | **S0 PASS** exit 0 (7 connects, all loopback, 0 external-hostname hits) | run 2026-12-04 ~11:17 UTC; S0 evidence files reverted afterwards (§2) |
| `npm run verify:release` | **exit 1 — 8 PASS / 3 FAIL, exactly the same 3 failures as T012** (release manifest missing / SHA256SUMS missing / SBOM missing; T014 deliverables) | `gates-fast.log` |

**Hashes:** determinism hash unchanged
(`cd482cbf…5da4b`); runHash unchanged (`d975d0d5…b96c`). No fix changed
either hash — no "legitimate hash change" to report. F-04's 7
`droppedIntentFields: ["strict"]` entries are visible in the fresh live run
(`artifacts/run.json`): ANTHROPIC-BOUNDARY-INCOMPLETE-01,
ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01, ANTHROPIC-BOUNDARY-REFUSAL-01,
ANTHROPIC-JSONSCHEMA-BASIC-01, ANTHROPIC-JSONSCHEMA-NESTED-01,
ANTHROPIC-JSONTOOL-HEADER-NEG-01, ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01;
the Markdown export carries the new "Dropped intent fields (ADR-007 /
ADR-017)" section.

## 4. Independent re-review (of my own diff, as a fresh reviewer)

- Re-read every changed file's diff (`diff.patch`, 1139 lines) against the
  T012 findings: each finding's fix is confined to its own area; no fixture,
  golden, capture, or frozen-spec file was touched (verified by
  `changed_files.txt`).
- No gate was weakened: lint is strictly stronger (new scanner + self-test);
  the normalizer change only turns a previously-passing contradiction into
  inconclusive (fail-closed); `deepEqual` is strictly stricter;
  `foundCodes` dedupe touches only the reported code list, not verdicts;
  the loopback checks are strictly stricter (exact host match); the runner
  no longer fabricates a status; `verify:offline` checks are identical,
  only the output directory moved; `validateReport` gained one optional-field
  check and rejects nothing it accepted before.
- Re-ran the T012 probe (F-02) and the F-01 planted-file test myself (§1);
  re-ran all gates in §3 myself on the final code state.
- Checked the two hash-sensitive invariants explicitly: determinism and
  runHash both byte-identical to the T012 baselines.
- Checked `verify:release` still fails exactly as before (F-03 untouched).

## 5. Known limitations / honest caveats

1. **Privacy scan (F-05):** the re-run reports 2 bare prefix-name mentions
   (`sk-live` / `sk-proj-` with no key material after them) in T011's own
   report prose and its `diff.patch`. These are false positives of the
   strict prefix scan: any document that names the prefixes trips it,
   including the scan's own documentation. I did NOT tighten the scan's
   regex to make it pass (that would weaken a gate to manufacture a pass).
   Recommendation for T014: tighten the real-key pattern to require key
   material after the prefix (e.g. `sk-(live|proj)-[A-Za-z0-9]{8,}`).
   The FIX-01 criterion itself — the fake-key literal — is confirmed 0.
2. **F-12:** the runner omits `response_status` on success rather than
   reporting a real status, because the SDK exposes none (probed). The
   status is therefore still not end-to-end asserted from the runner side;
   the assertion lives in the Node driver, which cross-checks a present
   value against its mock capture and otherwise uses the capture's status.
   If a future litellm exposes `status_code`, `_sdk_response_status()`
   will pick it up and the cross-check will engage automatically.
3. **F-01 known limitation (documented in `lint.mjs`):** a regex literal
   containing `//` is not specially recognised by the scanner; no such
   literal exists in the scanned tree today.
4. **F-02 scope:** the fix covers the REFUSAL/INCOMPLETE branch only, as
   briefed. The PROVIDER_ERROR/EXPLICIT_UNSUPPORTED branch already
   re-derives from the wire envelope when one exists and was left alone.
5. `verify:s0` was re-run for regression (PASS), but its regenerated
   evidence files were reverted to keep T002's frozen record intact (§2).

## 6. Regression-test note (counts)

The task brief asks for regression tests while the guardrails freeze the
counts (`npm test` 204/204, pytest 19/19). Both are honoured: no new test
was added and none deleted — the new assertions are folded into existing
`it` blocks and into the gate itself:

- F-02: Probe-A scenario asserted in the existing Oracle
  `it("judges the clean basic observation PASS with no findings")`
  (`oracle.test.ts`) and both REFUSAL/INCOMPLETE variants in the existing
  HARNESS_ERROR `it` (`response-normalizer.test.ts`); the T012 `probe.mjs`
  itself was re-run as evidence (`evidence/f02-probe.log`).
- F-11: `deepEqual(undefined, null) === false` asserted in the existing
  canonicalize `it` block.
- F-07: lookalike hosts asserted inside the existing
  `test_runner_refuses_non_loopback_endpoint_without_request` (pytest).
- F-01: the regression test is the lint self-test inside `lint.mjs`
  (runs on every `npm run lint`) plus the planted-file evidence
  (`evidence/f01-planted-lint.log`).
- F-04/F-06/F-09/F-10/F-12: covered by existing suites re-run in §3
  (live run shows the 7 dropped-field entries; mutations show the deduped
  code list; offline leaves the tree clean; e2e covers the UI bar).

## 7. Evidence paths

- `03_tasks/handoffs/P040-T013/RESULT.md` (this file), `TASK.md`,
  `BASE_COMMIT.txt`, `changed_files.txt`, `diff.patch`, `SHA256SUMS`,
  `decisions.md`, `gates-fast.log`
- `03_tasks/handoffs/P040-T013/evidence/f01-planted-lint.log`,
  `f01-clean-lint.log`, `f02-probe.log`,
  `f12-litellm-status-probe.py`, `f12-probe-output.log`
- Work commit `9c188f2`; `04_source/artifacts/run.json` (+ `run.md`) from
  the §3 live run; `04_source/artifacts/verify-offline/` audit output.

## 8. FINAL_VERDICT

**FINAL_VERDICT: PASS**

- 0 unclosed P0, 0 unclosed P1 (there were none in T012, and none was
  introduced: every fix is fail-closed or strictly stricter).
- All 11 fixable T012 findings CLOSED (F-01, F-02, F-04, F-05/FIX-01,
  F-06–F-12); F-03 remains with T014 as briefed.
- All regression guardrails hold: lint exit 0, typecheck exit 0,
  `npm test` 204/204, `test:contract` 9/9, `test:fixtures` 25/25, `test:e2e`
  12/12, `verify:offline` PASS (0 external, loopback only), determinism
  100/100 with hash unchanged, mutations 18/18 with FPR 0/30, live run
  30/30 (28 PASS / 2 N/A) with runHash unchanged, doctor 8/8, pytest
  19/19, `verify:s0` PASS, `test:cli` 35/35.
- `npm run verify:release` still exits 1 with exactly the same 3 failures
  (manifest / SHA256SUMS / SBOM absent) — T014's deliverables, untouched.
- **NEXT_TASK_READY:** T014 (freeze, packaging, manifest/SHA256SUMS/SBOM).
  No GPT final review dispatched by this task, per the brief.
