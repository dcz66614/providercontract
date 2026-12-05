# P040-T013 — Fix T012 findings F-01–F-12 + FIX-01, independent re-review

- **TASK_ID:** P040-T013
- **BASE_COMMIT:** e01489f
- **INPUT:** T012 independent review (`06_reviews/independent-review/REVIEW_REPORT.md`,
  FINAL_VERDICT: PASS, 0 P0 / 0 P1, P2×4, P3×8) + open P3 card
  `03_tasks/P040-T011-FIX-01.md`.
- **SCOPE:** Fix every T012 finding that can be fixed safely (F-01, F-02, F-04,
  F-05/FIX-01, F-06–F-12); F-03 (release manifest / SHA256SUMS / SBOM) stays
  with T014 — no release artifacts created. No fixture JSON, golden file, or
  frozen capture touched; no gate weakened; no ADR conclusion changed (new
  ADRs ADR-017–ADR-020 record the behaviour changes).
- **REGRESSION GUARDRAILS:** `npm run lint` exit 0; `npm run typecheck` exit 0;
  `npm test` 204/204; `npm run test:contract` 9/9; `npm run test:fixtures`
  25/25; `npm run test:e2e` 12/12; `npm run verify:offline` PASS;
  `npm run verify:determinism` 100/100 hash
  `cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b`;
  `npm run contract:mutations` 18/18, clean FPR 0/30; `npm run contract:run`
  clean 30/30 (28 PASS / 2 NOT_APPLICABLE) runHash
  `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c`;
  `npm run doctor` 8/8; pytest 19/19; `npm run verify:release` still exit 1
  with exactly the same 3 failures (manifest / SHA256SUMS / SBOM absent).
- **REGRESSION-TEST NOTE:** new regression assertions are folded into existing
  `it` blocks (normalizer + Oracle tests) and into `npm run lint` itself
  (built-in self-test), so the frozen 204-test baseline is unchanged — no test
  was added, deleted, or renumbered. See RESULT.md §6.
- **OUTPUT:** this handoff (`RESULT.md`, `gates-fast.log`, `evidence/`,
  `diff.patch`, `SHA256SUMS`, `decisions.md`); work commit + paperwork commit.
