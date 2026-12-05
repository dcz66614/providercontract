# P040-T009 — decisions

- **ADR-013** (`contract:mutations` routes through the CLI): T008 shipped
  `contract:mutations` as `node scripts/run-mutations.mjs`. T009's `mutations`
  command does the same judgement plus a report pair, so the npm script now
  runs `node scripts/provider-contract.mjs mutations`. The CLI reuses the
  T008 runner unchanged and still writes the same two T008 evidence files;
  verified byte-identical to the committed T008 files.
  `scripts/run-mutations.mjs` is kept on disk (unused).
- **ADR-014** (run-report shape): a run report keeps
  `schema_version: "provider-contract.report/v1"` and wraps the frozen
  per-fixture reports in a `results` array, with run-level `status` /
  `summary` / `adapters` / `durationMs` / `runHash` / `selfHash`. Each
  entry carries the full Oracle verdict, the wire observation (null for
  NOT_APPLICABLE), its duration, and an optional `harnessError`. Mutation
  reports use the same shape with `suite: "mutations"` plus
  `mutationSummary`; entry identity is `mutation_id` (several mutants
  share one base fixture). `compare` ignores run metadata and exits 0
  only when verdicts and finding codes are identical.
- **Bugs fixed in own code during T009:** (1) `defaultPaths()` resolved
  one level too shallow from `dist/cli`; (2) doctor's litellm check used
  `litellm.__version__`, which pinned litellm 1.112.1 does not expose —
  now a bare import; (3) `verify-report` wrongly rejected mutation
  reports on duplicate base `fixture_id` — fixed via `mutation_id`
  identity; (4) `test:cli`'s `beforeAll` ran `npm run build` with the
  10s default hook timeout and timed out under parallel load — the
  script now builds first, the hook only asserts `dist/` exists.
- **Not changed:** Oracle comparison semantics, adapter wire mappings,
  frozen types/fixtures/goldens, spec files. No new dependencies.
