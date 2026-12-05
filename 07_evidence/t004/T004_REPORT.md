# P040-T004 — OpenAI JavaScript Adapter: evidence report

- **TASK_ID:** P040-T004
- **DATE (UTC):** 2026-12-04 ~07:37–07:45 GMT
- **BASE_COMMIT:** `55f196c`
- **ADAPTER:** `openai-node` — official `openai` JS SDK **7.69.0** (pinned)
- **MODEL PROFILE:** `gpt-4o-mini`
- **STATUS:** PASS — 10/10 openai-node fixtures PASS, 0 EXPECTED_UNSUPPORTED, 0 other

## What was built

- `04_source/src/adapters/openai/openai-adapter.ts` — `runOpenAIAdapter()`
  + `createOpenAIAdapterRunner()` (plan §4.1). Real SDK call path only:
  `client.chat.completions.create()` with public `baseURL` + public
  injected `fetch` against the loopback Mock Provider. Fake key only,
  loopback only, `maxRetries: 0` (public client option) so one fixture
  run is exactly one wire request.
- `04_source/src/adapters/openai/openai-adapter.test.ts` — 13 tests
  (`npm run test:adapter:openai`).
- `04_source/src/adapters/openai/README.md` — mapping + oracle notes.
- `04_source/src/mock-provider/mock-provider.ts` — additive optional
  `respond` selector so the mock can serve one synthetic response per
  fixture; default behaviour unchanged (`npm run verify:s0` still
  S0 PASS 3/3, 0 external requests).

## Per-fixture verdicts (10/10 PASS)

| Fixture | Mode | Response class | Verdict |
|---|---|---|---|
| OPENAI-JSONSCHEMA-BASIC-01 | json_schema | STRUCTURED_TEXT | PASS |
| OPENAI-JSONSCHEMA-NESTED-01 | json_schema | STRUCTURED_TEXT | PASS |
| OPENAI-JSONSCHEMA-STRICT-FALSE-01 | json_schema | STRUCTURED_TEXT | PASS |
| OPENAI-MODE-SWITCH-01 | json_object | JSON_OBJECT_TEXT | PASS |
| OPENAI-RESPONSE-STRUCTURED-TEXT-01 | json_schema | STRUCTURED_TEXT | PASS |
| OPENAI-RESPONSE-TOOL-ARGS-01 | json_tool | TOOL_ARGUMENTS | PASS |
| OPENAI-RESPONSE-JSON-OBJECT-01 | json_object | JSON_OBJECT_TEXT | PASS |
| OPENAI-BOUNDARY-REFUSAL-01 | json_schema | REFUSAL | PASS |
| OPENAI-BOUNDARY-INCOMPLETE-01 | json_schema | INCOMPLETE | PASS |
| OPENAI-BOUNDARY-PROVIDER-ERROR-01 | json_schema | PROVIDER_ERROR | PASS |

Each verdict required all three checks: (1) every fixture
`requestAssertions` hold against the captured wire request; (2) the
full captured request body deep-equals the frozen golden contract body
(method / path / `content-type` + `accept` headers included); (3) the
SDK-parsed result matches the expected response class.

## Verified wire facts (from `openai-adapter-captures.json`)

- `json_schema`: `response_format.type=json_schema`,
  `json_schema.name` = intent `schemaName` verbatim (`"answer"`, and
  `"contact_summary"` for NESTED), `strict` forwarded verbatim
  (`true` / `false`), nested schema forwarded verbatim (title,
  description, nested properties, enums, min/max all intact).
- `json_object`: `response_format.type=json_object`, no `json_schema`
  key present (mode switch confirmed).
- `json_tool`: `tools[0].type=function`, `function.name="answer"`,
  `description="Return the answer as JSON."`,
  `parameters` = intent schema, `strict=true`;
  `tool_choice={type:"function",function:{name:"answer"}}`; no
  `response_format` key present. Golden `tools` / `tool_choice` shape
  (D6 prediction) confirmed exact against openai 7.69.0 — no ADR
  correction needed.
- All requests: `POST /v1/chat/completions`, one request per run,
  headers `content-type: application/json` + `accept:
  application/json` only (allowlisted); no credential header ever
  stored in any observation or evidence file.
- Synthetic responses parsed by the real SDK: structured text
  `{"answer":"yes"}` (finish `stop`); tool arguments
  `{"answer":"yes"}` (finish `tool_calls`); refusal
  `"I can't help with that."` with `content: null`; incomplete
  `{"answer":"ye` with finish `length`; HTTP 500 surfaced as
  `APIError` → `normalizedError { category: "PROVIDER_ERROR", code:
  "internal_error", messageClass: "server_error" }` (the SDK's own
  `code` / `type`).

## Oracle determinations (T004)

- **ADR-004** (`00_control/DECISIONS.md`): the frozen NESTED oracle
  said `name: "answer"` while its intent declares `schemaName:
  "contact_summary"` (copied from BASIC-01). Corrected exactly two
  values (`"answer"` → `"contact_summary"`) in the fixture assertion
  and the golden contract body, with pre-change SHA-256s recorded in
  the ADR. The adapter sends `intent.schemaName` verbatim.
  `npm run test:fixtures` still validates 30/30 after the correction.
- **D9**: the frozen intent carries no `description`, so `json_tool`
  uses the fixed synthetic description the golden predicts.
- **No EXPECTED_UNSUPPORTED**: openai 7.69.0 supports every path the
  10 fixtures exercise through its public API.

## Commands (all exit 0)

- `npm run test:adapter:openai` — 13/13 tests (10 fixture verdicts).
- `npm run test:fixtures` — 25/25 (30/30 fixtures validated).
- `npm test` — 76/76 (4 files; src + compiled `dist/` copies both run,
  pre-existing quirk — `dist/` is gitignored).
- `npm run typecheck` — exit 0.
- `npm run build` — exit 0.
- `npm run verify:s0` — S0 PASS 3/3, 0 external (mock default path
  unchanged by the additive `respond` option; S0 evidence files were
  restored to HEAD afterwards so the T004 diff stays scoped).

## Evidence files

- `07_evidence/t004/openai-adapter-captures.json` — per-fixture wire
  observations (method / path / headers / body / response /
  normalized result-or-error), deterministic, no timestamps, no
  credentials.
- `07_evidence/t004/T004_REPORT.md` — this file.
- Handoff: `03_tasks/handoffs/P040-T004/` (TASK.md, BASE_COMMIT.txt,
  changed_files.txt, diff.patch, commands.txt, stdout.log,
  stderr.log, exit_codes.txt, SHA256SUMS, decisions.md, RESULT.md).
