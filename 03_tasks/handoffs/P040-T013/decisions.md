# P040-T013 — decisions (summary; full text in 00_control/DECISIONS.md ADR-017–ADR-020)

- **ADR-017 (F-04):** run-report entries gain additive optional
  `droppedIntentFields: string[]`. The ADR-007 exception is recorded
  explicitly against book §3.3 (vercel `strict:true` drop is a documented
  SDK limitation, not a CONTRACT_VIOLATION; exception covers exactly this
  adapter + field). ADR-014 amended additively only; runHash unchanged.
- **ADR-018 (F-02):** normalizer REFUSAL/INCOMPLETE branch: adapter error
  contradicting a clean success wire → HARNESS_ERROR (inconclusive).
  Fallback to the adapter category kept only when the wire is not a clean
  success envelope. ADR-010 amended by addendum only.
- **ADR-019 (F-09):** `verify:offline` outputs move to git-ignored
  `04_source/artifacts/verify-offline/`; committed
  `07_evidence/runtime_logs/` files are frozen T011 snapshots.
- **ADR-020 (F-01):** lint `no-external-url` uses a string-aware comment
  stripper + a self-test on every invocation; gate strictly stronger, no
  allowlist added. Known limitation: regex literals containing `//` are not
  specially recognised (none in the tree today).
- **F-05 privacy-scan caveat:** the 2 bare prefix-name mentions in T011's
  own report/diff are false positives of the strict prefix scan; the scan
  was NOT tightened to manufacture a pass. Suggested for T014: require key
  material after the prefix.
- **F-12:** runner omits `response_status` on success (SDK exposes none —
  probed) rather than fabricating 200; Node driver remains the status
  authority via its mock capture.
- **Regression-test counts:** new assertions folded into existing `it`
  blocks / the lint gate itself, so `npm test` stays 204/204 and pytest
  19/19 (see RESULT.md §6).
- **S0 evidence:** `verify:s0` re-run PASS; its regenerated files were
  reverted to keep T002's frozen record intact.
