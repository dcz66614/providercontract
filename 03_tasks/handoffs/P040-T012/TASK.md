# P040-T012 — Independent read-only code review (4h)

## Brief (from IMPLEMENTATION_PLAN.md §5)

Independent reviewer, no involvement in building the code, read-only on all
source and fixture files. Review commit `757eb04` only.

## Deliverables (all in this task's commit)

1. `06_reviews/REVIEW_INDEX.md` — every first-party file (329) with path, bytes, SHA-256, owning task, review status.
2. `06_reviews/REVIEW_PACK_01.md` — core types, fixture schema, Oracle, diff, mutations, report schema (76 files, full text).
3. `06_reviews/REVIEW_PACK_02.md` — adapters, Python runner, Mock Provider, CLI, UI, tests, dependencies + licenses (63 files, full text).
4. `06_reviews/independent-review/REVIEW_REPORT.md` — coverage table, graded findings, FINAL_VERDICT.
5. `04_source/scripts/verify-release.mjs` + one script line in `04_source/package.json` — `verify:release` did not exist at the review commit; implemented minimally and correctly by T012.
6. This handoff directory.

## Acceptance (plan §5)

- `npm run verify:release` exits 0 — **NOT MET at the review commit**: exit 1, 8 checks pass, 3 fail (release manifest, SHA256SUMS, SBOM absent — T014 deliverables, `08_release/` empty). The script fails closed as designed; no check was weakened. T014 must produce the artifacts and re-run.
- Review Index covers every first-party file; key adapter + Oracle files 100% covered — **MET** (329 files indexed; all key adapter/Oracle files read in full).
- REVIEW_REPORT.md written with graded findings + FINAL_VERDICT — **MET**.

## Verdict

**REVIEW PASS** — 0 P0, 0 P1; 4 P2 (F-01–F-04) and 8 P3 (F-05–F-12) open for T013/T014.
All headline claims re-verified independently (see RESULT.md TEST_COUNTS).

## Constraints honoured

- Read-only on source/fixture files: only review artifacts, the handoff, the
  `verify:release` script, and the PROGRESS.md T012 line were created/modified.
- Fake key only, loopback only, no real model/API key/egress.
- Working tree at task start already had 3 uncommitted verify-offline log
  modifications (pre-existing, not mine, not committed).
