# P040-T011 — TASK.md (task as assigned)

- **TASK_ID:** P040-T011
- **Title:** 集成、E2E、离线与性能验证 (6h)
- **Project:** P040 ProviderContract — offline cross-provider structured-output
  contract testing. SPEC 1.0.0 FROZEN.
- **Workdir (absolute):** `/home/hatch/workspace/projects/P040-providercontract/`
- **Base commit:** verify with `git log --oneline -1` before starting
  (expected T010 handoff `20fad59`; actual HEAD recorded in BASE_COMMIT.txt).
- **Spec (read in full first):** `01_project_book/PROJECT_BOOK.md`
  (§11 verification metrics are the gates) and
  `02_implementation_plan/IMPLEMENTATION_PLAN.md` (plan §5 task card
  P040-T011 is the authoritative brief; §8 is the test strategy).
- **Prior handoffs (read):** `03_tasks/handoffs/P040-T001/RESULT.md` through
  `.../P040-T010/RESULT.md`. Frozen types/fixtures/goldens: `04_source/src/core/`,
  `05_tests/fixtures/clean/` (30), `05_tests/fixtures/mutations/` (18),
  `05_tests/golden/`.
- **Decisions:** `00_control/DECISIONS.md` (ADR-001–016 — read before working).
- **Progress log:** `PROGRESS.md` — update the T011 line when done.

## Job (T011 only — do NOT start T012 or any other task)

1. On the CLEAN merged tree (T001–T010), run the full automated gate and
   produce evidence under `07_evidence/runtime_logs/`,
   `07_evidence/screenshots/`, `07_evidence/metrics/`: raw stdout/stderr,
   exit codes, run environment, external-connection audit, test counts,
   P95/max timings, screenshots.
2. Verify: offline (all runtime requests loopback-only, 0 external), local
   ports only (127.0.0.1), determinism (Oracle 100/100 identical SHA),
   performance (the 30-fixture live suite ≤120s — measure the live
   `contract:run` 3 times, record median + max; also measure and report the
   full `npm test` wall time honestly even if it exceeds 120s — the ≤120s
   gate applies to the 30-fixture suite, book §11), and privacy (scan
   artifacts/logs/reports for credential values — must be 0).
3. Missing scripts: if `lint`, `verify:offline`, `test:contract`, or
   `test:e2e` npm scripts do not exist yet, implement them minimally and
   correctly (lint = static check over the TS/Python source;
   verify:offline = network audit during a full live run; test:contract =
   the T008 contract tests; test:e2e = the Playwright UI suite). Do not
   fake a script that does nothing.
4. If anything fails, create a separate fix card per failure type in
   `03_tasks/` (do NOT fix silently inside this task, do NOT weaken a
   gate, do NOT enter freeze). A failing gate is a finding, not a reason
   to edit oracles or delete fixtures.

## Baselines (do not re-derive)

- `npm test` baseline is **204 tests** (ADR-016: vitest.config.ts excludes
  dist/ and tests-e2e/ — the earlier 408 was double-counting).
- Live `contract:run` baseline: 28 PASS / 0 violations / 2 NOT_APPLICABLE,
  runHash `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c`,
  wall 64–75s.
- Oracle determinism baseline hash:
  `cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b` (100/100).
- Mutation baseline: 18/18 detected, clean FPR 0/30.

## Hard constraints

- Do NOT modify spec files, frozen golden oracles, fixtures, or any real
  user file. Problems go to fix cards, not silent edits.
- No real model / real API key / real egress (beyond package-source
  installs) / private monkeypatch / unpublished internal API / modifying
  third-party SDK source. Fake key only. Loopback only.
- VM memory is TIGHT (~150 MB free): run steps serially. Bare `python`
  does not exist on this VM — use `python3` / venv python if Python is
  needed. pytest is reboot-fragile: after any VM reboot, re-run
  `python3 -m pip install --break-system-packages pytest` before pytest
  commands.
- ABSOLUTE paths only.

## Acceptance (all must exit 0 for PASS)

- `npm run lint`
- `npm run typecheck`
- `npm run test`
- `npm run test:contract`
- `npm run test:e2e`
- `npm run verify:offline`
- `npm run verify:determinism -- --runs 100`
- `npm run build`

## Deliverables

Handoff dir `03_tasks/handoffs/P040-T011/` with TASK.md, BASE_COMMIT.txt,
changed_files.txt, diff.patch, commands.txt, stdout.log, stderr.log,
exit_codes.txt, SHA256SUMS, decisions.md, RESULT.md (RESULT.md must carry:
TASK_ID, STATUS, BASE_COMMIT, RESULT_COMMIT, CHANGED_FILES, COMMANDS,
EXIT_CODES, TEST_COUNTS, EVIDENCE_PATHS, SHA256, KNOWN_LIMITATIONS,
NEXT_TASK_READY). Commit work in the workdir repo; report the
RESULT_COMMIT hash. Update PROGRESS.md T011 line.
