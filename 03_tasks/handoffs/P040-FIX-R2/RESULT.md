# P040 FIX-R2 — Result

## 1. Task

GPT R2 final review (GPT-6.2 Extra High, 2026-12-04 ~22:24 GMT, conversation
`c/6b0c19b0-3c58-83ed-af81-fe0d34ea1c33`) returned **FINAL_VERDICT: FAIL**
— P0×1, P1×0, P2×2 disclosed non-blocking. All six R1 findings are CLOSED.
Full verdict: `~/workspace/P040_R2_VERDICT.md`. This handoff fixes the
single P0, re-freezes, re-verifies on a compliant toolchain, and prepares
the R3 submission package.

**Freeze identity (filled after the freeze — see §9).** This file was
written before the source freeze S3 was created, so it cannot name S3's
hash: the hash depends on the tree, which includes this file. The final
identity (S3, F3, ZIP bytes/SHA-256, Drive IDs) is recorded in
`08_release/RELEASE_NOTES.md`, `08_release/RELEASE_MANIFEST.json`,
`PROGRESS.md`, and in the paperwork revision of this file (committed after
the freeze). The in-ZIP copy of this file is this pre-freeze revision,
identical except §8–§9.

## 2. What GPT got right, what it got wrong

- **P0-R2-01 was real — and GPT proved it with its own clean-room log.**
  The `doctor` CLI's LiteLLM import check ran `import litellm` with the
  caller's environment, so litellm fetched the remote model cost map from
  `raw.githubusercontent.com`. R2's clean-room Run 2 was 203/204, the
  only failure the doctor litellm-import check (import 17.4 s, child
  killed — `exit null` — while fetching). With
  `LITELLM_LOCAL_MODEL_COST_MAP=true` the import is local-only, 5.7 s,
  exit 0 (FIX-R1 diag log). It violates PROJECT_BOOK §11 (runtime
  external requests = 0) and IMPLEMENTATION_PLAN §11 (real network
  request = P0). `verify:offline` only audited `contract:run --suite
  core`, not doctor — so its 14 loopback connects proved nothing about
  doctor.
- **The P2s were disclosed non-blocking and are carried, not fixed
  here.** P2-R2-01/02 are the same class as R1's P2s (packaging/process
  notes GPT itself marked non-blocking); the R3 draft carries them as
  known items. No scope change was made for them.
- **GPT's own environment could not re-run the full suite again** (Node
  22 vs required ≥24, Python 3.13.5, `npm ci --offline` failed missing
  zod-4.6.7.tgz). All re-verification below ran on the compliant
  toolchain in §3.

## 3. Toolchain (verified 2026-12-04 ~22:26 GMT)

| Tool | Required | This VM |
|---|---|---|
| Node | ≥ 24 | v24.22.1 |
| Python | 3.12.3 | 3.12.3 |
| npm | — | 10.9.4 |

strace present. **pytest is reboot-fragile (T011 precedent):** the
system `python3` had no pytest after the VM reboots (and again after
the service restart mid-gates, §5). pytest==9.2.0 was reinstalled
system-wide (`python3 -m pip install --break-system-packages
pytest==9.2.0`, verified `pytest 9.2.0` — twice: once before the gates,
once after the restart wiped it again). The project `.venv` already had
pytest throughout.

## 4. Fixes

### FIX-R2-01 (P0) — doctor forces the local cost map
- `04_source/src/cli/doctor.ts`: new exported `doctorEnv()` — copies
  `process.env`, deletes the 6 proxy variables, sets NO_PROXY/no_proxy
  to `localhost,127.0.0.1,::1`, and FORCES
  `LITELLM_LOCAL_MODEL_COST_MAP=true` (not defaulted — a hostile parent
  env setting it to `"false"` is overridden). `realCommandRunner` now
  passes `env: doctorEnv()` to every `spawnSync`. Header comment
  records the P0. The fix was chosen over switching to a local version
  check because the import check itself is the product's documented
  doctor behaviour (HOW_TO_REPRODUCE §3, doctor check 5); forcing the
  env var keeps the check and removes the network path at the source.
- The adapter runner's `sanitizedEnv()`
  (`04_source/src/adapters/litellm/litellm-adapter.ts:163`) is untouched;
  the two must agree and the regression tests pin that. Only two
  venv-python spawn sites exist in the tree: the adapter (already
  sanitized) and doctor (now fixed).
- Verification: `verify:offline` doctor strace phase (§5) — 0 external
  connects, 0 hostname hits, three consecutive runs; clean-room doctor
  with the var explicitly unset (§8).

### FIX-R2-02 (P0) — verify:offline audits doctor
- `04_source/scripts/verify-offline.mjs`: new second strace phase
  running `node scripts/provider-contract.mjs doctor` (own logs
  `verify-offline-doctor-strace.log` / `verify-offline-doctor-run.log`
  in git-ignored `artifacts/verify-offline/`). Requires doctor exit 0 +
  "doctor PASS", zero non-loopback connects, zero external-hostname
  hits; recorded in the audit JSON under `doctor:`; `externalRequests`
  now includes the doctor phase. `parseStraceLog()` now takes a path
  argument. The 120 s budget still applies to the core suite only.
