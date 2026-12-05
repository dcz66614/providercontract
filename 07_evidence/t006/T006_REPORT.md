# P040-T006 — LiteLLM Z.AI Adapter — Evidence Report

- **TASK_ID:** P040-T006
- **DATE (UTC):** 2026-12-04 ~07:55–08:10 GMT
- **BASE_COMMIT:** 1c3f270
- **SDK:** litellm 1.112.1 (pinned), Python 3.12.3, model field `zai/glm-5.3`
  (litellm strips the `zai/` provider prefix on the wire: `model: "glm-5.3"`)
- **Transport:** real `litellm.completion()` via public `api_base` to the
  loopback Mock Provider on 127.0.0.1; fake key only
  (`sk-fake-…`, never persisted in any observation or
  evidence file — 0 occurrences in both captures files).

## ADR-001 determination (ADR-008): NATIVE_PASSTHROUGH

Pinned litellm 1.112.1 forwards `response_format: json_schema` verbatim
for `zai/glm-5.3`. Loopback probe + all 10 fixture runs: every
`json_schema` intent produced exactly one `POST /chat/completions`
whose body carries
`response_format: {type: "json_schema", json_schema: {name, strict, schema}}`
with name, strict flag and schema body all intact. No tool fallback, no
local rejection, no silent drop. `json_object` and `json_tool` (`tools`
+ forced `tool_choice`) also forward verbatim. `strict:true` and
`strict:false` both forward (unlike the Vercel adapter's D5 drop).

Wire sample (BASIC-01, captured by the mock):

```json
{
  "model": "glm-5.3",
  "messages": [{"role": "user", "content": "Answer with JSON."}],
  "response_format": {
    "type": "json_schema",
    "json_schema": {
      "name": "answer",
      "strict": true,
      "schema": {
        "type": "object",
        "properties": {"answer": {"type": "string"}},
        "required": ["answer"],
        "additionalProperties": false
      }
    }
  }
}
```

Headers on every run: `content-type: application/json`,
`accept: application/json` (exactly the golden contract).

## The EXPLICIT_UNSUPPORTED resolution (boundary fixture)

The boundary fixture pins the EXPLICIT_UNSUPPORTED resolution through
the *provider* error, not a local refusal: the mock returns HTTP 400
with `code: "unsupported_response_format"` and litellm raises
`litellm.BadRequestError` (`ZaiException`, `status_code` 400), which
the runner normalises to
`normalized_error: {category: "EXPLICIT_UNSUPPORTED", code: "400",
message_class: "BadRequestError"}` with `response_status: 400` and the
full synthetic error envelope as `responseBody`. The request side is
the normal `json_schema` request (verified against the golden body).

## Per-fixture verdicts (10/10 PASS, 0 CONTRACT_VIOLATION)

| Fixture | Mode | Response class | Verdict |
|---|---|---|---|
| LITELLM-ZAI-JSONSCHEMA-BASIC-01 | json_schema | STRUCTURED_TEXT | PASS |
| LITELLM-ZAI-JSONSCHEMA-NESTED-01 | json_schema | STRUCTURED_TEXT | PASS |
| LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01 | json_schema | STRUCTURED_TEXT | PASS |
| LITELLM-ZAI-MODE-SWITCH-01 | json_object | JSON_OBJECT_TEXT | PASS |
| LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01 | json_schema | STRUCTURED_TEXT | PASS |
| LITELLM-ZAI-RESPONSE-TOOL-ARGS-01 | json_tool | TOOL_ARGUMENTS | PASS |
| LITELLM-ZAI-RESPONSE-JSON-OBJECT-01 | json_object | JSON_OBJECT_TEXT | PASS |
| LITELLM-ZAI-BOUNDARY-REFUSAL-01 | json_schema | REFUSAL | PASS |
| LITELLM-ZAI-BOUNDARY-INCOMPLETE-01 | json_schema | INCOMPLETE | PASS |
| LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01 | json_schema | EXPLICIT_UNSUPPORTED | PASS |

Every fixture was judged three ways in both suites: fixture
`requestAssertions` vs. the captured wire request, full captured body
deep-compared to the frozen golden contract, runner-parsed result vs.
the expected response class. Exactly 1 wire request per run
(`num_retries=0`); the mock served each fixture's own synthetic
response.

## Other verified wire facts

- **json_tool:** body carries `tools: [{type: "function", function:
  {name: "answer", description: "Return the answer as JSON.",
  parameters: <intent schema>}}]` and `tool_choice: {type:
  "function", function: {name: "answer"}}`, and no `response_format`
  key. The synthetic tool call parses back as `tool_calls:
  [{id: "call_synth_01", name: "answer", arguments:
  "{\"answer\":\"yes\"}"}]`, `finish_reason: "tool_calls"`.
- **Refusal / incomplete are normal completions** for litellm (unlike
  the Vercel adapter, which throws): refusal arrives as `content:
  null, refusal: "I can't help with that."`, `finish_reason: "stop"`;
  truncation as `finish_reason: "length"` with content
  `'{"answer":"ye'`. Both are recorded in `normalizedResult`.
- **NESTED name (ADR-009):** litellm forwards `schemaName` verbatim,
  so the nested wire request carries `"contact_summary"`; the frozen
  oracle's copied `"answer"` was corrected in the fixture assertion
  and golden contract body via ADR (pre-change hashes in DECISIONS.md
  / handoff SHA256SUMS). All other fixtures declare `"answer"`.
- **D6 tools/tool_choice prediction: VERIFIED exact** for litellm
  1.112.1 — no correction needed.

## Runner robustness findings (both fixed in the runner, not in tests)

1. **litellm prints a "Give Feedback / Get Help" banner to stdout
   when a call raises** (observed on the HTTP 400 path), which broke
   the JSONL protocol (3 stdout lines instead of 1). The runner now
   redirects its own stdout to a throwaway buffer for the duration of
   the `litellm.completion()` call; only the protocol JSON line is
   ever printed. This touches no litellm code.
2. **litellm synthesises a fake `<Response [500]>` for transport
   failures** (request URL `https://api.openai.com/v1`, empty body,
   `status_code` 500), so status alone cannot tell a provider outcome
   from a dead endpoint. The runner recognises a provider outcome
   only when the attached response's request URL starts with the
   loopback endpoint; anything else is a structured `HARNESS_ERROR`
   with a non-zero exit. Verified: unreachable endpoint
   (`http://127.0.0.1:1`) exits non-zero in both suites and is never
   reported as success.

## Commands (all from `04_source/`)

- `python3 -m pytest adapters/litellm-python/tests -q` — exit 0,
  19 passed (17 runner + 2 S0), ~95s
- `npm run test:adapter:litellm` — exit 0, 16/16 vitest tests,
  10/10 fixture verdicts PASS, ~85s
- `npm run test:fixtures` — exit 0, 25/25 (30/30 fixtures validate
  after ADR-009)
- `npm run typecheck` — exit 0
- `npm run build` — exit 0
- `npm run test:adapter:openai` — exit 0, 13/13 (regression)
- `npm run test:adapter:vercel-anthropic` — exit 0, 16/16 (regression)
- `npm run verify:s0` — exit 0, S0 PASS 3/3 (regression)

## Evidence paths

- `07_evidence/t006/litellm-adapter-captures.json` — Node-side
  per-fixture WireObservations (10 PASS)
- `07_evidence/t006/litellm-runner-captures.json` — Python-side
  per-fixture observations (10 PASS)
- `07_evidence/t006/T006_REPORT.md` — this report
- `03_tasks/handoffs/P040-T006/` — handoff (TASK.md, BASE_COMMIT.txt,
  changed_files.txt, diff.patch, commands.txt, stdout.log,
  stderr.log, exit_codes.txt, SHA256SUMS, decisions.md, RESULT.md)
