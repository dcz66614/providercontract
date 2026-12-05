# P040-T008 — Independent Oracle & 18 Mutations (7h)

- **TASK_ID:** P040-T008
- **BASE_COMMIT:** 6957f2d (T007 handoff; verify with `git log --oneline -1`)
- **Inputs:** PROJECT_BOOK.md §6.3 (diff algorithm) + §6.6 (18 known
  mutations), IMPLEMENTATION_PLAN.md §5 task card P040-T008 + §4.3
  (WireObservation/Report contract), handoffs T003–T007, frozen types
  (`src/core/types.ts`, `fixture-schema.ts`, `response-normalizer.ts`,
  `error-taxonomy.ts`), DECISIONS.md ADR-001–010.
- **Job (T008 only):**
  1. Independent Oracle in `04_source/src/oracle/` (independent path
     comparator per book §6.3: canonicalize JSON keys sorted, arrays
     order-preserving, strict types; Header names lowercased, only
     fixture-listed volatile fields ignored; compare against the
     adapter-specific golden contract's required/forbidden paths,
     values, types, Header rules and capability outcome) + Header
     policy + verdict computation; fixed mutation runner in
     `04_source/src/mutations/`.
  2. EXACTLY 18 deterministic mutation fixtures under
     `05_tests/fixtures/mutations/` (book §6.6, 6 per adapter), each
     producing its expected finding code.
  3. Contract tests under `05_tests/contract/` + npm scripts
     `test:oracle`, `contract:mutations`, `verify:determinism`
     (100-run SHA-256 determinism over fixed captures).
  4. Call the T007 normalizer as
     `normalizeResponse(observation, { mode: fixture.mode })` per
     ADR-010; compare against `expected.responseClass`.
  5. Shape validation is the Oracle's job: valid-JSON-but-wrong-shape
     text must be caught by path/type comparison against the golden
     contract.
- **Hard gates:** 18/18 known-mutation detection with expected finding
  code each; clean false positives ≤1/30; determinism 100/100
  identical SHA-256. If a mutation is not detected, FIRST check
  whether the fixture oracle is wrong; do NOT lower the threshold,
  do NOT delete the mutant. The validator does not cross-check schema
  name vs `schemaName` — the Oracle's golden comparison must catch
  name mismatches. The 7 Vercel `strict:true` intents PASS on the wire
  contract but strictness is unenforced for that adapter — do NOT
  require a strict wire field for vercel-ai-anthropic.
- **Hard constraints:** no third-party SDK source / adapter mapping /
  frozen 30 clean fixture oracle changes (except via ADR); no spec,
  P018/P039, or real user files; no real model/key/egress; fake key
  only; loopback only.
- **Acceptance (all exit 0):** `npm run test:oracle`,
  `npm run contract:mutations`,
  `npm run verify:determinism -- --runs 100`.
