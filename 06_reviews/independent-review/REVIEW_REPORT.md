# P040 ProviderContract — Independent Code Review (T012)

- **TASK_ID:** P040-T012
- **STATUS:** REVIEW PASS — 0 P0, 0 P1; 4 P2 and 8 P3 findings open (all recorded for T013/T014; none blocks the review verdict per plan §11, which blocks only on unclosed P0/P1)
- **REVIEW_COMMIT:** `757eb04` (`757eb04 P040-T011: handoff paperwork (RESULT.md, SHA256SUMS, diff.patch, PROGRESS.md T011 line)`, verified with `git log --oneline -1` before starting)
- **REVIEWER:** independent subagent, no involvement in building the code, no prior chat memory; read-only on all source and fixture files
- **DATE (UTC):** 2026-12-04 ~10:39–11:05 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## 1. What was reviewed

Review commit `757eb04` only. The working tree at review time carried 3 pre-existing
uncommitted modifications (`07_evidence/runtime_logs/verify-offline.json`,
`verify-offline-run.log`, `verify-offline-strace.log` — rewritten by a `verify:offline`
re-run at 2026-12-04 10:38:40 UTC, before this task started at 10:38:54). They are
NOT part of the review commit, were not folded into any hash or pack, and are
recorded as finding F-09 (P3). My own gate re-runs did not dirty any tracked file:
`contract:mutations` / `verify:determinism` rewrote `07_evidence/t008/*.json`
byte-identically (confirmed by `git status` after the runs).

Artifacts produced by this task (the only files created/modified):

- `06_reviews/REVIEW_INDEX.md` — all 329 tracked files at the review commit, with bytes, SHA-256, owning task, review status
- `06_reviews/REVIEW_PACK_01.md` — 76 files, full text from the review commit
- `06_reviews/REVIEW_PACK_02.md` — 63 files, full text from the review commit
- `06_reviews/independent-review/REVIEW_REPORT.md` — this file
- `04_source/scripts/verify-release.mjs` (NEW) + one script line in `04_source/package.json` — the `verify:release` implementation (see §7; created by T012 because it did not exist)
- `03_tasks/handoffs/P040-T012/` — handoff (TASK.md, logs, RESULT.md, …)

## 2. Coverage

Full per-file table: `06_reviews/REVIEW_INDEX.md` (329 files). Grouped summary:

| Group | Files | Review depth |
|---|---:|---|
| `04_source/src/core/` (types, fixture schema, normalizer, taxonomy + tests) | 7 | Read in full |
| `04_source/src/oracle/` (oracle, canonicalize, header policy, finding codes, shape validator + tests) | 8 | Read in full |
| `04_source/src/mutations/` (schema, runner + tests) | 4 | Read in full |
| `04_source/src/report/` (report + tests) | 2 | Read in full |
| `04_source/src/adapters/openai/` | 3 | Read in full |
| `04_source/src/adapters/vercel-anthropic/` | 3 | Read in full |
| `04_source/src/adapters/litellm/` (Node driver + test) | 3 | Read in full |
| `04_source/adapters/litellm-python/` (runner.py, s0_runner.py, tests, configs — first-party only; `.venv/` excluded, never tracked) | 7 | Read in full |
| `04_source/src/mock-provider/` | 1 | Read in full |
| `04_source/src/cli/` (cli, doctor, live-runner, main + tests) | 5 | Read in full |
| `04_source/src/s0/` | 3 | Read in full |
| `04_source/src/ui/` (components, diff, validation + bundled data JSONs) | 16 | Read in full |
| `04_source/scripts/` (9 scripts incl. T012 `verify-release.mjs`) | 9 | Read in full |
| `04_source/` configs, package.json/lock, LICENSE, README, index.html | 10 | Read in full |
| `05_tests/fixtures/clean/` (30 JSONs) | 30 | Validated programmatically + targeted full reads (see §3) |
| `05_tests/fixtures/mutations/` (18 JSONs) | 18 | Validated programmatically + targeted full reads (see §3) |
| `05_tests/golden/` (3 JSONs) | 3 | Validated programmatically + targeted full reads (see §3) |
| `05_tests/contract/` (3 test files) | 3 | Read in full |
| `04_source/tests-e2e/` | 1 | Read in full (test list; run 12/12, see §5) |
| Spec / decisions / progress (`01_project_book/PROJECT_BOOK.md`, `02_implementation_plan/IMPLEMENTATION_PLAN.md`, `00_control/DECISIONS.md`, `00_control/ENVIRONMENT.md`, `PROGRESS.md`) | 5 | Read in full |
| `07_evidence/` JSON reports/logs | ~40 | Parsed programmatically (counts, hashes, codes); T008/T009/T011 reports read in full |
| `07_evidence/` screenshots (PNG) | 7 | Binary — existence + byte size only, not reviewed |
| `01_project_book/PROJECT_BOOK.docx`, `02_implementation_plan/IMPLEMENTATION_PLAN.docx` | 2 | Binary — not diffed; Markdown counterparts read in full |
| `03_tasks/handoffs/P040-T001…T011/` | 121 | T011 RESULT.md read in full; other RESULT.md files spot-checked via PROGRESS.md; diff.patch/stdout/stderr logs listed, not read in full |
| `03_tasks/P040-T011-FIX-01.md` | 1 | Read in full |

