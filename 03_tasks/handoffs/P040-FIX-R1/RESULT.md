# P040 FIX-R1 — Result

## 1. Task

GPT R1 final review (GPT-6.2 Extra High, 2026-12-04 ~18:43 GMT, conversation
`c/6b0c19b0-3c58-83ed-af81-fe0d34ea1c33`) returned **FINAL_VERDICT: FAIL**
— P0 none, P1×2, P2×3. Full verdict: `~/workspace/P040_R1_VERDICT.md`.
This handoff executes all six fixes, re-freezes, re-verifies on a compliant
toolchain, and prepares the R2 submission package.

**Freeze identity (filled after the freeze — see §9).** This file was
written before the source freeze S2 was created, so it cannot name S2's
hash: the hash depends on the tree, which includes this file. The final
identity (S2, F2, ZIP bytes/SHA-256, Drive IDs) is recorded in
`08_release/RELEASE_NOTES.md`, `08_release/RELEASE_MANIFEST.json`,
`PROGRESS.md`, and in the paperwork revision of this file (committed after
the freeze). The in-ZIP copy of this file is this pre-freeze revision,
identical except §9.

## 2. What GPT got right, what it got wrong

- **P1-R1-02/03 were packaging gaps, not missing work — GPT was right
  about the package, wrong only in implication.** All T014 files (20) and
  all FIX-INDEX files (9) exist on disk and were complete at HEAD; they
  were missing from the ZIP because the ZIP is `git archive` of the freeze
  commit `c660932`, and the handoff paperwork was committed after the
  freeze (`da82c3d`, `e23e113`). No T014/FIX-INDEX work was redone.
- **P1-R1-01 was real.** README/HOW_TO_REPRODUCE/LOGS_INDEX named the
  T014 source freeze `cc1fc95` (4,422,356 B, `9eec053a…`) instead of the
  R1 freeze, and REVIEW_INDEX was called 329 files vs the actual 374
  hashed rows / 377 tracked files.
- **Controller-found extra error (not a GPT finding):** the R1 draft
  claimed REVIEW_INDEX has "400 hashed rows" — the actual count is 374.
  The R2 draft states 374.
- **GPT's own environment could not re-run the full suite** (Node 22 vs
  required ≥24, Python 3.13.5 vs recorded 3.12.3, `npm ci --offline`
  failed missing zod-4.6.7.tgz). All re-verification below ran on the
  compliant toolchain in §3.

## 3. Toolchain (verified 2026-12-04 ~18:47 GMT)

| Tool | Required | This VM |
|---|---|---|
| Node | ≥ 24 | v24.22.1 |
| Python | 3.12.3 | 3.12.3 |
| npm | — | 10.9.4 |

npm cache 2.8 GB (zod entries present); `npm ci --offline` viability is
tested in the clean-room run (§8).

## 4. Fixes

### FIX-R1-01 (P1) — stale release docs
- `08_release/README.md`, `HOW_TO_REPRODUCE.md`, `logs/LOGS_INDEX.md`
  regenerated from the R2 freeze identity (commit, bytes, SHA-256,
  REVIEW_INDEX 374 hashed rows / 377 tracked files at R1 — updated to
  the R2 counts after the re-freeze).
- The docs now distinguish the T014 source freeze `cc1fc95` (where the
  source work froze) from the final R2 freeze (where the package froze).
- Verification: stale-freeze sweep (§7) — every remaining mention of
  `cc1fc95`/`c660932`/old sizes/SHAs is a justified historical reference.

### FIX-R1-02 (P1) — T014 handoff into the package
- The complete T014 handoff (`03_tasks/handoffs/P040-T014/`, 20 files:
  RESULT.md, diff.patch, gates-t014.log, cleanroom.log, build-release.py,
  build-release.log, privacy-scan.*, TASK.md, BASE_COMMIT.txt, …) is in
  the frozen tree and therefore in the R2 ZIP. It was already complete
  on disk; the fix is packaging (the freeze commit now includes it),
  not rework.
- `PROGRESS.md` line 40: T014 corrected from `[]` "已派出" to `[x]`
  DONE with its freeze identity.
- `08_release/logs/LOGS_INDEX.md` and `RELEASE_MANIFEST.json`
  regenerated from the R2 freeze.

