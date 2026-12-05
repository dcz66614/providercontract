# LiteLLM Z.AI adapter (T006)

Node-side driver for the isolated Python runner
(`adapters/litellm-python/runner.py`), which drives the real `litellm`
1.112.1 `completion()` public API via public `api_base` against the
loopback Mock Provider.

## Mapping (intent -> litellm call)

| Mode | Wire shape |
|---|---|
| `json_schema` | `response_format: {type: "json_schema", json_schema: {name, strict, schema}}`, name verbatim from `intent.schemaName` |
| `json_object` | `response_format: {type: "json_object"}` |
| `json_tool` | one function tool named after `intent.schemaName` (`parameters` = intent schema, description `"Return the answer as JSON."`), forced via `tool_choice: {type: "function", function: {name}}`; no `response_format` |

## Determined answers

- **ADR-001 / ADR-008 — NATIVE_PASSTHROUGH.** Pinned litellm 1.112.1
  forwards `response_format: json_schema` verbatim for `zai/glm-5.3`
  (name, strict, schema all intact; `strict:true` and `strict:false`
  both forward). No tool fallback, no local rejection, no silent drop.
  The HTTP 400 explicit-unsupported outcome is a *provider* error:
  the mock returns 400 with `code: "unsupported_response_format"`
  and litellm raises `BadRequestError` (`ZaiException`, status 400),
  which the runner normalises to `EXPLICIT_UNSUPPORTED`.
- **ADR-009 — NESTED oracle name.** The frozen oracle said
  `response_format.json_schema.name` `"answer"` while the intent
  declares `schemaName: "contact_summary"` (copied from BASIC-01,
  same class as ADR-004). Litellm forwards the name verbatim, so the
  fixture assertion and golden contract body were corrected to
  `"contact_summary"` via ADR.
- **Refusal / incomplete are normal completions** for litellm (unlike
  the Vercel adapter, which throws): refusal arrives as
  `content: null, refusal: "I can't help with that."`,
  `finish_reason: "stop"`; truncation as `finish_reason: "length"`
  with truncated content. Both are recorded in `normalizedResult`,
  not as errors.
- **Transport failures are harness errors, not provider errors.**
  Litellm synthesises a fake `<Response [500]>` (request URL
  `https://api.openai.com/v1`, empty body) for connection failures,
  so the runner recognises a provider outcome only when the attached
  response's request URL starts with the loopback endpoint; anything
  else exits non-zero as `HARNESS_ERROR`.
- **Stdout discipline.** Litellm prints a "Give Feedback / Get Help"
  banner to stdout when a call raises. The runner redirects its own
  stdout to a throwaway buffer for the duration of the
  `litellm.completion()` call so stdout carries exactly one JSONL
  line per input line. This touches no litellm code.
- **`num_retries=0`** (public `litellm.completion` parameter) so one
  fixture run is exactly one wire request.

## Files

- `litellm-adapter.ts` — Node driver: spawns the venv Python runner
  (JSONL), merges the mock's real wire capture with the runner's
  parsed result into a `WireObservation`.
- `litellm-adapter.test.ts` — `npm run test:adapter:litellm` (16
  tests: 10 fixture verdicts + identity + ADR-001 drop check +
  strict:false check + harness-error check + roll-up).
- `adapters/litellm-python/runner.py` — the Python runner (plan §4.4).
- `adapters/litellm-python/tests/test_runner.py` — Python tests
  (17 tests: 10 fixture verdicts + ADR-001 + json_tool shape +
  4 harness-error tests + roll-up).
- `07_evidence/t006/` — `litellm-adapter-captures.json` (Node
  observations), `litellm-runner-captures.json` (Python observations),
  `T006_REPORT.md`.
