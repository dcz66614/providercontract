# P040-T014 — Freeze, release package, delivery checklist, Drive archive — RESULT

- **TASK_ID:** P040-T014
- **STATUS:** DONE — frozen package + Drive archive complete, ready for R1
- **BASE_COMMIT:** 25b392b
- **FREEZE_COMMIT:** cc1fc95 (`P040-T014: freeze T013-complete tree + tightened privacy scan`)
- **DATE (UTC):** 2026-12-04 ~11:27–11:52 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`
- **INPUT:** T013 FINAL_VERDICT: PASS (0 P0/P1; work 9c188f2, paperwork def7a33);
  `npm run verify:release` exit 1 with exactly 3 failures (manifest /
  SHA256SUMS / SBOM absent — F-03); T013 caveat 1 (privacy scan flags 2 bare
  prefix-name mentions with no key material).

## 1. Freeze

- Freeze commit **cc1fc95**, from the clean T013-complete tree. No source,
  fixture, golden, or capture change after it — only release metadata in
  `08_release/` and this handoff.
- The freeze commit adds only the T014 handoff skeleton + tightened privacy
  scan (`03_tasks/handoffs/P040-T014/{TASK,BASE_COMMIT,privacy-scan.mjs,
  privacy-scan.log,privacy-scan-selftest.log,privacy-scan-broad.log}`).
- Working tree after all gate re-runs is clean except the intended
  untracked `08_release/` + this handoff. One revert was needed, same as
  T013: `verify:s0` re-run rewrote `07_evidence/s0/*` (timestamps/baseCommit
  only); reverted with `git checkout -- 07_evidence/s0/` — T002's frozen S0
  record is intact, the S0 PASS re-run is recorded in §3 instead.

## 2. Release package (`08_release/`, 18 files)

| Item | Identity |
|---|---|
| `source-release.zip` | **4,422,356 bytes, SHA-256 `9eec053afee6f7a2e6ff47d4133b8cb1185fe87dc90f0dd4a91923f246b464a5`, 377 files**, prefix `p040-providercontract/` |
| `RELEASE_MANIFEST.json` | SHA-256 `9d3d8ed1774fcdefbb0be832a5d029e3f550141c15876166698a31def89fe647`; freeze commit, ZIP identity, 138-file release source set + full 377-file ZIP inventory (per-file SHA-256), lockfile pins, gate results, T012/T013 verdicts |
| `SHA256SUMS` | 17 entries (every file in `08_release/` except itself); `sha256sum -c SHA256SUMS` exit 0 |
| `sbom.json` | CycloneDX, 212 components: **152 npm + 60 Python**, name/version/license each |
| `THIRD_PARTY_NOTICES.md` | License notices for all 212 deps |
| `README.md` / `RELEASE_NOTES.md` / `USER_GUIDE.md` / `HOW_TO_REPRODUCE.md` | Release docs per plan §3/§12 |
| `review/` | `REVIEW_INDEX.md` (329 files), `REVIEW_PACK_01.md`, `REVIEW_PACK_02.md`, independent `REVIEW_REPORT.md` (T012) |
| `screenshots/` | 4 real T010 PNGs (desktop-matrix, narrow-matrix, failure-detail, mutation-lab) |
| `logs/LOGS_INDEX.md` | Index of evidence + run logs inside the ZIP |

- ZIP built with `git archive --format=zip --prefix=p040-providercontract/
  -o 08_release/source-release.zip cc1fc95`. Verified: ZIP file list ==
  `git ls-files` at cc1fc95 (377 files, no extras, no omissions); every ZIP
  entry's SHA-256 matches `RELEASE_MANIFEST.json` `zipInventory` (377/377);
  `testzip()` clean (no CRC errors).
- ZIP excludes `node_modules/`, `dist/`, `dist-web/`, `04_source/artifacts/`,
  `test-results/`, `.venv/`, `.git/` (all untracked/ignored; nothing tracked
  was excluded).
- **Count note:** the brief said "108 npm packages per package-lock"; the
  lock actually holds **152 entries** (99 non-optional + 53 optional
  platform packages: @esbuild/*, @rollup/*, fsevents). The SBOM lists all
  152 — nothing hidden. Python is exactly 60 as briefed.

## 3. Privacy-scan fix (T013 caveat 1) — CLOSED

- **Rule change** (`03_tasks/handoffs/P040-T014/privacy-scan.mjs`, committed
  in the freeze commit): the old rule
  `/sk-live|sk-proj-|sk-ant-[A-Za-z0-9]{8,}/` flagged the bare prefix names
  `sk-live` and `sk-proj-` with NO key material (regex alternation). The new
  rule is `/(?:sk-live[-_]|sk-proj-|sk-ant-)[A-Za-z0-9_-]{8,}|
  sk_live_[A-Za-z0-9]{8,}/` — a prefix flags only when followed by ≥8 chars
  of key-like material. Real keys are far longer (OpenAI `sk-proj-` + ~20–58
  chars; Anthropic `sk-ant-api03-` + ~93 chars; Stripe `sk_live_` + 24+),
  so real-credential detection is NOT weakened.
- **Gate re-run (T011 scope, 84 files): PASS — fake-key literals 0,
  real-credential hits 0** (`privacy-scan.log`, exit 0). The old rule on the
  same scope gave 0 fake / 2 real-prefix (the two bare mentions in T011's
  report prose + its diff.patch) — the fix removes exactly those 2.
- **Self-test:** a synthetic real-looking key
  (`sk-proj-` + 40 key-like chars) in a probe file still flags
  (realKeyHits=1, exit 1 as designed; `privacy-scan-selftest.log`).
- **Broad sweep (informational, `--extra-root` over all handoffs + reviews
  + 08_release, 251 files): real-credential hits 0; fake-key literal hits
  33** — all 33 are quotes of the project's single sanctioned fake
  placeholder value in historical records: diff.patch files of
  T002/T004/T005/T006/T012/T013 (the diffs record the source lines that
  introduced the placeholder), T012 `commands.txt`, `REVIEW_PACK_02.md`,
  `REVIEW_REPORT.md`. Those are historical records, not credentials, not in
  any observation/log/capture, and diff.patch files cannot be edited without
  falsifying the record. No T011 evidence file was edited. This is
  documented, not hidden; the defined T011-scope gate is 0/0.

## 4. Licenses — re-verified, 0 copyleft

- Every license re-verified per package at the pinned version: installed
  `node_modules/*/package.json` where present, else npm registry; PyPI JSON
  at the pinned version for Python (`build-release.py`, log
  `build-release.log`).
- **0 GPL/AGPL dependencies; 0 unknown/lookup-failed licenses.**
  Distribution: MIT 156, Apache-2.0 28, BSD-3-Clause 10, ISC 5, PSF-2.0 2,
  BSD License 2 (as declared on PyPI), CC-BY-4.0 1, (AFL-2.1 OR BSD-3-Clause)
  1, Apache-2.0 AND MIT 1, MPL-2.0 1, Apache-2.0 OR BSD-2-Clause 1, Dual
  License 1 (python-dateutil, as declared on PyPI), Apache-2.0 AND
  CNRI-Python 1 (regex), MIT OR Apache-2.0 1, MPL-2.0 AND MIT 1.
- Pinned SDKs: openai 7.69.0 Apache-2.0, ai 7.1.0 Apache-2.0,
  @ai-sdk/anthropic 4.0.114 Apache-2.0, litellm 1.112.1 MIT; TypeScript
  5.9.3, React 19.3.1, Vite 7.3.8, Vitest 5.1.2, Playwright 1.65.2 — all
  pins verified against the lockfiles by the generator (asserted) and by
  `verify:release`.

## 5. Gate re-run log — full acceptance set on the frozen tree (all exit 0)

`03_tasks/handoffs/P040-T014/gates-t014.log` (serial, one suite at a time).

| Gate | Result |
|---|---|
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | **204/204** (10 files) |
| `npm run test:contract` | **9/9** |
| `npm run test:fixtures` | **25/25** |
| `npm run test:e2e` | **12/12** Playwright |
| `npm run test:cli` | **35/35** (includes build) |
| `npm run test:normalizer` | **65/65** |
| pytest (`LITELLM_LOCAL_MODEL_COST_MAP=true python3 -m pytest adapters/litellm-python/tests -q`) | **19/19** in 107.1s |
| `npm run contract:mutations` | **18/18 detected**, clean FPR **0/30** |
| `npm run contract:run -- --suite core` | clean **30/30 (28 PASS / 2 NOT_APPLICABLE)**, runHash `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c` — **UNCHANGED** |
| `npm run verify:determinism -- --runs 100` | **100/100 identical**, hash `cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b` — **UNCHANGED** |
| `npm run verify:offline` | **PASS** — live run PASS, strace 14 connects all `127.0.0.1`, 0 external-hostname hits |
| `npm run doctor` | **8/8** |
| `npm run verify:s0` | **S0 PASS** (evidence reverted afterwards, §1) |
| `npm run verify:release` | **exit 0 — all 12 checks passed (138 release files)** — F-03 CLOSED |
| `sha256sum -c SHA256SUMS` (in `08_release/`) | **17/17 OK**, exit 0 |
| Privacy scan (tightened) | **PASS 0/0**, exit 0 (§3) |

No gate was weakened. No hash moved: runHash and determinism hash are
byte-identical to the T012/T013 baselines.

## 6. Clean-room check — PASS (after correcting the procedure)

`03_tasks/handoffs/P040-T014/cleanroom.log`. The naive copy failed twice
first, and both failures are properties of the packaging, not lockfile
drift — the corrected procedure is now documented in
`08_release/HOW_TO_REPRODUCE.md` §2:

1. **First attempt (bare `git archive` extraction):** `verify:release`
   exit 1 (4 fails: `git ls-files` fails — not a git repo; manifest /
   SHA256SUMS / SBOM absent — release metadata lives beside the ZIP, not
   inside it) and `npm test` 175 passed / 14 failed / 15 skipped — the 14
   litellm failures are `venv python missing` (`.venv/` is git-ignored and
   not in the frozen tree).
2. **Retry 1 (with `08_release/` copied + `git init && git add -A` + venv
   rebuilt from `requirements.lock`):** `npm ci` exit 0, `verify:release`
   exit 0 (12 checks), `npm test` 189 passed / 15 skipped / 0 failed but
   exit 1 — the single failing assertion is `cli.test.ts:127`, which asserts
   `dist/cli/main.js` exists ("The built-CLI test below needs dist/;
   `test:cli` builds first").
3. **Retry 2 (+ `npm run build` before `npm test`):** `npm run build`
   exit 0, **`npm test` 204/204 (10 files), exit 0**.
- Final clean-room result: `npm ci` exit 0, `verify:release` exit 0,
  `npm test` **204/204**. The clean-room copy
  (`~/workspace/tmp/p040-cleanroom-T014/`, 578 MB) was removed after
  verification; the log is the evidence.
- One doc-sync note: `HOW_TO_REPRODUCE.md` was edited twice during the
  clean-room (to record the corrected procedure); after the last edit the
  updated file + regenerated SHA256SUMS were re-copied into the clean-room
  and `verify:release` + `sha256sum -c` re-run there — both exit 0. The
  workdir `08_release/` state is the verified one.

## 7. Drive archive — 18/18 verified

- Folder `P040-providercontract` id `1_DhCpKiXB79zaLks506EcNXcnTb6abNd`;
  release files uploaded into its existing `08_release` subfolder id
  `1PioyWaJHscQH2V8yXIKzMozfVfK9LLJI` (listing pulled BEFORE uploading;
  the subfolder was empty — no overwrite, no conflict).
- All 18 files uploaded (`drive-upload.log`, every upload exit 0) and
  verified against a fresh Drive listing by **MD5 + size: 18/18 OK**
  (`drive-list-after.json`).
- Download-back proof: `desktop-matrix.png` re-downloaded via
  `files get --params '{"fileId":"1qIT0ebCKx7uSIv57Y7GRaMN-FhT2MJsz",
  "alt":"media"}' -o <path>` — MD5 `b3f727a11914774ce6083cd06f890d5e`
  byte-identical to local. (Note: `files get` without `-o` returns JSON
  files re-serialized by the CLI, so byte comparison must use a binary
  file or the `-o` path; the manifest download was verified by content
  instead, and every file's MD5+size already matches Drive metadata.)

| File | Drive id | MD5 |
|---|---|---|
| source-release.zip | `1z7QGGIcZAgo9PXNuNcB-um4G09Xui_pH` | `5619082d2b7b9cf0762771240bd9d8f1` |
| RELEASE_MANIFEST.json | `1_WUfq55KdEsDgLVuj9eNXd_l-ec44v5X` | `51f7651ac0bd43a4dc10b4af6f486549` |
| SHA256SUMS | `1Sk0I_STsxkhhA9csGtU7Llw_lNZc0jIx` | `c516ffef0743f7db89cf4aaf720ada45` |
| sbom.json | `1Mf0QUNmlQaXTLsbOlNIfTpc-XTzt4Cif` | `f64e5bd2d1177091cb46437728534f0d` |
| THIRD_PARTY_NOTICES.md | `1A5PnrwclgnpdXJSfoqhP28t8da_lW4IB` | `ac33411317423d58d93ebda0b180bf52` |
| README.md | `1xrbn5v7fHXY-YN7e-n5_Cpdh3QnUA_4x` | `6de32ad7e5d1d8cb0f113be20d08dbc9` |
| RELEASE_NOTES.md | `1hvavU6kzrsDt4sEvK9IrI58Z5Zp_5VWb` | `2bf79167787c40a0e0767265d673f84f` |
| USER_GUIDE.md | `1VHqq-gyCc1iZMvdGDIHUAV0a5blc_aGY` | `408decc4cdf6e2d9c8f6226809a2cefb` |
| HOW_TO_REPRODUCE.md | `11eC3aVMDV3kiPC4U1e7L78z-QVFT_SVq` | `64cfe4c837bbb90a6c5f9d068b8e8014` |
| review/REVIEW_INDEX.md | `1c_kuW2LKkgm9M3X7OduqS5mOf8z15ykB` | `ba9ba89145691ffb34a85257db470072` |
| review/REVIEW_PACK_01.md | `1kqoifzoeusfInE0xFGBFNIj0koCB20PI` | `4377073f34ee96c6c6edd5e2fdcc617a` |
| review/REVIEW_PACK_02.md | `1fA5zPEayKF3cEchaYXjwhYSHJmlBpuFR` | `51516fcc5f8f5d23c831646c8efee146` |
| review/REVIEW_REPORT.md | `1ACZHj8wd1EnA2Dz3t6bk3f8AGcL04jYa` | `3012fbf2542f0e3f77cb1cf5cef04b5e` |
| logs/LOGS_INDEX.md | `1DVwCEaFdWZBr8Bfv4CFQtnx4iS9Sr91H` | `a991a0ffd09d075f44591d571834bc03` |
| screenshots/desktop-matrix.png | `1qIT0ebCKx7uSIv57Y7GRaMN-FhT2MJsz` | `b3f727a11914774ce6083cd06f890d5e` |
| screenshots/narrow-matrix.png | `1pXGpS9ocAY0oNIHpjc8MmxUTk72b9Tmb` | `86532fdf52671016a85e4777b74ca701` |
| screenshots/desktop-failure-detail.png | `1gzaWRrfaRwNgs9Q2HHeWoH5WwZaQl6Ve` | `3d9c94c900c434f40cf9081ad185dbe5` |
| screenshots/desktop-mutation-lab.png | `1kWP-ax2nV5rA2gUQ09O9rfHIRsTWvIUf` | `5f12c84924b0667328e7f7841eca8b3f` |

Verdicts archived: T012 FINAL_VERDICT: PASS in `review/REVIEW_REPORT.md`
(and `RELEASE_MANIFEST.json` / `RELEASE_NOTES.md`); T013 FINAL_VERDICT:
PASS in `RELEASE_MANIFEST.json` / `RELEASE_NOTES.md` and in the ZIP at
`03_tasks/handoffs/P040-T013/RESULT.md`.

## 8. Delivery checklist

- [x] Freeze commit `cc1fc95` recorded; ZIP built from exactly that tree
  (377 files, list == `git ls-files`, per-file SHA-256 verified vs manifest)
- [x] ZIP identity: 4,422,356 bytes, SHA-256
  `9eec053afee6f7a2e6ff47d4133b8cb1185fe87dc90f0dd4a91923f246b464a5`, 377 files
- [x] `RELEASE_MANIFEST.json` present, valid, covers the 138-file release
  source set + 377-file ZIP inventory
- [x] `SHA256SUMS` present, 17/17 OK
- [x] `sbom.json` present (152 npm + 60 Python), 0 GPL/AGPL, 0 unknown
- [x] `THIRD_PARTY_NOTICES.md` present
- [x] `verify:release` exit 0 (12 checks) — F-03 CLOSED
- [x] Full test results (§5): 204/204, 9/9, 25/25, 12/12, 35/35, 65/65,
  pytest 19/19, mutations 18/18 FPR 0/30, live 30/30 runHash unchanged,
  determinism 100/100 hash unchanged, offline PASS, doctor 8/8, S0 PASS
- [x] Clean-room `npm ci` exit 0 + `verify:release` exit 0 + `npm test`
  204/204 (§6)
- [x] Drive archive 18/18 MD5+size verified + download-back byte-identical
  (§7)
- [x] Privacy scan tightened, gate PASS 0/0, real-key detection proven live
  (§3)
- [x] Review packs + report + 4 screenshots + logs index in the package (§2)

## 9. Known limitations carried (not fixed)

- Windows NOT_TESTED (all verification on Linux, Node 24.22.1 / Python 3.12.3).
- Vercel `strict:true` unenforced — silently dropped by the SDK, recorded
  as `droppedIntentFields: ["strict"]` (ADR-007 / ADR-017).
- F-12: LiteLLM runner omits `response_status` on success when the SDK
  exposes none; the Node driver takes the status from its own mock capture.
- T012 limitation L-2 carries: fixture/golden programmatic validation and
  opening of PNG/DOCX evidence were not part of the independent review.
  The clean-room `npm ci` check T012 lacked is now done and passed (§6).
- T012 limitation (clean-room) is the only one this task closes; the
  others carry to R1 as stated limitations.

## 10. Files changed / evidence

- Freeze commit cc1fc95: 6 files (handoff skeleton + privacy scan).
- Paperwork commit (this handoff): `08_release/` (18 files) +
  `03_tasks/handoffs/P040-T014/` (TASK.md, BASE_COMMIT.txt,
  privacy-scan.mjs + 3 logs, build-release.py + build-release.log,
  run-gates.sh, gates-t014.log, cleanroom.log, drive-upload.log,
  drive-list-after.json, diff.patch, SHA256SUMS copy, changed_files.txt,
  commands.txt, exit_codes.txt, decisions.md, RESULT.md) + PROGRESS.md
  T014 line. See `changed_files.txt` and `diff.patch` (freeze diff
  25b392b..cc1fc95).
- **NEXT_TASK_READY:** Yes — construction is complete. The frozen package +
  Drive archive + independent review are ready for R1 (GPT final review,
  not started by this task per the brief).
