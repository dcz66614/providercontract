## ADR-004 — OPENAI-JSONSCHEMA-NESTED-01 oracle name corrected to `contact_summary` (2026-12-04, T004)

- **Context:** The frozen oracle for `OPENAI-JSONSCHEMA-NESTED-01`
  contradicts its own intent. The fixture's `intent.schemaName` is
  `"contact_summary"` (and the schema itself carries
  `"title": "ContactSummary"`), but the fixture's request assertion
  (`$.response_format.json_schema.name` == `"answer"`) and the golden
  contract body (`response_format.json_schema.name` == `"answer"`) were
  copied verbatim from `OPENAI-JSONSCHEMA-BASIC-01`, whose intent
  schemaName genuinely is `"answer"`. A faithful adapter maps
  `intent.schemaName` verbatim onto the wire — hard-coding `"answer"`
  for this fixture would be faking the golden, and judging the
  faithful wire request against the copied oracle would be a false
  CONTRACT_VIOLATION. All nine other openai-node fixtures are
  consistent (their intents all declare schemaName `"answer"`).
- **Decision:** Correct exactly two values, both `"answer"` ->
  `"contact_summary"`: (1) the `body-path-equals` assertion on
  `$.response_format.json_schema.name` in
  `05_tests/fixtures/clean/openai-jsonschema-nested-01.json`; (2) the
  `response_format.json_schema.name` field of the
  `OPENAI-JSONSCHEMA-NESTED-01` contract in
  `05_tests/golden/openai-node.json`. No other field, fixture, or
  golden changes. The adapter sends `intent.schemaName` verbatim for
  every fixture; T008 compares against the corrected golden.
- **Pre-change SHA-256:** fixture
  `1c4400955b09285dc94871d60fd2870a207902455169ae6a0bc2730f1a81dbb1`;
  golden
  `d6be2282980ca8bc23327471ff3f76efdfec8df8e45dd01736d5477ff5c55634`.
  Post-change hashes are recorded in the T004 handoff SHA256SUMS.
- **Consequence:** `npm run test:fixtures` still validates 30/30
  (the validator does not cross-check name vs. schemaName — that gap
  is noted for T008, not silently patched here); the T004 adapter
  test judges NESTED against the corrected oracle and passes on the
  faithful wire request.

## D9 — `json_tool` tool description is a fixed synthetic string (2026-12-04, T004)

- The frozen fixture intent (`ContractFixture.intent`) carries no
  `description` field, but the frozen golden predicts the function
  description `"Return the answer as JSON."` (D6 prediction, verified
  exact by T004 against openai 7.69.0 — the SDK forwards `tools`
  verbatim, so the golden shape holds as written, no ADR correction
  needed). The adapter therefore uses that fixed synthetic string for
  every `json_tool` call; the rule is stated in
  `src/adapters/openai/openai-adapter.ts`, not hidden in the test.
