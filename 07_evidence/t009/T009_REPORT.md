# P040-T009 — CLI / JSON / Markdown / Compare — report

- **TASK_ID:** P040-T009
- **STATUS:** PASS
- **DATE (UTC):** 2026-12-04 ~08:45–10:00 GMT
- **BASE_COMMIT:** `a4d3ef6` (T008 handoff)
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## What was built

- `04_source/src/report/report.ts` — `provider-contract.report/v1` run
  reports (a run report wraps the frozen per-fixture reports), JSON +
  Markdown rendering, `verify-report` validation (structure, summary
  counts, overall status, determinism `runHash`, `selfHash`, credential-
  header scan), and `compare` structural diff.
- `04_source/src/cli/` — `doctor`, `run`, `mutations`, `compare`,
  `verify-report` (plus `main.ts` entry and `live-runner.ts`).
  `run` executes the **live** core suite: the 30 clean fixtures through
  the real adapters against the loopback Mock Provider, judged by the
  T008 Oracle — not a replay of frozen captures.
- `04_source/scripts/provider-contract.mjs` — npm entry (build, then run
  the built CLI); new npm scripts `test:cli`, `contract:run`,
  `contract:mutations`, `contract:compare`, `verify:report`, `doctor`.
- `04_source/src/report/report.test.ts` + `src/cli/cli.test.ts` — 35 tests.
- `07_evidence/t009/` — `CLI.md` (command docs), `build-sample-report.mjs`
  + synthetic sample report, and the acceptance run/mutation reports.
- `00_control/DECISIONS.md` — ADR-013 (`contract:mutations` routes through
  the CLI) and ADR-014 (run-report shape).

## Acceptance (all exit 0)

| Command | Result |
|---|---|
| `npm run test:cli` | 35/35 PASS |
| `npm run contract:run -- --suite core --out artifacts/run.json` | 28 PASS, 0 violations, 2 NOT_APPLICABLE, status PASS, exit 0; suite 71.0s (wall 70.0s second run) — inside the §11.2 ≤ 120s budget |
| `npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json` | IDENTICAL, exit 0 |
| `npm run verify:report -- artifacts/run.json` | PASS (6 checks), exit 0 |
| `npm run doctor` (extra) | 8/8 PASS, exit 0 |
| `npm run contract:mutations -- --out artifacts/mutations.json` | 18/18 detected, clean FPR 0/30, exit 0 |
| `npm test` (full regression) | 408/408 PASS, 20 files, exit 0 |

## Live determinism (strongest evidence)

- Two consecutive full live runs produced the **identical** runHash
  `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c`.
- The synthetic sample report built from the **frozen T008 verdicts**
  has the same runHash — live adapter runs judge exactly the same as
  the frozen captures.

## Bugs found and fixed during this task (own code)

1. `defaultPaths()` resolved one level too shallow from `dist/cli`
   (source dir computed as `dist/` instead of `04_source/`).
2. Doctor's litellm check used `litellm.__version__`, which the pinned
   litellm 1.112.1 does not expose (lazy `__getattr__` raises
   `AttributeError`); the check is now a bare import.
3. `verify-report` rejected mutation reports: several mutants share one
   base `fixture_id`, so entry identity for mutations is now
   `mutation_id` (ADR-014); `compare` keys on the same.
4. `test:cli`'s `beforeAll` ran `npm run build` with the 10s default
   hook timeout and timed out under full-suite parallel load; the script
   now builds first and the hook only asserts `dist/` exists.

## Known limitations

1. **Pre-existing `dist/` test duplication (not introduced here):**
   `npm test` runs every test file twice (src + compiled dist) — T008's
   338 was already 169×2. T009's 408 is 204×2. Fixing the vitest
   include/exclude belongs to T011, not T009.
2. **Full `npm test` takes ~150s** on this VM, dominated by the doubled
   LiteLLM adapter suites (~140s each leg). `test:cli` alone is ~18s.
3. **Full live `run` takes ~71s**, dominated by the LiteLLM leg (each of
   its 10 fixtures re-imports litellm, ~6s). Inside the 120s budget, but
   with little headroom if the VM gets slower.
4. `compare` only accepts run reports (with a `results` array), not
   single-fixture reports.
5. The CLI `mutations` command judges frozen mutation fixtures (T008
   design); live mutation injection (re-running adapters with mutated
   transport) is out of scope.