- Verification: the gates `verify:offline` run (§5) — doctor phase exit
  0, 8/8, 0 connects, 0 hostname hits.

### FIX-R2-03 (P0) — regression tests
- `04_source/src/cli/cli.test.ts`: 3 new tests (18 total, was 15) —
  (1) realCommandRunner env contract under a hostile parent env (var
  forced `"false"` + dead proxies → child env must show costmap
  `"true"`, proxies absent, NO_PROXY loopback); (2) doctorEnv vs
  sanitizedEnv agreement; (3) real doctor through the built CLI with a
  hostile parent env exits 0.
- Honest limitation, recorded in the test comment and here: the vitest
  tests pin the env contract deterministically; the OS-level
  zero-external-connect proof is the `verify:offline` doctor phase, not
  the tests. (In this VM the doctor passed 8/8 pre-fix even under a dead
  proxy, because the fetch fails fast — the P0 is the fetch ATTEMPT,
  proven by the clean-room failure.)
- Verification: `npx vitest run src/cli/cli.test.ts` 18/18 pass
  (hostile-env real doctor 8.2 s); full `npm test` 207/207 (§5).

### FIX-R2-04 (docs) — HOW_TO_REPRODUCE.md §3
- `08_release/HOW_TO_REPRODUCE.md` §3 (untracked release docs, NOT in
  the freeze/ZIP): the FIX-R1 workaround note is replaced — doctor now
  sets the var itself, so no shell variable is needed for `doctor`
  anymore; the `LITELLM_LOCAL_MODEL_COST_MAP=true` prefix is still
  needed for the `python3 -m pytest` gate line (the Python tests import
  litellm in-process, outside doctor's env isolation). The §2
  clean-room note is updated at packaging time with the FIX-R2
  clean-room result (doctor with the var unset) and the new test count
  (207/207).

## 5. Gates — full re-run on the new tree (2026-12-04 ~22:36–22:49 GMT)

Log: `gates-fix-r2.log` (18 commands). Anchored to the frozen plan
(`02_implementation_plan/IMPLEMENTATION_PLAN.md`): §8 acceptance matrix,
§12 delivery checklist, §12.2 freeze identity, §13 completion definition.
The gate definitions were checked against the plan, not just re-run
(P030/P031 lesson): every gate below is the plan's own gate, with the
plan's own thresholds.

| Gate (plan §) | Result |
|---|---|
| lint (§8) | exit 0 |
| typecheck (§8) | exit 0 |
| npm test (§8) | 207/207 (was 204/204; +3 regression tests) |
| test:contract (§8 Adapter Contract) | 9/9 |
| test:fixtures (§8 Clean Fixture) | 25/25 |
| test:normalizer (§8) | 65/65 |
| test:cli (§8) | 38/38 (was 35/35; +3 regression tests) |
| test:e2e (§8) | 12/12 |
| pytest (§8) | 19/19 in 102.16s — system python3 (see §3 note) |
| contract:mutations (§8 Mutation) | 18/18 detected, clean FPR 0/30 (budget 1) |
| contract:run --suite core (§8 live) | 30/30 (28 PASS / 2 NOT_APPLICABLE), runHash `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c` — UNCHANGED |
| verify:determinism --runs 100 (§8) | 100/100, hash `cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b` — UNCHANGED |
| verify:offline (§8 Offline) | PASS — live run PASS (suite 107.6s ≤120s), doctor PASS 8/8, **doctor strace 0 connects, 0 hostname hits**, 0 external requests, loopback only |
| doctor (§8) | 8/8 |
| verify:s0 (§8 S0) | S0 PASS (3/3) |
| verify:release (§12.2) | EXIT=1 — 8 failed checks, ALL expected: 3 manifest hash + 3 byte-size mismatches = exactly the 3 FIX-R2 source files vs the R2 manifest, + SHA256SUMS entry for HOW_TO_REPRODUCE.md (§3 edited). The manifest/SHA256SUMS are regenerated after the re-freeze. |
| privacy scan (§8 Privacy) | PASS (0 fake-key / 0 real-key hits) |

**verify:offline budget note:** the first `verify:offline` run on the
new tree reported FAIL on one item — live suite wall 124.3 s > 120 s
budget (FIX-R1: 108.7 s; the suite's own reported time was 110.6 s,
within budget). Cause is environmental slowness (VM under severe memory
pressure; free 451 MB at end of run), NOT the fix — the doctor phase
runs AFTER the core suite and cannot affect its wall time. A re-run
passed at 114.9 s (inner 100.8 s), and the gates run passed at 107.6 s
(inner 94.3 s). The gate was NOT weakened. All three runs agree on the
substance: doctor phase 0 connects, 0 hostname hits, runHash unchanged.

**Service restart mid-gates:** the first gates process was SIGTERM'd
during `contract:run --suite core` by a service restart (~22:42 GMT).
The restart also wiped system pytest again (reinstalled 9.2.0,
verified). The resumed run re-did the live chunk whole (mutations
appears twice in the log, both EXIT=0); pre-restart results stand
(fast/cli-e2e/py/mutations all EXIT=0). The log carries a RESUMED
marker.

**verify:s0 evidence handling:** the S0 re-run rewrote
`07_evidence/s0/*` (captures, network audit, logs) — as at T014/FIX-R1,
those rewrites were reverted (`git checkout -- 07_evidence/s0/`) so the
frozen S0 record stays byte-identical; the S0 PASS re-run is recorded
in `gates-fix-r2.log`.

**No source, fixture, golden, or capture file changed in FIX-R2 beyond
the P0 fix and its regression test.** The unchanged runHash and
determinism hash above are the evidence (build-release-r3.py also
asserts the diff vs the R2 manifest is exactly the 3 FIX-R2 files).

## 6. Index regeneration + verification

- Generator: `gen_index.py` in this handoff (adapted from FIX-R1's;
  the indexed commit is argv[1], not hardcoded; header line 3 uses the
  indexed commit's real `git log --oneline -1`; the FIX-R1 appendix is
  FROZEN as a static 37-row list — paths/who/what extracted verbatim
  from the R2 index — with hashes computed at runtime from the indexed
  commit; a second appendix lists the FIX-R2 changes since `65c06c1`,
  computed at runtime).
- The regenerated index + packs are built from the source freeze S3;
  the final freeze F3 differs from S3 only in those 3 generated files
  (verified: `git diff --name-only S3 F3` == exactly those 3).
- Verifier: `verify-index.py` in this handoff (6 checks: 0 row
  mismatches, row count == tracked − 3, release source set present,
  pack embeddings match, all three appendices covered with indexed
  hashes, no stale header). Run vs S3 (log in this handoff) AND vs F3
  (paperwork log).
- See `verify-index.log` (vs S3) for the result.

## 7. Freeze design (ADR-021, `00_control/DECISIONS.md`)

`08_release/` stays OUT of the frozen tree (already untracked; disk
files stay). The ZIP is `git archive` of the frozen source+handoff tree
only, exactly as T014 designed it. Release docs are corrected to the
final freeze identity AFTER the ZIP is built, verified by `sha256sum -c
SHA256SUMS` and Drive MD5+size. Rationale: a README inside the ZIP
cannot name the final ZIP SHA-256 (circular: the SHA depends on the
tree including the README). R1's bug was exactly this class.

Two-stage re-freeze: S3 (source freeze: P0 fix + regression tests +
complete FIX-R2 handoff in-tree) → regenerate REVIEW_INDEX.md +
packs from S3 → F3 (final freeze: S3 tree with ONLY those 3 generated
files replaced) → ZIP = `git archive` of F3 → regenerate
manifest/SHA256SUMS/notes/docs with the F3 ZIP identity → paperwork
commit.

## 8. Clean-room re-verification (from the F3 ZIP)

Unzip to a clean directory, copy `08_release/`, `git init`, rebuild the
venv, `npm ci --offline` (fall back online and record), build,
`verify:release`, `npm test` — plus the FIX-R2 doctor proof: `npm run
doctor` with `LITELLM_LOCAL_MODEL_COST_MAP` explicitly UNSET (this is
the clean-room proof of the P0 fix — R2's clean-room failed exactly
this check, 203/204). Log: `cleanroom.log` in this handoff (script:
`run-cleanroom-r3.sh`). (Filled after the freeze — see §9.)

## 9. Freeze identity (filled in the paperwork revision of this file)

- Source freeze S3: _TBD_
- Final freeze F3: _TBD_
- ZIP: `08_release/source-release.zip` — _TBD_ bytes, SHA-256 _TBD_,
  _TBD_ files
- Bundle: `08_release/p040-freeze-<F3>.bundle` — SHA-256 _TBD_
- SHA256SUMS: _TBD_ entries for _TBD_ files
- Index: _TBD_ hashed rows (_TBD_ tracked at S3 minus the 3 generated
  artifacts); verify-index ALL PASS vs S3 (`verify-index.log`) and vs
  F3 (paperwork log).
- Clean-room: _TBD_ — see §8 and `cleanroom.log`.
- Drive 08_release folder `1PioyWaJHscQH2V8yXIKzMozfVfK9LLJI`:
  R2 files renamed `SUPERSEDED-pre-r3-*` (IDs unchanged), new files
  uploaded, verified via CLI metadata (MD5 + size) + ZIP download-back
  matching SHA-256. See `drive-list-after.json`.
- R3 draft: `~/workspace/P040_R3_DRAFT.md`
