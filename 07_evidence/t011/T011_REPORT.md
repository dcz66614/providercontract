# P040-T011 — Integration, E2E, offline and performance verification

- **TASK_ID:** P040-T011
- **STATUS:** PASS (all 8 acceptance commands exit 0; 1 P3 fix card opened, see §7)
- **DATE (UTC):** 2026-12-04 ~10:18–10:40 GMT
- **BASE_COMMIT:** `20fad595bcce97617283f5333c90a22d74c10440` (T010 handoff, as expected)
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/` (all commands from `04_source/` unless noted)

## 1. What was added (the only code change)

Four npm scripts required by the T011 brief did not exist. All four were
implemented minimally and correctly — none is a no-op:

| Script | Implementation |
|---|---|
| `lint` | `scripts/lint.mjs` — static check over 63 first-party files (TS/JS/MJS + 4 Python): bans `eval`/`new Function`, `@ts-ignore`/`@ts-nocheck`, wildcard binds at bind sites, non-loopback URL literals in code, real-key prefixes, `TODO`/`FIXME`, and runs `python3 -m py_compile` on first-party Python. Comments/docstrings are stripped before matching, so the LiteLLM docstring explaining litellm's synthesised fake `api.openai.com` response and the audit allowlists do not trip it; RFC 2606 `example.*` domains are allowed (the one occurrence is a test input asserting the runner *refuses* a non-loopback endpoint). The lint script itself is excluded from the pattern scan — its rule definitions are string literals describing the patterns — documented in its header. |
| `verify:offline` | `scripts/verify-offline.mjs` — runs the full live 30-fixture suite under `strace -f -e trace=connect` (OS-level, like `verify:s0`), then checks: run exit 0 + status PASS + 28/2/0 + frozen runHash; every strace connect target loopback; 0 external-hostname hits in run log/report/strace log; no non-loopback listener in `ss -tln` before/after; suite ≤120s. No fetch-log-only fallback — if strace is unavailable it fails loudly. Writes `07_evidence/runtime_logs/verify-offline.json` + strace/run logs. |
| `test:contract` | `vitest run --root .. 05_tests/contract` — the T008 contract tests (oracle, mutations, determinism), the same invocation `test:oracle` already used for its second half. |
| `test:e2e` | `playwright test` — the T010 Playwright UI suite (alias of `test:ui`). |

`package.json` only gains these four script lines; no dependency was added
or changed (`package-lock.json` untouched).

## 2. Gate results (all exit 0)

| Command | Exit | Result |
|---|---|---|
| `npm run lint` | 0 | PASS — 63 first-party files, 0 violations |
| `npm run typecheck` | 0 | PASS |
| `npm run test` | 0 | **204/204, 10 files**, wall 94s (vitest 93.19s) |
| `npm run test:contract` | 0 | **9/9, 3 files** (oracle 5, mutations 3, determinism 1), 1.62s |
| `npm run test:e2e` | 0 | **12/12 Playwright**, wall 18s (16.4s), Chromium 159.0.8154.6 |
| `npm run verify:offline` | 0 | PASS — live run 28 PASS / 2 N/A / 0 violations, runHash matches baseline; strace 14 connects, all `127.0.0.1`; external-hostname hits 0; no non-loopback listeners |
| `npm run verify:determinism -- --runs 100` | 0 | **100/100 identical**, hash `cd482cbf…5da4b` (matches baseline) |
| `npm run build` | 0 | PASS — tsc + vite, dist-web JS 385.62 kB |

## 3. Contract numbers (book §11)

- **Clean fixtures: 30/30** — 28 PASS + 2 NOT_APPLICABLE, 0 violations, in
  every live run (offline run + 3 timing runs, identical runHash each time).
- **Mutations: 18/18 detected** with expected finding codes
  (`npm run contract:mutations`, exit 0).
- **Clean false-positive rate: 0/30** (budget ≤1/30).
- **Determinism: 100/100** cross-process identical SHA-256
  (`cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b`).
- **External requests: 0** — OS-level strace audit of the full live run
  (14 connects, all `127.0.0.1`) + S0 re-run (7 connects, all loopback).
- **Report consistency: 100%** — `verify:report` PASS on the fresh run;
  `contract:compare` against T009 `before.json` IDENTICAL (same runHash).
- **Adapters: 3/3** — S0 regression re-run still S0 PASS.

## 4. Performance (book §11: 30-fixture suite ≤120s)

Three consecutive `contract:run` measurements (CLI suite duration):

| Run | Duration | Exit | runHash |
|---|---:|---|---|
| 1 | 62.6s | 0 | `d975d0d5…b96c` |
| 2 | 67.6s | 0 | `d975d0d5…b96c` |
| 3 | 64.7s | 0 | `d975d0d5…b96c` |

**Median 64.7s, max 67.6s, P95 (nearest-rank, n=3) 67.6s — within the
120s budget.** The strace'd `verify:offline` run took 90.9s internally /
104.0s wall (strace overhead); it is not part of the 3-run set. The full
`npm test` wall time was 94s — reported honestly; the ≤120s gate applies
to the 30-fixture suite per book §11, and the full suite also came in
under 120s this run.

## 5. Privacy scan

69 files scanned (`07_evidence/**`, `04_source/artifacts/**`,
`03_tasks/handoffs/P040-T011/**`, `04_source/test-results/**`):

- **Real-credential hits: 0** (no `sk-live` / `sk-proj-` / `sk-ant-`, no
  other secret literal).
- **Fake-placeholder literal hits: 1** — `07_evidence/t006/T006_REPORT.md:10`
  quotes the full fixed fake-key value in prose. The value is the
  project's sanctioned fake placeholder (never a real credential,
  loopback-only by design); it appears in no observation, run report,
  log, or capture. Recorded as a finding with fix card
  `03_tasks/P040-T011-FIX-01.md` (P3, redact the literal in T013);
  the file was **not** edited in this task.

## 6. Screenshots (fresh, visually checked)

- `07_evidence/screenshots/t011-desktop-matrix.png` (1280×800 viewport,
  full page) — 3×3 matrix, 6-status legend, cell detail with
  expected/actual + JSON path diff + Header diff + synthetic response +
  normalized result, Mutation Lab, run hash `d975d0d5…b96c`.
- `07_evidence/screenshots/t011-desktop-mutation-lab.png` — Inject +
  Re-run of `OPENAI-DROP-RESPONSE-FORMAT-01` → `CONTRACT_VIOLATION`,
  `PARAM_DROPPED — DETECTED ✓`.
- `07_evidence/screenshots/t011-narrow-matrix.png` (390×844 viewport) —
  adapter cards instead of the table (LiteLLM · Z.AI / Vercel · Anthropic /
  OpenAI JS).

## 7. Fix cards opened

- **P040-T011-FIX-01** (P3, OPEN for T013): redact the fake-key literal
  from `07_evidence/t006/T006_REPORT.md:10`. No other failures: no
  gate failed, no fixture/oracle/golden was touched, no gate weakened.

## 8. Regressions run (extra, all exit 0)

- `npm run verify:s0` — S0 PASS, 3/3 adapters captured+parsed, 7 strace
  connects all loopback, 0 external-hostname hits. (Its output files under
  `07_evidence/s0/` were restored to HEAD afterwards: the re-run only
  changed timestamps and ephemeral ports, and T011 must not rewrite
  T002's committed evidence; the re-run verdict is preserved in
  `07_evidence/runtime_logs/t011-verify-s0.log`.)
- `python3 -m pytest adapters/litellm-python/tests -q` — **19/19** in
  97.24s. pytest had to be reinstalled first
  (`python3 -m pip install --break-system-packages pytest`, pytest 9.2.0):
  no pytest module existed on either system Python or the venv Python
  after the VM reboot — the reboot-fragility the T011 brief warns about.
- `npm run contract:mutations` — 18/18, FPR 0/30 (also §3 above).
- `npm run verify:report` + `npm run contract:compare` — PASS / IDENTICAL.

## 9. Known limitations

1. **Lint v1 failed before it passed.** The first lint run reported 10
   violations, all in the new lint script itself (self-referential rule
   literals) and the audit script's wildcard-bind *detection* code, plus
   the legitimate `https://api.example.com` test input. The rules were
   refined with documented reasons (bind-site-only wildcard matching,
   RFC 2606 `example.*` allowance, lint-script self-exclusion) and the
   final run passes with 0 violations. The refinements touch only the new
   T011 script's own matching, not product code and not any gate's
   threshold — the bans (eval, ts-suppression, wildcard binds, external
   URLs in code, real-key prefixes, TODO/FIXME, py_compile) all still
   fire on real violations.
2. **Per-run wall-clock times for the 3 timing runs were not recorded:**
   the timing loop used `bc`, which does not exist on this VM, so the
   wall computation printed empty. The reported timings are the CLI's
   own suite durations (`durationMs` in each run report), which is the
   suite duration the gate measures; the three values are 62.6/67.6/64.7s.
3. **Full `npm test` is slow because the LiteLLM leg is slow:** the
   litellm adapter file alone took 92.5s of the 93.19s vitest duration
   (~6s per fixture, Python startup per fixture). Not a failure — the
   suite still finished in 94s — but it dominates every full-suite run.
4. **Screenshots show the bundled T009 sample report** (`pc-core-20261204-095829`),
   not a fresh T011 run: the UI bundles report data at build time
   (ADR-015 / T010 limitation 2). The fresh T011 live runs are proven by
   the identical runHash in the CLI reports, not by the screenshots.
5. **The dev server used for screenshots was started on 127.0.0.1:5173
   and killed afterwards** (pid via `lsof -ti:5173`); no listener remains.
   A pre-existing loopback listener on 127.0.0.1:8322 (Copilot bridge)
   was observed before the offline run and recorded in
   `verify-offline.json`; it is loopback-only and unrelated to P040.
