# P040-T012 — Independent read-only code review — RESULT

- **TASK_ID:** P040-T012
- **STATUS:** REVIEW PASS — 0 P0, 0 P1; 4 P2 (F-01–F-04) and 8 P3 (F-05–F-12) open for T013/T014
- **BASE_COMMIT:** 757eb04
- **RESULT_COMMIT:** 8c9c1a7 (work commit; this handoff paperwork commit is the HEAD on top of it)
- **DATE (UTC):** 2026-12-04

## Verdict

**FINAL_VERDICT: PASS** (plan §5 P040-T012 completion definition: 0 unclosed P0/P1).
All headline claims re-verified independently. `npm run verify:release` exits **1**
on the review commit — by design of the fail-closed check: the 3 failing checks
are T014 deliverables (release manifest, SHA256SUMS, SBOM) that do not exist yet;
the 8 checks that can pass today all pass. T014 must produce them and re-run to
exit 0 before freezing.

## CHANGED_FILES

See `changed_files.txt` (25 files): the review index + 2 packs + review report,
the T012 handoff (16 files), `04_source/scripts/verify-release.mjs` (new),
`04_source/package.json` (one script line), `PROGRESS.md` (T012 line).
No source or fixture file was modified. The 3 pre-existing dirty
`07_evidence/runtime_logs/verify-offline.*` files were NOT committed.

## COMMANDS

See `commands.txt`. Main gates (all from `04_source/` unless noted):

- `npm run lint` / `typecheck` / `test:fixtures` / `test:contract` / `doctor`
- `npm run contract:mutations` / `verify:determinism -- --runs 100`
- `npm run contract:run -- --suite core` (fresh live run → `t012-live-run.json`)
- `npm run verify:report` + `npm run contract:compare -- --before artifacts/before.json --after <fresh run>`
- `python3 -m pytest adapters/litellm-python/tests -q`
- `npm run verify:offline` / `npm test` / `npm run test:e2e`
- `npm run verify:release` (implemented by T012; exit 1, 8 pass / 3 fail)

## EXIT_CODES

See `exit_codes.txt`. All gates exit 0 except `verify:release` (1, by design) and
two reviewer-invocation errors (first `contract:run` without `--suite core`, and
one `contract:compare` in npm-flag form without `--`; both re-run correctly,
exit 0 — see `stdout.log` end).

## TEST_COUNTS (independently re-run by the reviewer)

| Suite | Result |
|---|---|
| lint | 0 violations (63 files) |
| typecheck | 0 |
| test:fixtures | 25/25 |
| test:contract | 9/9 |
| contract:mutations | 18/18 detected, expected codes; clean FPR 0/30 |
| verify:determinism --runs 100 | 100/100 identical, hash `cd482cbf…5da4b` |
| contract:run (live, --suite core) | 28 PASS / 2 NOT_APPLICABLE / 0 violations, status PASS, 64.9s; runHash `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c` (exact match) |
| verify:report (fresh run) | PASS |
| contract:compare (fresh vs T009 before) | IDENTICAL |
| doctor | 8/8 |
| pytest litellm-python | 19/19 (103.0s) |
| verify:offline | PASS; strace 14 connects all `127.0.0.1`; 0 external; 104.9s |
| npm test (vitest full) | 204/204 |
| test:e2e (Playwright) | 12/12 |
| verify:release | exit 1 — 8 PASS / 3 FAIL (manifest, SHA256SUMS, SBOM absent — T014) |

## FINDINGS (graded; full text + reproductions in `06_reviews/independent-review/REVIEW_REPORT.md`)

- **P0: 0. P1: 0.**
- **P2 (4):** F-01 lint `no-external-url` rule vacuous for TS/JS (comment-stripper eats `//` in URLs); F-02 Oracle false-pass on success wire + adapter REFUSAL error (claim-consistency layer one-directional); F-03 `verify:release` fails on absent T014 artifacts; F-04 Vercel `strict:true` drop invisible in run reports (book §3.3 tension with ADR-007).
- **P3 (8):** F-05 FIX-01 still open (fake-key literal in T006 report prose); F-06 duplicate `TOOL_NOT_FORCED` codes; F-07 substring loopback checks accept lookalike hosts; F-08 stale `s0_runner.py` docstring; F-09 `verify:offline` rewrites committed evidence files on every run; F-10 UI hardcodes "Adapters 3/3" / "Mutation catalogue 18/18"; F-11 `deepEqual(undefined, null)` is true; F-12 LiteLLM runner hardcodes `response_status: 200`.

## EVIDENCE_PATHS

- `06_reviews/REVIEW_INDEX.md` (329 files, bytes + SHA-256 + status)
- `06_reviews/REVIEW_PACK_01.md` (76 files, full text from review commit)
- `06_reviews/REVIEW_PACK_02.md` (63 files, full text from review commit)
- `06_reviews/independent-review/REVIEW_REPORT.md`
- `03_tasks/handoffs/P040-T012/` — `gates.log`, `gates2.log`, `stdout.log`,
  `stderr.log`, `t012-live-run.json` / `.md`, `probe.mjs` (F-02/F-11 repro),
  `gen-packs.py`, `verify-release.stdout.txt` / `.stderr.txt` / `.exit.txt`
- `04_source/scripts/verify-release.mjs`

## SHA256

See `SHA256SUMS` (hashes of every changed file; `diff.patch` included).

## KNOWN_LIMITATIONS

- L-1: `verify:s0` not re-run independently (S0 read in full; same live paths audited by `verify:offline` strace).
- L-2: fixture/golden JSONs validated programmatically + targeted full reads, not line-by-line (full text in REVIEW_PACK_01.md).
- L-3: PNG screenshots and `.docx` files not opened/diffed (binary).
- L-4: T001–T010 handoff archives spot-checked only; headline claims re-proven by re-running the gates.
- L-5: no clean-room `npm ci` reinstall performed.
- The `verify:release` SBOM check for the name `ai` is substring-weak (would match e.g. `ai-something`); acceptable for a presence check, noted for T014.

## NEXT_TASK_READY

Yes — T013 (fix round) can start from RESULT_COMMIT. Its inputs: F-01–F-12
above (F-01, F-02, F-04, F-05, F-07, F-08, F-09, F-10, F-12 are code/doc fixes;
F-03 and the F-09 tree-cleanliness aspect are T014's). T014 must produce
`08_release/RELEASE_MANIFEST.json`, `SHA256SUMS`, and `sbom.json`, then re-run
`npm run verify:release` to exit 0. The 3 dirty `verify-offline` logs are
pre-existing and uncommitted; T013/T014 should decide whether to git-ignore
them or move them to `artifacts/` (F-09).