### FIX-R1-03 (P1) — FIX-INDEX handoff into the package
- The complete FIX-INDEX handoff (`03_tasks/handoffs/P040-T014-FIX-INDEX/`,
  9 files) is in the frozen tree and therefore in the R2 ZIP.
- The R1 index's wrong filename is fixed: it said `gen-index.py`; the
  file on disk is `gen_index.py` (underscore). The regenerated R2 index
  names it correctly.
- The R2 index is regenerated from the source freeze S2 by the adapted
  generator in this handoff (`gen_index.py`, argv-parameterized — it
  cannot hardcode its own freeze hash) and verified 0-mismatch by
  `verify-index.py` (see §6).

### FIX-R1-04 (P2) — Git provenance
- A Git bundle of the final freeze is shipped in the release package:
  `08_release/p040-freeze-<F2>.bundle` (created with
  `git bundle create … <F2>`), listed in SHA256SUMS. It lets a reviewer
  verify `F2`'s parent chain and the `cc1fc95`→`c660932`→S2→F2 diffs
  without the repo.
- The R2 draft states the full chain (source freeze S2, final freeze F2,
  parents, and that the `cc1fc95`→`c660932` diff is only the three
  generated review files — re-verifiable from the bundle).

### FIX-R1-05 (P2) — PROJECT_BOOK.md §3.3
- §3.3 now records the ADR-017 exception: `vercel-ai-anthropic` +
  `strict:true` is NOT a CONTRACT_VIOLATION; the runner returns
  PASS_WITH_DROPPED_INTENT and the dropped field must be shown
  (`droppedIntentFields: ["strict"]` in the Markdown report and the UI).
  It is the only adapter + field excepted.
- Verification: `npm run verify:release` fails only on the old manifest's
  stale book hash/size (expected — the book changed; the manifest is
  regenerated after the re-freeze).

### FIX-R1-06 (P2) — license wording + npm audit
- `THIRD_PARTY_NOTICES.md` no longer says "No copyleft code is shipped".
  It now states: 0 GPL/AGPL; weak copyleft IS present — `certifi`
  (MPL-2.0) and `tqdm` (MPL-2.0 AND MIT) — named explicitly, shipped
  unmodified with notices intact. The accurate claim is "no GPL/AGPL
  code is shipped".
- **npm audit: no vulnerability scan was performed.** `npm audit` is
  blocked on this VM by egress policy — live attempt 2026-12-04 ~18:51
  GMT returned `403 Forbidden — POST
  https://registry.npmjs.org/-/npm/v1/security/audits/quick —
  policy_denied` (`x-hatch-policy:
  zz_managed_internal_spaces_package_registries`). Evidence:
  `npm-audit-attempt.json` / `.md` in this handoff. The SBOM license
  scan covers licenses only and is NOT presented as a vulnerability-scan
  substitute — in the notices, in the manifest, or in the R2 draft.

## 5. Gates — full re-run on the new tree (2026-12-04 ~18:51–19:01 GMT)

Log: `gates-fix-r1.log` (17 commands). Anchored to the frozen plan
(`02_implementation_plan/IMPLEMENTATION_PLAN.md`): §8 acceptance matrix,
§12 delivery checklist, §12.2 freeze identity, §13 completion definition.
The gate definitions were checked against the plan, not just re-run
(P030/P031 lesson): every gate below is the plan's own gate, with the
plan's own thresholds.

| Gate (plan §) | Result |
|---|---|
| lint (§8) | exit 0 |
| typecheck (§8) | exit 0 |
| npm test (§8) | 204/204 |
| test:contract (§8 Adapter Contract) | 9/9 |
| test:fixtures (§8 Clean Fixture) | 25/25 |
| test:normalizer (§8) | 65/65 |
| test:cli (§8) | 35/35 |
| test:e2e (§8) | 12/12 |
| pytest (§8) | 19/19 — via project `.venv` (see note) |
| contract:mutations (§8 Mutation) | 18/18 detected, FPR 0/30 |
| contract:run --suite core (§8 live) | 30/30 (28 PASS / 2 NOT_APPLICABLE), runHash `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c` — UNCHANGED |
| verify:determinism --runs 100 (§8) | 100/100, hash `cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b` — UNCHANGED |
| verify:offline (§8 Offline) | PASS — 0 external requests, loopback only |
| doctor (§8) | 8/8 |
| verify:s0 (§8 S0) | S0 PASS (3/3) |
| verify:release (§12.2) | 12 passed / 2 failed — both failures are the PROJECT_BOOK.md hash/size mismatch vs the R1 manifest. Expected and correct: the book changed (§3.3, FIX-R1-05); the manifest is regenerated after the re-freeze. |
| privacy scan (§8 Privacy) | 0 fake / 0 real-key hits |