**Key adapter + Oracle files: 100% covered (read in full)** — every file under
`04_source/src/adapters/`, `04_source/adapters/litellm-python/` (first-party),
`04_source/src/oracle/`, `04_source/src/mock-provider/`, `04_source/src/core/`,
`04_source/src/mutations/`, `04_source/src/report/`, `04_source/src/cli/`,
`04_source/src/s0/`, `04_source/src/ui/`, `04_source/scripts/`, `05_tests/contract/`.
No file is marked reviewed that was not reviewed; unreviewed files are marked
BINARY / LISTED / SPOT-CHECKED in the index.

Method note on fixtures/goldens: all 30 clean fixtures, 18 mutation fixtures and
3 goldens were machine-checked (counts, capability distribution, ADR field values,
synthetic-response resolution, mutation-transform diffs against the frozen
T004–T006 captures) and the load-bearing ones were read in full (both NESTED
fixtures + goldens, the Anthropic jsonTool contract, the sanitized nested schema,
all 18 mutation `transform`/`expected_finding_code` fields). The schema validator
itself (`npm run test:fixtures`, 25/25) was re-run independently.

## 3. Independent verification of the headline claims

All re-runs were executed by this reviewer, serially, from `04_source/` (unless
noted), against the review commit. Raw logs: `03_tasks/handoffs/P040-T012/gates.log`,
`gates2.log`, `t012-live-run.json/.md`.

| Claim (T008–T011) | Re-run | Result |
|---|---|---|
| Clean 30/30 (28 PASS + 2 N/A, 0 violations) | `npm run contract:run -- --suite core` | **CONFIRMED** — 28 PASS / 2 NOT_APPLICABLE / 0 violations, status PASS, 64.9s (≤120s) |
| runHash `d975d0d5…b96c` | same run + `verify:report` + `contract:compare` vs `artifacts/before.json` | **CONFIRMED** — `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c`, byte-identical; `verify:report` PASS; `compare` IDENTICAL |
| Mutations 18/18 detected, expected codes | `npm run contract:mutations` | **CONFIRMED** — 18/18 DETECTED, each with its expected code and verdict CONTRACT_VIOLATION; clean FPR 0/30 (budget 1) |
| Determinism 100/100, hash `cd482cbf…5da4b` | `npm run verify:determinism -- --runs 100` | **CONFIRMED** — 100/100 identical, `cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b` |
| Offline: 0 external requests, loopback only | `npm run verify:offline` | **CONFIRMED** — PASS; live run 28/2, runHash matches; strace 14 connects, all `127.0.0.1`; 0 external-hostname hits; no non-loopback listeners; 104.9s wall |
| S0 3/3 adapters, 0 external | `npm run verify:s0` was NOT re-run (T011 regression already covers it); S0 code read in full + `verify:offline`'s strace covers the same live paths | Not independently re-run — see §6 limitation L-1 |
| Full unit suite 204/204 | `npm test` | **CONFIRMED** — 204/204, 10 files, 89.4s |
| Contract tests 9/9 | `npm run test:contract` | **CONFIRMED** — 9/9, 3 files |
| Fixtures 25/25 | `npm run test:fixtures` | **CONFIRMED** — 25/25 |
| E2E 12/12 | `npm run test:e2e` | **CONFIRMED** — 12/12 Playwright |
| Python 19/19 | `python3 -m pytest adapters/litellm-python/tests -q` | **CONFIRMED** — 19 passed, 103.0s (pytest 9.2.0 already installed; no reinstall needed) |
| lint / typecheck / doctor | `npm run lint`, `npm run typecheck`, `npm run doctor` | All exit 0 (lint 63 files 0 violations — but see F-01: one lint rule is vacuous; doctor 8/8) |

