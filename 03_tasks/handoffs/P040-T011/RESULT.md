# P040-T011 — RESULT.md

- **TASK_ID:** P040-T011
- **STATUS:** PASS
- **BASE_COMMIT:** 20fad595bcce97617283f5333c90a22d74c10440
- **RESULT_COMMIT:** 7249efb (work commit on main; contains the 30 files in
  changed_files.txt. This file, SHA256SUMS, diff.patch and the PROGRESS.md
  T011 line were finalised in a second commit on main; see `git log --oneline -3`.
  RESULT.md cannot contain the hash of the commit that contains it, so
  RESULT_COMMIT is defined as the work commit.)
- **DATE (UTC):** 2026-12-04 ~10:18–10:40 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (30 files in the work commit; see changed_files.txt)

- `04_source/package.json` — 4 new npm scripts only: `lint`, `verify:offline`,
  `test:contract`, `test:e2e`. No dependency added or changed
  (`package-lock.json` untouched).
- `04_source/scripts/lint.mjs` (new) — real static check over 63 first-party
  files: eval/ts-suppression/wildcard-bind/external-URL/real-key-prefix/
  TODO-FIXME bans + `py_compile` on first-party Python.
- `04_source/scripts/verify-offline.mjs` (new) — full live suite under
  OS-level strace connect audit; checks run verdict + runHash, loopback-only
  connects, 0 external-hostname hits, no non-loopback listeners, suite ≤120s.
- `03_tasks/P040-T011-FIX-01.md` (new) — P3 fix card for the one
  privacy-scan finding (fake-key literal in T006 report prose).
- `07_evidence/metrics/t011-metrics.json` (new) — machine-readable gate numbers.
- `07_evidence/t011/T011_REPORT.md` (new) — full verification report.
- `07_evidence/runtime_logs/` (21 files) — environment, per-gate raw logs,
  3 timing-run logs, `verify-offline.json` + strace/run logs.
- `07_evidence/screenshots/` (3 PNGs, visually checked) — desktop matrix,
  desktop Mutation Lab (DETECTED), narrow adapter cards.

No spec file, frozen golden, fixture, oracle, adapter, or real user file
was modified. `07_evidence/s0/` was restored to HEAD after the S0
regression re-run (see decisions.md D-T011-4).

## COMMANDS

See `03_tasks/handoffs/P040-T011/commands.txt` and `stdout.log` /
`stderr.log`. All from `04_source/` unless noted. Acceptance commands:
`npm run lint`, `npm run typecheck`, `npm run test`,
`npm run test:contract`, `npm run test:e2e`, `npm run verify:offline`,
`npm run verify:determinism -- --runs 100`, `npm run build`.
Regressions: `npm run verify:s0`, `npm run contract:mutations`,
`npm run verify:report`, `npm run contract:compare`,
`python3 -m pytest adapters/litellm-python/tests -q`
(after `python3 -m pip install --break-system-packages pytest`).

## EXIT_CODES

| Command | Exit |
|---|---|
| `git log --oneline -1` (base check: 20fad59) | 0 |
| `npm run lint` (final) | 0 — 63 files, 0 violations |
| `npm run lint` (first run, before rule refinements) | 1 — 10 false positives in the new script itself; rules refined, see decisions.md D-T011-2 |
| `npm run typecheck` | 0 |
| `npm run test` | 0 — 204/204, 10 files, wall 94s |
| `npm run test:contract` | 0 — 9/9, 3 files |
| `npm run test:e2e` | 0 — 12/12 Playwright |
| `npm run verify:offline` | 0 — live run PASS, 0 external |
| `npm run contract:run` (timing runs 1–3) | 0, 0, 0 |
| `npm run verify:determinism -- --runs 100` | 0 — 100/100 identical |
| `npm run contract:mutations` | 0 — 18/18, FPR 0/30 |
| `npm run verify:report` | 0 — PASS |
| `npm run contract:compare` | 0 — IDENTICAL |
| `npm run build` | 0 — tsc + vite, dist-web JS 385.62 kB |
| `npm run verify:s0` (regression) | 0 — S0 PASS 3/3 |
| `python3 -m pytest adapters/litellm-python/tests -q` (venv python, first attempt) | 1 — `No module named pytest` (environment gap, D-T011-6) |
| `python3 -m pip install --break-system-packages pytest` | 0 — pytest 9.2.0 |
| `python3 -m pytest adapters/litellm-python/tests -q` (system python) | 0 — 19/19 |
| privacy-scan helper (`/tmp/t011-privacy-scan.mjs`) | 0 (helper exits 0; printed verdict FAIL on strict literal count — 1 fake-placeholder hit, 0 real credentials; FIX-01) |
| screenshots helper (attempt 1 / attempt 2) | 1 / 0 (attempt 1: ESM resolve + session SIGTERM, D-T011-7) |