**pytest note (reboot-fragile, T011 precedent):** the system `python3`
had no pytest after the VM reboots (VM reboots wipe the system install),
and the project `.venv` also lacked it. pytest==9.2.0 was installed
into the venv from the warm pip cache and the suite re-ran 19/19 in
119.84s. pytest was then reinstalled system-wide
(`python3 -m pip install --break-system-packages pytest==9.2.0`,
verified `pytest 9.2.0`), so the documented `python3 -m pytest` command
works again.

**verify:s0 evidence handling:** the S0 re-run rewrote
`07_evidence/s0/*` (captures, network audit, logs) — as at T014, those
rewrites were reverted (`git checkout -- 07_evidence/s0/`) so the
frozen S0 record stays byte-identical; the S0 PASS re-run is recorded
in `gates-fix-r1.log`.

**No source, fixture, golden, or capture file changed in FIX-R1.**
The unchanged runHash and determinism hash above are the evidence.

## 6. Index regeneration + verification

- Generator: `gen_index.py` in this handoff (adapted from FIX-INDEX's;
  the indexed commit is argv[1], not hardcoded; header line 3 uses the
  indexed commit's real `git log --oneline -1`; a second appendix lists
  the FIX-R1 changes since `c660932`, computed at runtime).
- The regenerated index + packs are built from the source freeze S2;
  the final freeze F2 differs from S2 only in those 3 generated files
  (verified: `git diff --name-only S2 F2` == exactly those 3).
- Verifier: `verify-index.py` in this handoff (6 checks: 0 row
  mismatches, row count == tracked − 3, release source set present,
  pack embeddings match, both appendices covered, no stale header).
  Run vs S2 (log in this handoff) AND vs F2 (paperwork log).
- See `verify-index.log` (vs S2) for the result.

## 7. Freeze design (ADR-021, `00_control/DECISIONS.md`)

`08_release/` stays OUT of the frozen tree (`git rm --cached -r
08_release` in S2; disk files stay). The ZIP is `git archive` of the
frozen source+handoff tree only, exactly as T014 designed it (the
`e23e113` commit tracking `08_release/` was paperwork convenience, not
part of the freeze design). Release docs are corrected to the final
freeze identity AFTER the ZIP is built, verified by `sha256sum -c
SHA256SUMS` and Drive MD5+size. Rationale: a README inside the ZIP
cannot name the final ZIP SHA-256 (circular: the SHA depends on the
tree including the README). R1's bug was exactly this class.

Two-stage re-freeze: S2 (source freeze: all content fixes + complete
T014/FIX-INDEX/FIX-R1 handoffs in-tree) → regenerate REVIEW_INDEX.md +
packs from S2 → F2 (final freeze: S2 tree with ONLY those 3 generated
files replaced) → ZIP = `git archive` of F2 → regenerate
manifest/SHA256SUMS/notes/docs with the F2 ZIP identity → paperwork
commit.

## 8. Clean-room re-verification (from the F2 ZIP)

Unzip to a clean directory, copy `08_release/`, `git init`, rebuild the
venv, `npm ci --offline`, build, `verify:release`, `npm test` — plus
`verify:release` 12/12 on the working tree. Log: `cleanroom.log` in this
handoff (script: `run-cleanroom.sh`).

- Run 1 (2026-12-04 19:10:53–19:14:18Z): unzip, cp, git init, venv +
  pip install, `npm ci --offline` (102 packages, 5s), build,
  `verify:release` 12/12 PASS, `npm test` EXIT=0 — all exit 0.
