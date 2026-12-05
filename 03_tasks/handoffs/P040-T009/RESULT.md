# P040-T009 — RESULT.md

- **TASK_ID:** P040-T009
- **STATUS:** PASS
- **BASE_COMMIT:** a4d3ef6
- **RESULT_COMMIT:** 3f816e7 (work commit on main; contains the 21 files in
  changed_files.txt. This file, SHA256SUMS, diff.patch and the PROGRESS.md
  T009 line were committed in a second commit on main; see
  `git log --oneline -3`. RESULT.md cannot contain the hash of the commit
  that contains it, so RESULT_COMMIT is defined as the work commit.)
- **DATE (UTC):** 2026-12-04 ~08:45–10:05 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (21 files in 3f816e7; see changed_files.txt)

- `04_source/src/report/` (new, 2 files) — `report.ts` (run-report builder,
  JSON + Markdown rendering, `validateReport`, `diffReports`,
  `writeReportFiles`) and `report.test.ts` (20 unit tests).
- `04_source/src/cli/` (new, 5 files) — `cli.ts` (dispatcher: `doctor`,
  `run`, `mutations`, `compare`, `verify-report`; exit-code contract),
  `main.ts` (entry), `live-runner.ts` (live core suite: real adapters +
  loopback Mock Provider + T008 Oracle), `doctor.ts` (8 environment
  checks), `cli.test.ts` (15 tests).
- `04_source/scripts/provider-contract.mjs` (new) — npm entry (build,
  then run the built CLI).
- `04_source/package.json` — added `test:cli`, `contract:run`,
  `contract:mutations`, `contract:compare`, `verify:report`, `doctor`.
  `contract:mutations` now routes through the CLI (ADR-013).
- `04_source/README.md` — CLI command docs.
- `00_control/DECISIONS.md` — new ADR-013 (`contract:mutations` via CLI)
  and ADR-014 (run-report shape). Purely additive; no prior ADR touched.
- `07_evidence/t009/` (new, 10 files) — `CLI.md` (command docs),
  `T009_REPORT.md`, `build-sample-report.mjs` + synthetic sample report
  (`sample-run-report.json` / `.md`), and the acceptance live reports
  (`run.json` / `run.md`, `before.json`, `mutations.json` / `mutations.md`).

## COMMANDS

See `03_tasks/handoffs/P040-T009/commands.txt` (final acceptance sweep)
and `stdout.log` / `stderr.log`. All from `04_source/` unless noted:
`npm run typecheck`, `npm run build`, `npm run test:cli`,
`npm run doctor`, `npm run contract:run -- --suite core --out artifacts/run.json`,
`npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json`,
`npm run verify:report -- artifacts/run.json`,
`npm run contract:mutations -- --out artifacts/mutations.json`, `npm test`.

## EXIT_CODES

| Command | Exit |
|---|---|
| `git log --oneline -1` (base check: a4d3ef6) | 0 |
| `npm run typecheck` | 0 |
| `npm run build` | 0 |
| `npm run test:cli` | 0 — 35/35 |
| `npm run doctor` | 0 — 8/8 checks |
| `npm run contract:run -- --suite core --out artifacts/run.json` | 0 — 28 PASS, 0 violations, 2 NOT_APPLICABLE, status PASS; suite 64.1s (earlier runs 71.0s / 70.0s wall) |
| `npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json` | 0 — IDENTICAL |
| `npm run verify:report -- artifacts/run.json` | 0 — 6 checks PASS |
| `npm run contract:mutations -- --out artifacts/mutations.json` | 0 — 18/18 detected, clean FPR 0/30 |
| `npm test` | 0 — 408/408, 20 files |

## TEST_COUNTS

- Acceptance: **live core suite 28 PASS + 2 NOT_APPLICABLE, 0 violations**
  (30/30 fixtures judged, three real adapters, loopback only);
  **mutations 18/18 detected** with expected codes, clean FPR 0/30;
  **compare IDENTICAL** across two live runs; **verify-report PASS**.
- `test:cli`: **35/35** — report unit 20, CLI 15 (dispatch/exit codes,
  doctor stubbed + real, compare/verify over synthetic reports,
  mutations end-to-end, live `openai-node` subset 10/10 PASS).
