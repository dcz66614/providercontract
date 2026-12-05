# P040 FIX-R1 — coordinator checkpoint (state on disk; takeover reads this)

- Task: FIX-R1-01..06 (GPT R1 FAIL, P1x2 + P2x3). Rounds used: 1 of 5. R2 goes to the SAME conversation c/6b0c19b0-3c58-83ed-af81-fe0d34ea1c33; main chat sends, NOT this coordinator.
- R1 freeze under review: commit c660932, ZIP 4,434,777 B, SHA-256 fb4af5482a319e1c011e5ccc148a05d54f5f041e0ba7ecdcf62a3326a8936a5a, 377 files. Source freeze cc1fc95, paperwork e23e113 (HEAD).
- Toolchain verified compliant: Node v24.22.1 (>=24), Python 3.12.3 (matches recorded 3.12.3), npm 10.9.4.

## Verified facts (disk evidence, 2026-12-04 ~18:47 GMT)
- GPT's P1-R1-02 claim is a PACKAGING gap, not missing work. All T014 files exist on disk in 03_tasks/handoffs/P040-T014/ (20 files at HEAD: RESULT.md, diff.patch, gates-t014.log, cleanroom.log, build-release.py, build-release.log, privacy-scan.*, TASK.md, BASE_COMMIT.txt, ...). All FIX-INDEX files exist in 03_tasks/handoffs/P040-T014-FIX-INDEX/ (9 files: gen_index.py, verify-index.py, verify-index.log, update-manifest.py, TASK.md, backups).
- Root cause: the ZIP is `git archive` of the freeze commit. At c660932, P040-T014/ has only 6 files (skeleton+privacy scan) and P040-T014-FIX-INDEX/ has 0 — the handoff paperwork was committed AFTER the freeze (da82c3d, e23e113). Same for PROGRESS.md: at c660932 line 40 T014 is `[ ]` "已派出" (GPT correct); current HEAD PROGRESS.md already has T014/FIX-INDEX `[x]`.
- 08_release/ is NOT tracked at c660932 (0 files) but IS tracked at HEAD (18 files incl. source-release.zip itself). R1 ZIP = 377 files = git ls-files at c660932. GPT read README/HOW_TO_REPRODUCE/LOGS_INDEX from Drive's 08_release folder, not from the ZIP.
- REVIEW_INDEX.md lines 469-470 name `gen-index.py` — WRONG filename; on disk it is `gen_index.py` (underscore). Must be fixed in regeneration. verify-index.log: 374 rows, 0 mismatches vs c660932 (genuine).
- REVIEW_INDEX header names indexed commit cc1fc95 (correct by design: a file cannot carry its own commit's hash); freeze commit named in manifest/notes/PROGRESS.

## Design decision for R2 (recorded; add ADR-021 to DECISIONS.md)
- Return to the T014 design: 08_release/ stays OUT of the frozen tree (git rm --cached in the R2 source freeze). The ZIP is the frozen source+handoff tree only. Release docs (README/HOW_TO_REPRODUCE/LOGS_INDEX/RELEASE_NOTES/manifest/SHA256SUMS) live beside the ZIP on disk + Drive, corrected to the R2 final identity after the ZIP is built. Rationale: a README inside the ZIP cannot name the final ZIP SHA (circular: ZIP SHA depends on the tree including README). R1's bug was exactly this class: docs named the old identity.
- Two-stage freeze preserved: S2 (source freeze: all content fixes + complete handoffs in-tree) -> regenerate index/packs from S2 -> F2 (final freeze: S2 tree with ONLY the 3 generated review files replaced) -> ZIP = git archive of F2 -> regenerate manifest/SHA256SUMS/notes/docs with the F2 ZIP identity -> paperwork commit.
- FIX-R1 handoff: TASK.md + gate logs + build scripts written BEFORE the S2 freeze (so they are in the tree/ZIP). RESULT.md names S2 + the S2-built ZIP (historical record, like T014's RESULT.md naming cc1fc95 + its ZIP); the FINAL F2 ZIP identity goes in RELEASE_NOTES.md + PROGRESS.md (paperwork).
- verify-index: run vs S2 (log in-tree) AND vs F2 (log in paperwork). The S2 log transfers to F2 because F2 differs only in the 3 excluded generated files.

## Fix status (updated 2026-12-04 ~19:10 GMT)
- [x] FIX-R1-01: README/HOW_TO_REPRODUCE/LOGS_INDEX -> R2 identity (after ZIP build; docs live in 08_release/, not in tree)
- [x] FIX-R1-02: T014 handoff complete in-tree (all 20 files) + PROGRESS.md T014 [x] in-tree + LOGS_INDEX/RELEASE_MANIFEST sync (manifest regen after freeze)
- [x] FIX-R1-03: FIX-INDEX handoff complete in-tree (gen_index.py, verify-index.py, verify-index.log) + fix `gen-index.py` filename in REVIEW_INDEX (adapted generator in this handoff)
- [ ] FIX-R1-04: Git bundle for freeze commit (bundle incl. parents; put in 08_release/ + Drive) — after F2
- [x] FIX-R1-05: PROJECT_BOOK.md §3.3 sync with ADR-017 exception (edit landed; verify:release 2 fails are the expected stale-hash consequence)
- [x] FIX-R1-06: THIRD_PARTY_NOTICES.md MPL-2.0 wording + npm audit NOT_AUDITED wording (adapted generator build-release-r2.py in this handoff)
- [x] Full gate re-run on compliant toolchain (Node 24 / Python 3.12.3), raw logs saved (gates-fix-r1.log): 16/17 EXIT=0; pytest 19/19 via venv (119.84s); system pytest 9.2.0 reinstalled; verify:release 12/12+2 expected; runHash + determinism hash UNCHANGED; S0 evidence reverted after re-run
- [x] Adapted scripts in this handoff: gen_index.py (argv commit, runtime FIX-R1 appendix, fixed filename), verify-index.py (6 checks incl. FIX-R1 appendix, --indexed=), build-release-r2.py (argv FREEZE, MPL wording, no-vuln-scan wording, R1/FIX-R1 verdicts, 138-file assert). All py_compile OK.
- [x] RESULT.md pre-freeze revision written (§9 identity TBD — filled in paperwork revision); PROGRESS.md FIX-R1 line written ([x], identity TBD)
- [x] Re-freeze S2 -> regenerate index/packs -> F2 -> ZIP -> manifest/SHA256SUMS/notes -> stale-freeze sweep -> verify:release 12/12 + clean-room
  - S2 = 0641d13 (parent e23e113; 411 tracked; `git diff --name-only c660932 0641d13` = 37 files, as expected)
  - Index regenerated from S2: 408 rows; verify-index vs S2 ALL PASS (verify-index.log)
  - F2 = 65c06c12308a7cc6b15c568f0b62a394ddbf716a (parent 0641d13; diff S2..F2 == exactly the 3 generated files)
  - ZIP from F2: 4,574,456 B, SHA-256 fcfea69ab36bf3cf798bdaa2a8d4e5c52da482bfebe9e9529f90d241f820adec, 411 files, testzip clean, list == ls-tree F2
  - build-release-r2.py 65c06c1 EXIT=0: 152 npm + 60 Python, 0 GPL/AGPL, 0 unknown, 138-file release set asserted; SBOM diff vs R1 = only the freeze description line; notices name certifi + tqdm MPL-2.0 and state no vuln scan was performed
  - verify-index vs F2 (--indexed=0641d13) ALL PASS (verify-index-f2.log)
  - Bundle 08_release/p040-freeze-65c06c1.bundle: 8,229,147 B, SHA-256 c0231d80f0a9a36f9ac984d569ba44934ff99851bb46c452d9e806644d96678a, `git bundle verify` OK (note: `git bundle create ... 65c06c1` failed once with "Refusing to create empty bundle"; retry with HEAD worked and verifies — cause unexplained)
  - Docs updated to F2 identity (README, HOW_TO_REPRODUCE, RELEASE_NOTES, LOGS_INDEX) + review copies synced; SHA256SUMS 18 entries, 18/18 OK
  - Stale-freeze sweep PASS: 99 hits in F2 tree, all justified historical/lineage references (T012/T013/T014/FIX-INDEX records, ADR-021, FIX-R1 lineage); no current-identity claim names the old freeze
  - Drive listing pulled fresh 19:11 GMT (drive-list-now.json): unchanged vs 18:51 (21 files, no adds/removes/changes) — diff clean, update IDs known
  - Clean-room GREEN (cleanroom.log): run 1 (19:10–19:14Z) all exit 0 (npm ci --offline, build, verify:release 12/12, npm test EXIT=0); run 2 (count re-run) 203/204 — doctor litellm-import flake diagnosed (remote cost-map fetch timeout, import 17.4s vs doctor spawn timeout; with LITELLM_LOCAL_MODEL_COST_MAP=true 5.7s); run 3 with the env var 204/204 EXIT=0. Flake documented in HOW_TO_REPRODUCE.md §3. Working-tree verify:release 12/12 re-checked after final doc touch-ups + SHA256SUMS regen.
  - [x] Paperwork commit (RESULT.md §8/§9 final + PROGRESS.md identity + logs) — DONE 2026-12-04 ~22:00 GMT (9ec9337)
- [x] Drive 08_release update + verify via CLI metadata — DONE 2026-12-04 ~22:00 GMT: 3 R1 files renamed SUPERSEDED-pre-r2-* (IDs + MD5s unchanged); 4 new files created (ZIP 1LTmoBGwFM0y7VnIXLCDYvBVcUsXVZmPE, bundle 1IZa4ku551ZcapvfPn1lfl8CvGs6oGVeB, manifest 1EjtjgBLYUFVXy63y4ENrfl7lcWAl74uE, SHA256SUMS 1ArJX8w0UbOZgACiQ2GVU1RczXXFJTFP3); 9 docs updated in place; 5 FIX-R1 evidence files uploaded (RESULT 1tNT3tEgrKL5FXsgUiTqBidEmxtSJSPIf, verify-index-f2 1mO083NGO6cOGi-Fh9noogmLew5RqXRmf, cleanroom 12ljjjUNHHeleAyQuODKB5Z8snzOpJpft, build log 1iIygNl4YfSbT3oQHTzHMjx42i8PxEdqc, drive-list-after 1zEa_URfYw2Cve0pWORUgRv836A729gid); fresh listing MD5+size 19/19 OK; download-back of new ZIP matches SHA-256 fcfea69a…; folder now 30 files (19 current + 6 SUPERSEDED + 5 FIX-R1 evidence)
- [x] R2 draft message file + FIX-R1 completion report — DONE: ~/workspace/P040_R2_DRAFT.md; RESULT.md in 03_tasks/handoffs/P040-FIX-R1/ (final revision in paperwork commit 9ec9337 + Drive FIX-R1-RESULT.md)
- [ ] Drive 08_release update (pull latest + diff first) + verify via CLI metadata
- [ ] R2 draft message file + FIX-R1 completion report

## Freeze identity (fill in as created)
- R2 source freeze S2: TBD
- R2 final freeze F2: TBD
- R2 ZIP bytes: TBD
- R2 ZIP SHA-256: TBD
- R2 ZIP files: TBD
