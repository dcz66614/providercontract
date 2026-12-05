# P040-T011 — decisions.md (decisions taken inside this task)

## D-T011-1 — The four missing scripts are real checks, not stubs

`lint`, `verify:offline`, `test:contract`, `test:e2e` did not exist.
All four were implemented (see `07_evidence/t011/T011_REPORT.md` §1 for
the design). In particular `verify:offline` runs the full live suite
under OS-level strace and fails loudly if strace is unavailable — no
fetch-log-only fallback for a T011 gate — and `lint` is a purpose-built
static checker (no ESLint dependency exists in the locked toolchain).

## D-T011-2 — Lint rule refinements after the first lint run failed

The first `npm run lint` run reported 10 violations. All 10 were
false positives in the new T011 script itself or in legitimate code:

- The lint script's own rule definitions contain the forbidden patterns
  as string literals (self-referential). Fix: exclude `scripts/lint.mjs`
  from the pattern scan, documented in its header — the literals
  describe the rules, they do not evaluate, bind, or leak anything.
- `scripts/verify-offline.mjs` compares a host against `"0.0.0.0"` to
  *detect* wildcard binds. Fix: the wildcard-bind rule now matches only
  at actual bind sites (`listen(…`, `host: …`, `bind(…`).
- `adapters/litellm-python/tests/test_runner.py:597` uses
  `https://api.example.com` as a test input asserting the runner
  *refuses* a non-loopback endpoint. Fix: RFC 2606 `example.com/org/net`
  domains are allowed (non-routable documentation domains).

The refinements touch only the new script's own matching, not product
code and not any gate threshold: every ban (eval, ts-suppression,
wildcard binds, external URLs in code, real-key prefixes, TODO/FIXME,
py_compile) still fires on a real violation. Final lint run: 0 violations
over 63 first-party files.

## D-T011-3 — Privacy-scan finding is a fix card, not a silent edit

The privacy scan found 1 occurrence of the fixed fake-key literal in
`07_evidence/t006/T006_REPORT.md:10` (pre-existing T006 report prose)
and 0 real credentials anywhere in 69 scanned files. The value is the
project's sanctioned fake placeholder, not a credential, so nothing is
compromised — but the strict literal count is 1, not 0. Per the brief,
the file was NOT edited in T011; fix card `03_tasks/P040-T011-FIX-01.md`
(P3, for T013) requires redacting the literal and re-running the scan.

## D-T011-4 — S0 evidence restored after the regression re-run

The `verify:s0` regression re-run rewrote `07_evidence/s0/*` (only
timestamps and ephemeral mock ports changed; verdicts identical). T011
restored that directory to HEAD with `git checkout -- 07_evidence/s0/`:
a verification task must not rewrite a prior task's committed evidence.
The re-run verdict (S0 PASS 3/3) is preserved in
`07_evidence/runtime_logs/t011-verify-s0.log`.

## D-T011-5 — Timing measurement method

The 3-run timing loop used `bc` for wall-clock arithmetic; `bc` does
not exist on this VM, so per-run wall times were lost. The reported
timings are the CLI's own suite durations (`durationMs` in each run
report: 62.6 / 67.6 / 64.7s, median 64.7, max 67.6, P95 67.6 nearest-rank).
The strace'd `verify:offline` run (90.9s internal / 104.0s wall) is
reported separately and is not part of the 3-run set.

## D-T011-6 — pytest reinstall (briefed reboot-fragility)

No pytest module existed on system Python or the venv Python, so the
venv `pytest` invocation failed first (`No module named pytest`, exit 1).
Per the T011 brief, `python3 -m pip install --break-system-packages pytest`
(pytest 9.2.0, package-source install) was run, then the T006 regression
passed 19/19. The failed first attempt is recorded in exit_codes.txt;
it is an environment gap, not a product failure.

## D-T011-7 — Screenshot attempt 1 failed on session mechanics

The first screenshot attempt died: the `setsid … &` backgrounding was
applied to the whole `cd && …` list (shell `&` precedence), so the main
shell stayed in `/home/hatch` and the tee paths missed, and a later
`pkill -f "vite …"` matched the exec session's own command line and
SIGTERM'd it. Retried with the server started inside a parenthesised
subshell and killed by pid (`lsof -ti:5173`); all 3 screenshots then
succeeded and were visually checked.
