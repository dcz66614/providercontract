# P040-T014 — Freeze, release package, delivery checklist, Drive archive

- **TASK_ID:** P040-T014
- **BASE_COMMIT:** 25b392b
- **INPUT:** T013 FINAL_VERDICT: PASS (0 P0/P1; work commit 9c188f2,
  paperwork def7a33); `npm run verify:release` exit 1 with exactly 3
  failures (release manifest / SHA256SUMS / SBOM absent — F-03); T013
  caveat 1 (privacy scan flags 2 bare prefix-name mentions with no key
  material in T011 report prose + diff.patch).
- **SCOPE:** (1) Freeze commit from the clean T013-complete tree — no
  source/fixture/golden/capture changes after it except release metadata.
  (2) Release package under `08_release/`: source-release.zip (frozen
  tree), RELEASE_MANIFEST.json, SHA256SUMS, sbom.json,
  THIRD_PARTY_NOTICES.md, review packs + screenshots + logs index,
  README / RELEASE_NOTES / USER_GUIDE / HOW_TO_REPRODUCE.
  (3) Privacy-scan fix: prefix flags only with key-like material after
  it; re-run to 0 fake-key + 0 real-credential hits; real-key detection
  proven still live with a synthetic probe.
  (4) Full acceptance re-run on the frozen tree + `sha256sum -c` +
  clean-room `npm ci` + verify:release + full `npm test`.
  (5) Drive archive under folder `P040-providercontract`
  (`1_DhCpKiXB79zaLks506EcNXcnTb6abNd`, release files into its
  `08_release` subfolder `1PioyWaJHscQH2V8yXIKzMozfVfK9LLJI`),
  verified by Drive MD5 + size.
  (6) Delivery checklist in RESULT.md.
- **CONSTRAINTS:** No gate weakening. No GPT final review dispatch —
  construction ends at frozen package + Drive archive + independent
  review, ready for R1. Serial test runs (VM memory tight).
- **OUTPUT:** this handoff (`RESULT.md`, `diff.patch`, `SHA256SUMS`,
  `privacy-scan.mjs`, gate logs); freeze commit + paperwork commit;
  PROGRESS.md T014 line.
