# P040-T008 — Decisions

Recorded in `00_control/DECISIONS.md` as ADR-011 and ADR-012 (see that
file for the full text). Summary:

- **ADR-011 (native-beta mutation, version-dependent):** the book §6.6
  "native mode missing beta Header" mutation cannot be built as a
  capture-transform for the pinned `@ai-sdk/anthropic` 4.0.114 — the
  SDK never sends `anthropic-beta` on the native path (ADR-002/007),
  so removing it is a no-op. The frozen golden (asserts the header
  ABSENT) was re-checked and is correct. The mutation is therefore
  `basis: synthetic` with a `contract_override` (frozen native contract
  + the beta header the book presumes) and a `pre_mutation_observation`
  that must PASS the override; the mutant fails with
  BETA_HEADER_MISSING. Frozen golden untouched; no threshold lowered;
  no mutant deleted.
- **ADR-012 (shape scope + adapter-claim consistency):** text payloads
  are shape-checked only for root type and for properties present in
  both payload and intent schema (frozen NESTED fixtures' synthetic
  `{"answer":"yes"}` does not satisfy the nested schema, so
  missing-required / additional-property are never reported for text);
  tool-call arguments get the full check. The Oracle also derives what
  the adapter itself recorded and compares it with the wire-derived
  category — this layer detects the three mis-normalization mutants
  (PROVIDER_ERROR_AS_SUCCESS, INCOMPLETE_AS_SUCCESS,
  TOOL_CALL_NOT_NORMALIZED).
- **Finding-code mapping** is table-driven in
  `src/oracle/finding-codes.ts` (path + diff kind + mode → code);
  promotions (relocation → FIELD_WRONG_LEVEL, mode-swap subsumption,
  json_tool-as-free-text, missing-ancestor suppression) keep one fault
  to one finding.
- **Contract tests** live under `05_tests/contract/` and run via
  `vitest run --root ..` (vitest's default root cannot see files
  outside `04_source/`); a root `.gitignore` covers the vitest cache
  that run drops under the project root.
- **Determinism** is cross-process: `verify:determinism` spawns 100
  fresh `node` worker processes and requires identical SHA-256.