ADR verification (each ADR checked against the code / frozen data, not taken on trust):

| ADR | Verdict |
|---|---|
| ADR-001 (litellm `json_schema` CONDITIONAL, 3 resolutions) | CONFIRMED — 7 fixtures CONDITIONAL with reasons; oracle `determineResolution` accepts only the 3 listed; silent drop → CONTRACT_VIOLATION |
| ADR-002 (no `anthropic-beta` on native path, 4.0.114) | CONFIRMED — all 8 anthropic golden contracts assert `anthropic-beta` absent; S0/T005 captures agree |
| ADR-003 (fixture-schema extensions, `syntheticResponseId` camelCase) | CONFIRMED — validator enforces `reason`/`expectedVerdict` agreement; all 30 fixtures use camelCase |
| ADR-004 / ADR-009 (NESTED oracle name → `contact_summary`) | CONFIRMED — both fixtures' assertions and both goldens carry `contact_summary` (checked programmatically) |
| D4 (no `json_object` mode for vercel) | CONFIRMED — 2 fixtures NOT_APPLICABLE, null golden contracts, adapter throws explicitly, live run makes no request for them |
| D5 / ADR-007 (`strict:true` dropped on vercel; beta conditions) | CONFIRMED as to the SDK facts — `grep -c strict` is 0 in `ai` 7.1.0 and `@ai-sdk/anthropic` 4.0.114 public `index.d.ts`; beta added only when `supportsStructuredOutput && supportsStrictTools` (dist `index.js:2638`); T005 test asserts no `strict` key on the wire. BUT the dropped `strict` is invisible in run reports — see F-04 (P2) |
| D6 / D9 (json_tool description `"Return the answer as JSON."`) | CONFIRMED — golden bodies and all three adapters use exactly this string |
| ADR-005 (vercel jsonTool wire shape = SDK-fixed `json` tool) | CONFIRMED — golden `tools[0].name = "json"`, `tool_choice = {type: "any", disable_parallel_tool_use: true}`, synthetic response tool_use name `"json"` |
| ADR-006 (native `output_config` schema sanitized) | CONFIRMED — golden nested wire schema carries `description: "min length: 1; max length: 80."` etc.; intent schema untouched |
| ADR-008 (litellm NATIVE_PASSTHROUGH) | CONFIRMED — live run judges all 7 CONDITIONAL fixtures with resolution NATIVE_PASSTHROUGH (runHash match proves the live path, not just frozen captures) |
| ADR-010 (normalizer precedence) | CONFIRMED in code (`response-normalizer.ts`, `error-taxonomy.ts` match the ADR text); 28/28 frozen captures normalize to `expected.responseClass` |
| ADR-011 (synthetic native-beta mutation + override) | CONFIRMED — mutation fixture is `basis: synthetic` with `contract_override` (+ beta header) and a `pre_mutation_observation` that PASSES the override (`preMutationPass: true` in the re-run); frozen golden untouched |
| ADR-012 (shape scope + adapter-claim consistency) | PARTLY CONFIRMED — shape scope is as documented; adapter-claim consistency is weaker than stated for the error branch — see F-02 (P2) |
| ADR-013 (`contract:mutations` via CLI) | CONFIRMED — `contract:mutations` routes through `provider-contract.mjs`; my re-run rewrote `07_evidence/t008/*.json` byte-identically (no `git status` change) |
| ADR-014 (run-report shape) | CONFIRMED — `validateReport` recomputes summary/status/runHash/selfHash from JSON alone; my fresh run verifies PASS |
| ADR-015 (Mutation Lab = offline replay) | CONFIRMED — `MutationLab.tsx` replays `mutations-report.json` and says so in the panel text |
| ADR-016 (build includes UI; vitest excludes dist) | CONFIRMED — `npm test` reports 204 (not 408); `build` runs `tsc` + `vite build` |

