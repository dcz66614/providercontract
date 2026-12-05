# P040-FIX-R1 — TASK

- **TASK_ID:** P040-FIX-R1
- **STATUS:** IN PROGRESS (coordinator-executed; no subagent)
- **BASE_COMMIT:** e23e113 (paperwork HEAD at dispatch)
- **DATE (UTC):** 2026-12-04 ~18:47 GMT onwards
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`
- **INPUT:** GPT R1 FINAL_VERDICT: FAIL (P0 none, P1 x2, P2 x3) — full text in
  `~/workspace/P040_R1_VERDICT.md`. R1 freeze under review: commit `c660932`,
  ZIP 4,434,777 B, SHA-256
  `fb4af5482a319e1c011e5ccc148a05d54f5f041e0ba7ecdcf62a3326a8936a5a`, 377 files.
  Rounds used: 1 of 5. R2 goes to the SAME conversation
  `c/6b0c19b0-3c58-83ed-af81-fe0d34ea1c33`; the main chat sends it, NOT this task.

## Fixes (all six, per GPT's table)

- **FIX-R1-01 (P1):** `08_release/README.md`, `HOW_TO_REPRODUCE.md`,
  `logs/LOGS_INDEX.md` must all point at the NEW R2 final freeze identity
  (commit, bytes, SHA-256, REVIEW_INDEX hashed rows / tracked files).
  Correctly distinguish the T014 source freeze `cc1fc95` from the final
  freeze. Regenerate SHA256SUMS and re-verify.
- **FIX-R1-02 (P1):** restore the complete T014 handoff into the delivery
  package (RESULT.md, diff.patch, gates-t014.log, cleanroom.log,
  build-release.py, build-release.log + the other files). VERIFIED first:
  all files exist on disk (20 files at HEAD) and were merely not packaged
  — the ZIP is `git archive` of the freeze commit, and at `c660932` the
  T014 dir held only the 6-file skeleton (paperwork committed after the
  freeze). Recover from disk; do not redo work that exists. Also fix
  PROGRESS.md (T014 was `[ ]` dispatched in the frozen tree) and sync
  LOGS_INDEX / RELEASE_MANIFEST.
- **FIX-R1-03 (P1):** restore the FIX-INDEX handoff (gen_index.py,
  verify-index.py, verify-index.log, 0-mismatch evidence). Same root cause
  as FIX-R1-02: the whole directory was 0 files at `c660932`. Also fix the
  wrong generator filename in REVIEW_INDEX.md (`gen-index.py` → `gen_index.py`).
- **FIX-R1-04 (P2):** Git provenance — provide a Git bundle for the freeze
  commit (in `08_release/` + Drive) so GPT can verify the commit, its
  parent chain, and the source→final diff.
- **FIX-R1-05 (P2):** sync PROJECT_BOOK.md §3.3 with the ADR-017 exception
  (vercel-ai-anthropic + strict:true is the only known exception,
  PASS_WITH_DROPPED_INTENT semantics, dropped field must be shown).
- **FIX-R1-06 (P2):** fix THIRD_PARTY_NOTICES.md ("No copyleft code is
  shipped" is too absolute — certifi is MPL-2.0, tqdm MPL-2.0 AND MIT) and
  the npm audit NOT_AUDITED wording (a license scan is not a vuln-scan
  substitute; state the honest limitation in the R2 draft).

## Procedure (ADR-021)

1. Content fixes in-tree (PROJECT_BOOK §3.3, ADR-021, PROGRESS.md,
   FIX-R1 handoff skeleton + gate logs). No business-code change.
2. Full gate re-run on the compliant toolchain (Node 24.22.1 / Python
   3.12.3), raw log saved as `gates-fix-r1.log`. Gate definitions anchored
   to plan §8 (acceptance matrix) and §12 (delivery checklist) — see
   RESULT.md §5 for the mapping.
3. Source freeze S2: `git rm --cached -r 08_release` (return to the T014
   design: release docs live beside the ZIP, not in the frozen tree) +
   commit all fixes. Record S2.
4. Regenerate REVIEW_INDEX.md + REVIEW_PACK_01/02.md from S2 with the
   adapted `gen_index.py` in this handoff (fixes the `gen-index.py`
   filename, adds the FIX-R1 lineage note + appendix for c660932→S2
   changes). Verify 0-mismatch vs S2 with the adapted `verify-index.py`.
5. Final freeze F2: S2 tree with ONLY the 3 generated files replaced
   (verify `git diff --name-only S2 F2` == exactly those 3).
6. ZIP = `git archive` of F2. Regenerate manifest / SHA256SUMS /
   RELEASE_NOTES / README / HOW_TO_REPRODUCE / LOGS_INDEX with the F2 ZIP
   identity. Create the Git bundle. Stale-freeze sweep over every indexed
   file (stop on any unexplained stale value).
7. Clean-room re-verification from the F2 ZIP + `verify:release` 12/12.
8. Drive 08_release update (pull latest + diff first) + CLI-metadata
   verification. R2 draft + FIX-R1 completion report. Do NOT send R2.

## Non-goals

- No source/fixture/golden/capture change (gate hashes runHash
  `d975d0d5…b96c` and determinism `cd482cbf…5da4b` must stay unchanged).
- No edit to historical handoff records (T014 RESULT.md, FIX-INDEX logs,
  old REVIEW_INDEX appendix) — stale counts inside historical records are
  documented, not rewritten.
- No GitHub push (needs Sam's approval, and only after a PASS).