Full table: `03_tasks/handoffs/P040-T011/exit_codes.txt`.

## TEST_COUNTS

- **Full suite `npm test`: 204/204, 10 files** (baseline 204, ADR-016), wall 94s.
- **`test:contract`: 9/9, 3 files** — oracle 5, mutations 3, determinism 1
  (100 in-process Oracle runs identical).
- **`test:e2e`: 12/12 Playwright** (matrix, legend, detail, json_object note,
  N/A never PASS, import valid/invalid, export JSON+Markdown, Mutation Lab
  Inject/Re-run DETECTED + Re-run all 18/18, failure detail, narrow cards).
- **Live 30-fixture suite: 28 PASS / 0 violations / 2 NOT_APPLICABLE** in all
  4 live runs (offline run + 3 timing runs), runHash
  `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c`
  (matches baseline) every time.
- **Mutations: 18/18 detected** with expected finding codes; **clean FPR 0/30**.
- **Determinism (cross-process): 100/100 identical**,
  `cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b`
  (matches baseline).
- **Python LiteLLM adapter tests: 19/19** (97.24s).
- **S0 regression: 3/3** adapters captured+parsed.

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t011/T011_REPORT.md`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/metrics/t011-metrics.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/runtime_logs/` (21 files incl. `verify-offline.json`, `verify-offline-strace.log`, `verify-offline-run.log`, per-gate `t011-*.log`)
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/screenshots/t011-desktop-matrix.png`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/screenshots/t011-desktop-mutation-lab.png`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/screenshots/t011-narrow-matrix.png`
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/P040-T011-FIX-01.md`
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T011/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md` (T011 line)

## SHA256

- `04_source/scripts/lint.mjs`: see `03_tasks/handoffs/P040-T011/SHA256SUMS`
- `04_source/scripts/verify-offline.mjs`: see SHA256SUMS
- `04_source/package.json`: see SHA256SUMS
- `07_evidence/t011/T011_REPORT.md`: see SHA256SUMS
- `07_evidence/metrics/t011-metrics.json`: see SHA256SUMS
- `07_evidence/screenshots/t011-desktop-matrix.png`: `c11290e9cf498479d2935c52f3da9ed49b0198aa1df0d40f3cf8bffb8fad3606` (identical bytes to T010's desktop shot — same bundled data, freshly re-screenshotted)
- `07_evidence/screenshots/t011-desktop-mutation-lab.png`: `82a8d9c7887820f7cd603573245ef38a15e9eea7223186acfa686a9e70e4188e`
- `07_evidence/screenshots/t011-narrow-matrix.png`: `6ec4c10d6f57ba267af28d12ab1d289f64a16ad1bec53d6e06e7cc0f5bc1bd44`
- Full per-file hashes: `03_tasks/handoffs/P040-T011/SHA256SUMS` (verify with `sha256sum -c`)
- `03_tasks/handoffs/P040-T011/diff.patch` SHA-256: see SHA256SUMS

## KNOWN_LIMITATIONS

1. **Lint v1 failed before it passed** (10 false positives, all in the new
   script itself or legitimate code; rules refined with documented reasons,
   D-T011-2). Final run 0 violations; no gate threshold was touched.
2. **Per-run wall-clock times for the 3 timing runs were lost** (`bc`
   absent on this VM); reported timings are the CLI's own suite durations
   (62.6 / 67.6 / 64.7s; median 64.7, max 67.6, P95 67.6 nearest-rank).
3. **Full `npm test` is dominated by the LiteLLM leg** (92.5s of 93.19s
   vitest time, ~6s per fixture); suite still finished in 94s.
4. **Screenshots show the bundled T009 sample report** (UI bundles data at
   build time, ADR-015 / T010 limitation 2); fresh live runs are proven by
   the identical runHash in the CLI reports.
5. **Privacy scan: 1 fake-placeholder literal hit** in pre-existing
   `07_evidence/t006/T006_REPORT.md:10`; 0 real credentials. Fix card
   P040-T011-FIX-01 (P3, for T013); file not edited in T011.
6. **pytest had to be reinstalled** (reboot-fragile, briefed): no pytest
   module on either Python until `pip install --break-system-packages pytest`
   (9.2.0); then 19/19.
7. **A loopback listener on 127.0.0.1:8322 (Copilot bridge)** was observed
   before the offline run; loopback-only, unrelated to P040, recorded in
   `verify-offline.json`.

## NEXT_TASK_READY

Yes — T012 (independent read-only code review) can start from RESULT_COMMIT.
One open item for T013, not a T012 blocker: P040-T011-FIX-01 (P3, redact the
fake-key literal from the T006 report prose and re-run the privacy scan).
No P0/P1/P2 findings. No gate failed; no fixture, oracle, or golden was
touched; no gate was weakened.