- Run 2 (count re-run, no env var): 203/204, EXIT=1. Single failure:
  the doctor litellm-import check — `import litellm` without
  `LITELLM_LOCAL_MODEL_COST_MAP` tries to fetch the remote cost map
  from raw.githubusercontent.com; the fetch times out and the import
  takes 17.4s, past the doctor's spawn timeout. Diagnosis in
  `litellm-import-diag.log`: without the variable 17.4s EXIT=0 (fetch
  times out, local fallback); with it 5.7s EXIT=0.
- Run 3 (full suite with `LITELLM_LOCAL_MODEL_COST_MAP=true`,
  `npm-test-envvar.log`): 10 test files passed, **204/204, EXIT=0**.
- Verdict: GREEN. The run-2 failure is a pre-existing environmental
  flake (external-network-dependent import), not a FIX-R1 regression —
  FIX-R1 changed no source, fixture, golden, or test file, and run 1
  (same F2 tree, no env var) was already fully green. The variable is
  documented in HOW_TO_REPRODUCE.md §3.

## 9. Freeze identity (filled in the paperwork revision of this file)

- Source freeze S2: `0641d13` — "P040 FIX-R1: restore T014 + FIX-INDEX
  handoffs into frozen tree, sync book section 3.3 (ADR-017), ADR-021
  freeze design" (parent `e23e113`; 411 tracked files).
- Final freeze F2: `65c06c12308a7cc6b15c568f0b62a394ddbf716a` — "P040
  FIX-R1: regenerate review index + packs from source freeze 0641d13"
  (parent `0641d13`; `git diff --name-only 0641d13 65c06c1` == exactly
  the 3 generated review files).
- ZIP: `08_release/source-release.zip` — 4,574,456 bytes, SHA-256
  `fcfea69ab36bf3cf798bdaa2a8d4e5c52da482bfebe9e9529f90d241f820adec`,
  411 files (list == `git ls-tree` at F2, testzip clean).
- Bundle: `08_release/p040-freeze-65c06c1.bundle` — 8,229,147 bytes,
  SHA-256 `c0231d80f0a9a36f9ac984d569ba44934ff99851bb46c452d9e806644d96678a`
  (`git bundle verify`: OK, complete history, head `65c06c1`).
- SHA256SUMS: 18 entries for 19 files, `sha256sum -c SHA256SUMS`
  18/18 OK.
- Index: 408 hashed rows (411 tracked at S2 minus the 3 generated
  artifacts); verify-index ALL PASS vs S2 (`verify-index.log`) and vs
  F2 (`verify-index-f2.log`, `--indexed=0641d13`).
- Clean-room: GREEN — run 1 (19:10–19:14Z) all exit 0 (`npm ci
  --offline`, build, `verify:release` 12/12, `npm test` EXIT=0); run 2
  (count re-run) 203/204 on a diagnosed environmental doctor flake
  (remote cost-map fetch timeout); run 3 with
  `LITELLM_LOCAL_MODEL_COST_MAP=true` 204/204 EXIT=0. See §8 and
  `cleanroom.log`.
- Drive 08_release folder `1PioyWaJHscQH2V8yXIKzMozfVfK9LLJI` (25 files):
  R1 files renamed `SUPERSEDED-pre-r2-*` (IDs + MD5s unchanged:
  ZIP `1kkawthXMwkFv1Oe5H6CvQREaNKddfvOB` 6660bf3c, manifest
  `1oaVLNAhq7flF_Hq1AZpM_PsX6lf-Cs1S` 3655beb8, SHA256SUMS
  `14ke4sT2n2bWy-LcL6NqVMx_GNHeHdjFL` 7b846563). New files: ZIP
  `1LTmoBGwFM0y7VnIXLCDYvBVcUsXVZmPE` (4,574,456 B, MD5 82e8f783),
  bundle `1IZa4ku551ZcapvfPn1lfl8CvGs6oGVeB` (8,229,147 B),
  manifest `1EjtjgBLYUFVXy63y4ENrfl7lcWAl74uE` (109,159 B), SHA256SUMS
  `1ArJX8w0UbOZgACiQ2GVU1RczXXFJTFP3` (1,603 B). 9 docs updated in
  place (same IDs). Fresh listing verified MD5+size 19/19 OK, 0 BAD;
  download-back of the new ZIP matches SHA-256 `fcfea69a…`. See
  `drive-list-after.json` and `drive-upload-r2.log`.
- R2 draft: `~/workspace/P040_R2_DRAFT.md`