Public-SDK-path check (book §6.2 / S0 STOP rule): all three adapters were read in
full. OpenAI uses `client.chat.completions.create()` with public `baseURL` + injected
`fetch`; Vercel uses `generateText` + `Output.object` with public `createAnthropic`
`baseURL`/`fetch` and the public provider option `structuredOutputMode: "jsonTool"`;
LiteLLM uses `litellm.completion()` with public `api_base`. No monkeypatch, no
private API, no hand-built request JSON masquerading as an SDK call (the adapters
build the *intent arguments* to the SDK call, which is the adapter's job; the wire
JSON is produced by the SDKs). The only wire-derived tool-call read-back is
Vercel's `extractToolCallsFromResponse`, which reads the SDK-parsed wire envelope
back into `normalizedResult.toolCalls` on the jsonTool path and is documented as such.
Network boundary: mock binds `127.0.0.1` only; Vite dev server `127.0.0.1:5173`;
Playwright `baseURL http://127.0.0.1:5173`; no `0.0.0.0` bind site in first-party code
(the literal appears only in comments and in the lint/audit code that *detects* it);
no non-loopback request target in first-party code (independent grep; the only
`api.openai.com` / `api.anthropic.com` strings are audit allowlists and docstrings
about litellm's synthesized fake error response).

Privacy scan (independent): fake-key literal `sk-fake-s0-providercontract` appears
in the sanctioned `FAKE_API_KEY` constants (5 source files + S0) and in test
constants — by design, never a real credential. Real-key prefixes (`sk-live`,
`sk-proj-`, `sk-ant-`): 0 hits in code. The literal appears in exactly one prose
location outside source constants: `07_evidence/t006/T006_REPORT.md:10` — the open
P3 fix card P040-T011-FIX-01 (see F-05). No credential literal in any observation,
capture, run report, log, or artifact (checked tracked + untracked `artifacts/` /
`test-results/` / `dist-web/`).

Dependencies / licenses: pinned versions agree everywhere checked —
`openai 7.69.0`, `ai 7.1.0`, `@ai-sdk/anthropic 4.0.114`, `litellm 1.112.1`
(package.json, package-lock.json, requirements.lock, pyproject.toml, goldens,
report `sdk_version` fields). Project code is MIT (`04_source/LICENSE`). T001's
first license check found no copyleft/proprietary licence in either tree; the full
`THIRD_PARTY_NOTICES.md` + SBOM are T014 deliverables and do not exist yet (see F-03).

## 4. Findings

Grading per plan §11: P0 = real network / real key leak / S0 not holding;
P1 = silent drop judged PASS, header-policy error undetected, FPR over budget,
error normalized as success; P2 = low-frequency edge cases, non-critical UI,
non-target provider; P3 = wording, spacing, deferrable docs.

### P2

#### F-01 — `lint` rule `no-external-url` is vacuous for TypeScript/JavaScript (gate cannot catch a future non-loopback URL)

- **Where:** `04_source/scripts/lint.mjs` — `stripTsComments()` + `RULES` (`no-external-url`).
- **Reproduction:**
  ```bash
  cd 04_source
  node -e '
  function stripTsComments(t){return t.replace(/\/\*[\s\S]*?\*\//g,m=>m.replace(/[^\n]/g," ")).replace(/\/\/[^\n]*/g,"");}
  const code = `const u = "https://api.openai.com/v1";`;
  console.log(JSON.stringify(stripTsComments(code)));'
  # → "const u = \"https:" — the // inside the URL is treated as a line-comment start
  ```
  Every `http(s)://` literal contains `//`, so the comment-stripper deletes the
  URL before the rule pattern ever sees it. The pattern
  `/https?:\/\/(?!127\.0\.0\.1|localhost|…)/` can therefore never match in any
  `.ts`/`.tsx`/`.mjs`/`.js` file. (The Python side is unaffected: `stripPyComments`
  only strips `#` comments.)
- **Impact:** `npm run lint` still exits 0 and its other rules work, and no
  non-loopback URL exists in the code today (verified by independent grep), so
  nothing is currently leaking. But the gate that is supposed to catch a future
  non-loopback request target in TS code cannot fire — a regression could land
  with lint green.
- **Fix (T013):** strip string literals (or match URLs) *before* stripping
  comments, e.g. replace string contents with placeholders first, or run the
  URL rule on the raw lines with comment-only lines excluded. Add a regression
  test: a fixture file containing `fetch("https://api.openai.com/v1")` in code
  must fail lint.

#### F-02 — Oracle false-pass: adapter error contradicting a success wire is judged PASS (adapter-claim consistency layer is one-directional)

- **Where:** `04_source/src/core/response-normalizer.ts` step 1
  (REFUSAL/INCOMPLETE branch) + `04_source/src/oracle/oracle.ts`
  (`checkAdapterClaim`, `deriveAdapterClaim`).
- **Reproduction** (probe kept at `03_tasks/handoffs/P040-T012/probe.mjs`,
  run against the built `dist/` from the review commit):
  ```bash
  cd 04_source && node /home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T012/probe.mjs
  # Probe A (success wire + adapter REFUSAL error, refusal fixture): PASS []
  # Probe B (same observation, basic fixture): CONTRACT_VIOLATION ["RESPONSE_CLASS_MISMATCH"]
  ```
  Construction: take the frozen `OPENAI-JSONSCHEMA-BASIC-01` capture (clean success
  wire: `{"answer":"yes"}`, `finish_reason: "stop"`), set `fixtureId` to
  `OPENAI-BOUNDARY-REFUSAL-01`, delete `normalizedResult`, set
  `normalizedError: {category: "REFUSAL"}`. `judgeFixture` returns **PASS with zero
  findings**, although the wire carries no refusal signal at all.
- **Root cause:** in step 1, when the adapter reports REFUSAL/INCOMPLETE, the
  normalizer asks the wire for a terminal signal (`wireTerminalSignal`); if the
  wire carries none it falls back to the adapter's category. So the "wire-derived"
  category is not wire-derived in that branch — it is the adapter's own claim.
  `checkAdapterClaim` then compares the claim against itself and finds nothing.
  The `SUCCESS_AS_ERROR` branch in `checkAdapterClaim` is unreachable for
  `normalizedError`-present observations (a claim in an error class implies
  `normalizedError` is present, which implies the normalizer returned an error
  class). ADR-012's claim-consistency layer therefore only proves the
  success-over-error direction (the three response-side mutants); the
  error-over-success direction has no detector and no mutant in the 18.
- **Why P2, not P1:** no live adapter can produce this observation through the
  real SDK paths (the SDK's error derives from the same wire envelope — a
  refusal error requires a refusal signal in the wire), the 18/18 bar is met,
  and `expected.responseClass` still catches the case whenever the fixture
  expects a success class (Probe B). It is a genuine hole in the Oracle's
  advertised independence, not a live misjudgement.
- **Fix (T013):** in the REFUSAL/INCOMPLETE branch, when the wire carries no
  terminal signal and the wire is a clean success envelope, return HARNESS_ERROR
  (inconclusive) or ADAPTER_PARSE_ERROR instead of trusting the adapter; or
  cross-check the adapter error against the wire envelope directly in
  `judgeFixture`. Add a 19th regression test (or an oracle unit test) for the
  Probe-A observation expecting non-PASS.

#### F-03 — `verify:release` fails: release manifest / SHA256SUMS / SBOM do not exist yet (T014 deliverables)

- **Where:** `08_release/` is empty at the review commit.
- **Reproduction:**
  ```bash
  cd 04_source && npm run verify:release; echo $?
  # 8 checks PASS (source set, lock files, pinned versions, REVIEW_INDEX coverage of 137 files)
  # FAIL release manifest missing / FAIL SHA256SUMS missing / FAIL SBOM missing
  # exit 1
  ```
- **Impact:** the release cannot be frozen/verified yet; this is expected at
  T012 (plan §12.2 / T014 own these artifacts, and `00_control/ENVIRONMENT.md`
  §5 explicitly defers the full SBOM to T014). Recorded as P2 because it blocks
  the freeze gate, not because any code is wrong. T014 must produce the three
  artifacts and re-run `npm run verify:release` to exit 0. The check itself was
  verified to work: it passes the 8 checks that can pass today and fails loudly
  on the 3 that cannot.

#### F-04 — Vercel `strict:true` is silently dropped yet the fixture verdict is PASS, and the drop is invisible in run outputs

- **Where:** intent `strict:true` on 7 `vercel-ai-anthropic` fixtures;
  `04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.ts`;
  ADR-007.
- **Facts (verified):** the pinned SDKs have no public strict entry point
  (`grep -c strict` is 0 in both `index.d.ts`); the wire carries no `strict`
  key (T005 test asserts this); the golden asserts no strict field. The drop
  is real, deliberate, and documented in ADR-007 and the T005 test — but it
  appears nowhere in a run report, the matrix, or the Markdown export. A user
  reading only the matrix sees `json_schema` PASS and has no way to know the
  intent's `strict:true` was not honored.
- **Tension with the book:** PROJECT_BOOK.md §3.3 says silent parameter drop is
  always a `CONTRACT_VIOLATION`. ADR-007 carves an exception (no public entry
  point exists) without amending that blanket rule. The exception is reasonable
  — failing the fixtures would make the suite unpassable for faithful SDK
  behaviour — but the exception and its visibility belong in the contract, not
  only in an ADR and a unit test.
- **Why P2, not P1:** the behaviour is the pinned SDK's faithful behaviour, the
  drop is recorded (not hidden from a reviewer), and no regression is being
  masked — the golden matches the wire. The defect is the invisibility + the
  unamended blanket rule.
- **Fix (T013):** surface dropped intent fields on the verdict/report (e.g. a
  `droppedIntentFields: ["strict"]` note on vercel `json_schema` entries, shown
  in CellDetail), and record the ADR-007 exception against book §3.3 explicitly
  (ADR addendum). Do NOT "fix" by failing the fixtures.

### P3

#### F-05 — P040-T011-FIX-01 still open: fake-key literal in T006 report prose

- **Where:** `07_evidence/t006/T006_REPORT.md:10` quotes the full fixed fake-key
  value in prose. Confirmed still present at the review commit (independent
  grep; the only prose hit outside source constants).
- **Impact:** none on security — the value is the sanctioned fake placeholder,
  never a real credential, and appears in no observation, capture, log, or
  report. Strict-literal hygiene only. Fix card already exists; T013 to redact
  to `sk-fake-…` / `FAKE_API_KEY` and re-run the privacy scan.

#### F-06 — Duplicate finding codes for one fault (`ANTHROPIC-JSONTOOL-NOT-FORCED-01`)

- **Where:** `07_evidence/t008/mutation-results.json` — `foundCodes:
  ["TOOL_NOT_FORCED", "TOOL_NOT_FORCED"]` for that mutant (reproduced in my
  `contract:mutations` re-run).
- **Cause:** the fixture assertion and the golden body diff each produce a
  `TOOL_NOT_FORCED` finding at different paths; `dedupeFindings` dedupes on
  (code, path, kind), so same-code findings at different paths survive.
  Detection is unaffected (code presence is what matters). Cosmetic: collapse
  same-code findings, or keep the more specific path only.

#### F-07 — Substring loopback checks accept lookalike hosts

- **Where:** `04_source/adapters/litellm-python/runner.py` (`_is_loopback`:
  `any(marker in endpoint …)`) and `s0_runner.py` (`"127.0.0.1" not in endpoint`).
  `http://127.0.0.1.evil.com` would pass the check.
- **Impact:** negligible in practice — endpoints only ever come from the harness
  (its own mock URL); no user input reaches these functions. Fix (T013): parse
  with `urllib.parse.urlparse` and compare `hostname` against
  `{"127.0.0.1", "::1", "localhost"}` (the same shape `verify-s0.ts`
  `isLoopbackUrl` already uses).

#### F-08 — Stale docstring: `s0_runner.py` says the T006 runner is "still a stub"

- **Where:** `04_source/adapters/litellm-python/s0_runner.py` header:
  "The full LiteLLM adapter runner is T006's `runner.py` (still a stub)".
  `runner.py` has been complete since T006. One-line doc fix.

#### F-09 — `verify:offline` rewrites committed evidence files on every run, so the tree can never stay clean

- **Where:** `scripts/verify-offline.mjs` writes
  `07_evidence/runtime_logs/verify-offline.{json,run.log,strace.log}`; the JSON
  embeds timestamps and durations, so every re-run modifies them. The working
  tree was already dirty in exactly these 3 files when this review started
  (re-run 2026-12-04 10:38:40 UTC), and my own `verify:offline` re-run modified
  them again (same 3 files, no other tracked file dirtied).
- **Impact:** plan §5 T014 requires a clean Git working tree as a freeze input;
  as long as these outputs are committed, any `verify:offline` re-run breaks
  that precondition. Fix (T013/T014): write these logs to the git-ignored
  `artifacts/` dir (like the run reports) or git-ignore the three files.

#### F-10 — UI hardcodes "Adapters 3/3" / "Mutation catalogue 18/18" even for imported reports

- **Where:** `04_source/src/ui/App.tsx` summary bar. Import a single-adapter
  report and the bar still claims "Adapters 3/3" and "Mutation catalogue 18/18".
  Cosmetic; derive the counts from the loaded report.

#### F-11 — `canonicalize` maps `undefined` to `"null"`, so `deepEqual(undefined, null)` is true

- **Where:** `04_source/src/oracle/canonicalize.ts` (`canonicalize(undefined)`
  returns `"null"`). Verified with the probe script.
- **Impact:** none for JSON data (JSON has no `undefined`; `lookupPath` returns
  the `MISSING` sentinel for absent paths before deep-equality is consulted).
  Note only; fix opportunistically if the function is ever touched.

#### F-12 — LiteLLM runner hardcodes `response_status: 200` on the success path

- **Where:** `04_source/adapters/litellm-python/runner.py` `_run_one` returns
  `"response_status": 200` instead of reading the real status. The Node driver
  cross-checks it against the mock's served status, and the mock serves 200 for
  every success fixture today, so this is latent. Read the real status (or the
  response's `status_code`) if the runner is ever touched.

## 5. Other checks performed (no findings)

- **Mutation transforms are genuine:** all 17 capture-transform observations
  differ from their base frozen captures exactly as their recorded `transform`
  says (verified by diffing each mutant observation against its base capture);
  the synthetic beta mutation carries a proper `contract_override` + passing
  pre-mutation observation.
- **Golden/fixture cross-consistency:** 30 fixtures (10/10/10), capability
  distribution matches the frozen profile, every `syntheticResponseId` resolves,
  null golden contract ⟺ NOT_APPLICABLE (exactly 2), no fixture id duplicates.
- **Report integrity:** `validateReport` recomputes summary/status/runHash/selfHash;
  my fresh live run verifies PASS; `compare` against the T009 `before.json` is
  IDENTICAL. UI bundled data (`src/ui/data/run-report.json`) matches the live
  runHash.
- **UI:** matrix worst-verdict cells, icon+text statuses, N/A never rendered as
  PASS, `json_object` note on every header/card/detail, Mutation Lab replay
  labelling (ADR-015), import parse+validate only (no execution path). E2E 12/12
  re-run.
- **No `TODO`/`FIXME` in first-party code** (lint also enforces this).
- **No copied SDK internals:** adapters import only public SDK entry points;
  the only SDK-source references are comments citing `dist` file paths for the
  ADR-005/ADR-006/ADR-007 determinations (read-only citations, no copied code).

## 6. Limitations of this review (honest)

- **L-1** `verify:s0` was not re-run independently; S0 is covered by code review
  (full read of `src/s0/`) plus the `verify:offline` strace audit of the same
  live adapter paths. Re-running it would add ~1–2 min and no new information
  about the review commit beyond what `verify:offline` already proved.
- **L-2** Fixture/golden JSONs were validated programmatically + targeted full
  reads, not read line-by-line in full (48 files). Their full text is embedded
  in `REVIEW_PACK_01.md` for the record, and the schema validator + my
  cross-checks cover their load-bearing fields.
- **L-3** PNG screenshots and `.docx` files were not opened/diffed (binary).
- **L-4** Handoff archives of T001–T010 (`diff.patch`, stdout/stderr logs) were
  not read in full; their RESULT.md files were spot-checked via PROGRESS.md and
  the claims that matter (counts, hashes) were re-proven by re-running the gates.
- **L-5** The review ran on the same VM the code was built on; no clean-room
  reinstall (`npm ci` from scratch) was performed. `verify:release` checks lock
  files and pinned versions but does not reinstall.

## 7. `verify:release` — implementation note (T012)

The script did not exist at the review commit (`grep -c verify:release` on the
committed `package.json` = 0). T012 implemented it minimally and correctly per
the brief (`04_source/scripts/verify-release.mjs`, wired as
`"verify:release": "node scripts/verify-release.mjs"`):

- checks release-manifest existence/validity, coverage of the 137-file release
  source set (git-tracked files under `04_source/src/`, `scripts/`,
  `adapters/litellm-python/`, `05_tests/`, plus listed top files), and per-file
  SHA-256 + byte-size match;
- checks `08_release/SHA256SUMS` existence and that every line verifies;
- checks lock files exist and pinned versions agree (`openai 7.69.0`, `ai 7.1.0`,
  `@ai-sdk/anthropic 4.0.114`, `litellm 1.112.1`);
- checks an SBOM exists, is valid JSON, and names the pinned SDKs;
- checks `REVIEW_INDEX.md` lists every release source file.

Result on the review commit: **exit 1 — 8 checks PASS, 3 FAIL** (manifest,
SHA256SUMS, SBOM all absent; see F-03). This is the correct fail-closed outcome:
the script was verified to pass what can pass today and to fail loudly on what
cannot. No check was weakened to manufacture a pass. T014 must produce the three
artifacts and re-run it to exit 0.

## 8. FINAL_VERDICT

**FINAL_VERDICT: PASS**

- 0 unclosed P0, 0 unclosed P1 (plan §5 P040-T012 completion definition).
- All headline claims re-verified independently: 30/30 clean (28 PASS + 2 N/A,
  runHash `d975d0d5…b96c`), 18/18 mutations with expected codes, 0/30 FPR,
  100/100 determinism (`cd482cbf…5da4b`), 0 external requests (strace, 14 connects
  all `127.0.0.1`), 204/204 unit, 9/9 contract, 19/19 pytest, 12/12 E2E, suite
  64.9s live / 104.9s under strace (both ≤120s).
- 4 P2 findings (F-01 lint rule vacuous, F-02 Oracle one-directional claim
  consistency, F-03 release artifacts absent, F-04 dropped `strict` invisible in
  reports) and 8 P3 findings (F-05–F-12) are recorded above with reproduction
  steps for T013. None is a P0/P1, and none overturns a headline claim.
- `npm run verify:release` exits **1** on the review commit (F-03) — by design
  of the fail-closed check, since T014 has not yet produced the manifest /
  SHA256SUMS / SBOM. This does not change the review verdict, but T014 must
  re-run it to exit 0 before freezing.

## 9. Evidence paths

- `06_reviews/REVIEW_INDEX.md`, `06_reviews/REVIEW_PACK_01.md`,
  `06_reviews/REVIEW_PACK_02.md`
- `06_reviews/independent-review/REVIEW_REPORT.md` (this file)
- `03_tasks/handoffs/P040-T012/` — `gates.log` (lint/typecheck/fixtures/contract/
  mutations/determinism/doctor), `gates2.log` (pytest/verify:offline/npm test/e2e),
  `t012-live-run.json` + `t012-live-run.md` (fresh live run, runHash
  `d975d0d5…b96c`), `probe.mjs` (F-02 + F-11 reproductions), `gen-packs.py`
  (pack/index generator), plus the standard handoff files
- `04_source/scripts/verify-release.mjs` (new) + `04_source/package.json`
  (one script line)
