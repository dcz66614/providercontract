# P040-FIX-R2 — Progress (checkpoint)

- **TASK_ID:** P040-FIX-R2
- **STATUS:** IN PROGRESS (coordinator-executed; no subagent)
- **BASE_COMMIT:** 69dd7b9 (paperwork HEAD at dispatch; final freeze F2 = 65c06c1)
- **DATE (UTC):** 2026-12-04 ~22:26 GMT onwards
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`
- **INPUT:** GPT R2 FINAL_VERDICT: FAIL (P0×1, P1×0, P2×2 disclosed non-blocking) — full text in `~/workspace/P040_R2_VERDICT.md`. R2 freeze: commit `65c06c1`, ZIP 4,574,456 B, SHA-256 `fcfea69a…`, 411 files. Rounds used: 2 of 5. R3 goes to the SAME conversation `c/6b0c19b0-3c58-83ed-af81-fe0d34ea1c33`; the main chat sends it, NOT this task.
- **FIX:** P0-R2-01 only — doctor.ts LiteLLM import external network path. All six R1 findings CLOSED; do not touch them or the three adapters.

## Sections (check off as saved to disk)
- [x] §1 Fix implemented (doctor.ts doctorEnv + verify-offline doctor phase + regression tests) — files + test evidence
  - `04_source/src/cli/doctor.ts` (+54/−?), `04_source/scripts/verify-offline.mjs`, `04_source/src/cli/cli.test.ts` (3 new tests, 18 total). Build/lint/typecheck pass; `npx vitest run src/cli/cli.test.ts` 18/18 pass (hostile-env real doctor 8.2s).
  - verify:offline run 1 (~22:29–22:32): live core PASS 28/2, runHash `d975d0d5…` UNCHANGED; doctor phase exit 0, 8/8, **0 strace connects, 0 hostname hits** — P0 fix proven at OS level. BUT gate reported FAIL: live suite wall 124.3s > 120s budget (FIX-R1: 108.7s; suite's own time 110.6s, within budget).
  - verify:offline re-run (~22:35–22:38, log `verify-offline-rerun.log`): **PASS** — live run PASS, doctor PASS, 0 external requests, loopback only; suite wall 114.9s (inner 100.8s), doctor 0 connects / 0 hostname hits, VERIFY_OFFLINE_RERUN_EXIT=0 (real code, no pipe). The 124.3s was environmental variance (VM memory pressure; free 451 MB at end of run). Gate NOT weakened. pytest 9.2.0 reinstalled system-wide (`python3 -m pip install --break-system-packages pytest==9.2.0`, verified) — venv already had it.
  - HOW_TO_REPRODUCE.md §3 updated (08_release/ only, untracked — NOT in freeze/ZIP): doctor now sets the var itself; shell var no longer needed for doctor; pytest gate line still sets it for in-process litellm imports.
- [x] §2 Full gates re-run on compliant toolchain (Node 24.22.1 / Python 3.12.3), log saved
  - DONE. Log `gates-fix-r2.log` (18 commands; 17 EXIT=0 + verify:release EXIT=1 expected — see below). Fast: lint, typecheck, **npm test 207/207** (was 204/204; +3 regression tests), test:contract 9/9, test:fixtures 25/25, test:normalizer 65/65. cli-e2e: test:cli **38/38** (was 35/35), test:e2e 12/12. py: pytest **19/19 in 102.16s**. Live: mutations **18/18 detected, clean FPR 0/30**; core run 28 PASS / 2 NOT_APPLICABLE, runHash `d975d0d5…` UNCHANGED; determinism 100/100, hash `cd482cbf…` UNCHANGED. Offline: verify:offline **PASS** — live run PASS, doctor PASS 8/8, **doctor strace 0 connects, 0 hostname hits**, suite 107.6s ≤120s (third consecutive 0-external-connect doctor proof: run 1 + re-run + gates run). Doctor standalone 8/8. verify:s0 S0 PASS (3/3); S0 evidence rewrites reverted (`git checkout -- 07_evidence/s0/`, `S0-EVIDENCE-REVERTED` in log). verify:release EXIT=1 — 8 failed checks, ALL expected: 3 manifest hash + 3 byte-size mismatches = exactly the 3 FIX-R2 source files (doctor.ts, verify-offline.mjs, cli.test.ts) vs the R2 manifest, + SHA256SUMS entry for HOW_TO_REPRODUCE.md (§3 edited) — the manifest/SHA256SUMS are regenerated after the re-freeze. Privacy scan PASS (0).
  - Service restart mid-run (~22:42 GMT): first gates process SIGTERM'd during `contract:run`; system pytest wiped again (reinstalled 9.2.0, verified). Resumed run re-did the live chunk whole; pre-restart results stand (fast/cli-e2e/py/mutations all EXIT=0).
- [ ] §3 Source freeze S3 committed
- [ ] §4 Index + packs regenerated from S3, verify-index 0-mismatch
- [ ] §5 Final freeze F3 committed (diff S3→F3 == exactly the 3 generated files)
- [ ] §6 ZIP + bundle + manifest/SHA256SUMS/docs regenerated; stale-freeze sweep clean
- [ ] §7 Clean-room from F3 ZIP GREEN
- [ ] §8 Drive 08_release updated + verified (MD5+size, ZIP download-back)
- [ ] §9 R3 draft + RESULT.md + paperwork commits

## Notes
- Baseline (pre-fix, this VM): `npm run doctor` passes 8/8 even with a dead proxy + var unset, because the remote fetch fails fast through the dead proxy. The fetch ATTEMPT is still the P0 (clean-room Run 2: check failed `exit null` while the import fetched remote for 17.4s). So the vitest tests pin the env contract deterministically; the OS-level proof is the verify:offline doctor phase (strace, 0 external connects).
- Toolchain: Node v24.22.1, Python 3.12.3, npm 10.9.4, strace present. pytest NOT installed system-wide (VM reboots wipe it) — reinstall before the pytest gate, per FIX-R1 note.