- Full `npm test`: **408/408**, 20 files (338 T008 baseline + 70 new
  T009 tests; the count is doubled src+dist, a pre-existing quirk —
  T008's 338 was already 169×2).
- Live determinism: **three consecutive full live runs produced the
  identical runHash** `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c`;
  the synthetic sample report built from the frozen T008 verdicts has
  the same hash — live runs judge exactly the same as frozen captures.

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t009/T009_REPORT.md`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t009/CLI.md`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t009/run.json` (live run report, status PASS, runHash d975d0d5…)
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t009/run.md`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t009/before.json` (first live run, same runHash)
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t009/mutations.json` (18/18)
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t009/sample-run-report.json` (synthetic, from frozen T008 verdicts)
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/cli/`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/report/`
- `/home/hatch/workspace/projects/P040-providercontract/00_control/DECISIONS.md` (ADR-013, ADR-014)
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T009/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md`

## SHA256

- `04_source/src/report/report.ts`: `e0e6f9c697e816b251a3a9ff4d446dd25eae4b5c612d0cdf30d74b2fe7ef728f`
- `04_source/src/report/report.test.ts`: `1260fe60c6c6299f803edae4fc430d160c1330e7b2a323455465a29c0e3607a1`
- `04_source/src/cli/cli.ts`: `04dee4d70f04381a4d08d44d5dc3b5e50b76a82e671e90d1fafc187bf58d284b`
- `04_source/src/cli/cli.test.ts`: `33f4ff485491c1cc59bcb1a118ae1260616d59702b97ae3df374a47a3035c4bd`
- `04_source/src/cli/live-runner.ts`: `0199cb8d51a371c0ef793cb80a633a04098384ccde5d459aa75b78faae771592`
- `04_source/src/cli/doctor.ts`: `4136dd1e5bf0f8e554911bcbadf4a55c9b234905bd298be2a5822ee9ec9d48af`
- `04_source/package.json`: `3e4792f72f32c5eba254f5628e55466350f759e71d77872b3e95fbc8a27da2f9`
- `00_control/DECISIONS.md`: `e66e9f9eb5b43053eb3a0dfe7612c28a2b328a9633d17c7558ab5e0f51d70496`
- `07_evidence/t009/T009_REPORT.md`: `31bc0282ac74fc08001e1ea95bf2381f8fa86e7c471b75b8bd1b07b0b29e2adc`
- `07_evidence/t009/run.json`: `34cac21a7d59ba8ce08af18e356811e9e97aa25d0ae8c491afdfc6f1ec83abac`
- Full per-file hashes (21 files + diff.patch): `03_tasks/handoffs/P040-T009/SHA256SUMS`
- `03_tasks/handoffs/P040-T009/diff.patch` SHA-256: `77d7e2d1355999a4269fd52cb21cec252f92a22fe020719b5fb5806e32087608`

## KNOWN_LIMITATIONS

1. **Pre-existing `dist/` test duplication (not introduced here):**
   `npm test` runs every test file twice (src + compiled dist) — T008's
   338 was already 169×2; T009's 408 is 204×2. Fixing the vitest
   include/exclude belongs to T011, not T009.
2. **Full `npm test` takes ~150s** on this VM, dominated by the doubled
   LiteLLM adapter suites (~140s each leg). `test:cli` alone is ~8–18s.
3. **Full live `run` takes ~64–71s**, dominated by the LiteLLM leg (each
   of its 10 fixtures re-imports litellm, ~6s). Inside the §11.2 ≤120s
   budget, but with little headroom if the VM gets slower.
4. `compare` only accepts run reports (with a `results` array), not
   single-fixture reports.
5. The CLI `mutations` command judges frozen mutation fixtures (T008
   design); live mutation injection (re-running adapters with mutated
   transport) is out of scope.
6. **Bugs found and fixed in own code during this task:** `defaultPaths()`
   resolved one level too shallow from `dist/cli`; doctor's litellm check
   used `litellm.__version__`, which pinned litellm 1.112.1 does not
   expose (now a bare import); `verify-report` wrongly rejected mutation
   reports on duplicate base `fixture_id` (fixed via `mutation_id`
   identity, ADR-014); `test:cli`'s `beforeAll` ran `npm run build` with
   the 10s default hook timeout and timed out under parallel load (the
   script now builds first, the hook only asserts `dist/` exists).

## NEXT_TASK_READY

**Yes — T010 (React matrix UI) is unblocked and can proceed in its own
session.** Inputs ready: the `provider-contract.report/v1` run-report
shape (JSON + Markdown, see `07_evidence/t009/CLI.md` and the synthetic
sample report `07_evidence/t009/sample-run-report.json`, which the UI can
import without running the live suite), the CLI commands (`run` /
`mutations` / `compare` / `verify-report` / `doctor`), and the report
validator/comparator in `src/report/report.ts`. Notes for T010: do not
change Oracle comparison semantics or adapter wire mappings; the live
`run` takes ~64–71s (LiteLLM leg dominates) — the UI should run it
asynchronously and show progress, not block on a synchronous call.
