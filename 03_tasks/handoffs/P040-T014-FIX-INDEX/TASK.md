# P040-T014-FIX-INDEX — TASK

- **TASK_ID:** P040-T014-FIX-INDEX
- **STATUS:** RUNNING
- **BASE_COMMIT:** da82c3d (HEAD at dispatch); indexed commit cc1fc95 (current freeze)
- **DATE (UTC):** 2026-12-04
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## Defect (found by the parent, 2026-12-04 ~11:52–11:55 GMT)

`06_reviews/REVIEW_INDEX.md` (+ `08_release/review/` copy) and
`REVIEW_PACK_01/02.md` were generated from `git show 757eb04:` (the T011
commit T012 reviewed). The freeze is cc1fc95. Parent check: **26 of 331
indexed rows mismatch the freeze** (hash and/or size) — 18 source files
changed by T013's fixes, `00_control/DECISIONS.md` (ADR-017–020),
`03_tasks/P040-T011-FIX-01.md` (CLOSED), and 6 evidence files. The index
header still says "Review commit: 757eb04". This is the P038 R1 P1-R1-01
pattern; R1 is STOPPED until fixed.

## Fix (narrow scope — index/pack regeneration + re-freeze only; no source changes)

1. Regenerate REVIEW_INDEX.md + REVIEW_PACK_01/02.md from the freeze tree
   cc1fc95 (`gen_index.py` in this dir; adapted from T012's gen-packs.py).
   Every row re-hashed + re-sized from cc1fc95. The three generated
   artifacts themselves are excluded from the hashed table (a file cannot
   carry its own hash against a commit containing it — T012 avoided this
   implicitly by generating before they were tracked; FIX-INDEX excludes
   them explicitly and says so in the header).
2. Appendix honestly records that the 18 T013-changed source files were
   re-reviewed in T013 (RESULT.md §4 + §8 FINAL_VERDICT: PASS) — T012
   is NOT presented as having read the T013 versions.
3. Re-verify with `verify-index.py`: 0 mismatches vs the new freeze
   (all rows); verify:release exit 0; full npm test 204/204;
   SHA256SUMS re-generated, sha256sum -c all OK.
4. Re-freeze: new commit F2 on main, parent = da82c3d, tree = cc1fc95's
   tree with only the 3 regenerated files replaced (377 files — verified
   by `git ls-tree` count and `git diff --name-only cc1fc95 F2` = the 3
   files). Repack source-release.zip with `git archive F2`.
5. Re-archive to Drive: update changed files in 08_release in place;
   rename old ZIP/manifest/SHA256SUMS SUPERSEDED-pre-r1-; verify every
   updated Drive file by MD5 + size from a fresh listing. Also update the
   06_reviews Drive copies if the review pack lives there.
6. Update PROGRESS.md with a FIX-INDEX section. Do not touch
   FACTORY_INDEX.md. Do not send R1.

## Working rules

- Absolute paths only.
- Judge execution-risk-check notice text by actual exit code/output.
- No new vulnerability research; no duplicate-check applies.
- Checkpoint progress to PROGRESS.md as sections finish.
