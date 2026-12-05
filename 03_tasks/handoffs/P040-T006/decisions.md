# P040-T006 — decisions.md

Decisions taken during T006 (full text in `00_control/DECISIONS.md`).

## ADR-008 — ADR-001 resolved: pinned litellm 1.112.1 is NATIVE_PASSTHROUGH for `zai` + `json_schema` (2026-12-04, T006)

- The decisive question. Loopback probe (real `litellm.completion()`,
  model `zai/glm-5.3`, mock on 127.0.0.1): `json_schema` basic, nested
  and `strict:false` intents each produced exactly one
  `POST /chat/completions` whose body carries
  `response_format: {type: "json_schema", json_schema: {name, strict,
  schema}}` verbatim — name, strict flag and schema body all intact.
  No tool fallback, no local rejection, no silent drop. `json_object`
  and `json_tool` (`tools` + forced `tool_choice`) also forward
  verbatim. `strict:true` / `strict:false` both forward (unlike the
  Vercel adapter's D5 drop in ADR-007).
- The 400 case is a *provider* outcome, not a local one: when the mock
  returns HTTP 400 with `code: "unsupported_response_format"`,
  litellm raises `litellm.BadRequestError` (`ZaiException`,
  `status_code` 400), which the runner normalises to
  `EXPLICIT_UNSUPPORTED` — the resolution the boundary fixture pins.
- No fixture or golden change (the golden already records the
  NATIVE_PASSTHROUGH wire shape as its primary contract; the probe
  confirms it). T008 may accept `NATIVE_PASSTHROUGH` for all seven
  `litellm-zai` + `json_schema` fixtures. A silent drop remains a
  `CONTRACT_VIOLATION` in every case.

## ADR-009 — `litellm-zai` NESTED oracle name corrected to `contact_summary` (2026-12-04, T006)

- Same class as ADR-004 (OpenAI NESTED). The frozen oracle for
  `LITELLM-ZAI-JSONSCHEMA-NESTED-01` said
  `response_format.json_schema.name` `"answer"` while its intent
  declares `schemaName: "contact_summary"` (copied from BASIC-01).
  Probe evidence: litellm forwards the name verbatim, so the faithful
  wire request carries `"contact_summary"` — judging it against the
  copied oracle would be a false CONTRACT_VIOLATION.
- Corrected exactly two values, both `"answer"` -> `"contact_summary"`:
  the `body-path-equals` assertion in
  `05_tests/fixtures/clean/litellm-zai-jsonschema-nested-01.json` and
  the `response_format.json_schema.name` field of the NESTED contract
  in `05_tests/golden/litellm-zai.json`. No other field, fixture, or
  golden changes. The runner sends `intent.schemaName` verbatim.
- Pre-change SHA-256: fixture
  `44cdb5173e7bcac433b4e42b72591eb5f42073f8b33e1bf466dcf439e7811e85`;
  golden
  `e666fa31cd51f98c95c655046102690b1715e9c4596e1c81daa9709f7d4d2598`.
  Post-change: fixture
  `dedbe32ce5f30084ca9ca80c78470dcc0f41a88fd770e0ad4606be8417400107`;
  golden
  `e37077d5212599fb72945fb543dffa401c9e3e2a828f353ae4c19ca5caa3e467`.

## Other decisions

- **D6 tools/tool_choice prediction VERIFIED exact** for litellm
  1.112.1 (no correction): `tools` + forced `tool_choice`
  `{type: "function", function: {name: "answer"}}`, no
  `response_format` on the json_tool path; the fixed tool description
  `"Return the answer as JSON."` (D9) is used by the runner.
- **Provider outcome vs. harness failure:** a litellm exception is a
  provider outcome (exit 0, `normalized_error` set) ONLY when it
  carries a real HTTP response from the loopback mock — the attached
  response's request URL must start with the endpoint. Litellm
  synthesises a fake `<Response [500]>` (request URL
  `https://api.openai.com/v1`, empty body) for transport failures, so
  status alone cannot discriminate; a dead endpoint
  (`http://127.0.0.1:1`) is a structured `HARNESS_ERROR` with a
  non-zero exit (verified in both suites).
- **Stdout discipline:** litellm prints a "Give Feedback / Get Help"
  banner to stdout when a call raises (observed on the HTTP 400 path),
  breaking the JSONL protocol. The runner redirects its own stdout to
  a throwaway buffer for the duration of the `litellm.completion()`
  call; only the protocol JSON line is ever printed. This touches no
  litellm code (no monkeypatch).
- **`num_retries=0`** (public `litellm.completion` parameter) so one
  fixture run is exactly one wire request.
- **Refusal / incomplete are normal completions** for litellm (unlike
  the Vercel adapter, which throws): refusal arrives as `content:
  null, refusal: "I can't help with that."`; truncation as
  `finish_reason: "length"` with truncated content. Both are recorded
  in `normalizedResult`; T007's normalizer unifies this later.
- **Node driver shape:** the HTTP request is issued by the Python
  subprocess, so only the test-owned mock can observe it. The Node
  driver (`src/adapters/litellm/litellm-adapter.ts`) takes a
  `getCapture` callback; the observation's request/response envelope
  comes from the mock's real capture and the normalised result/error
  from the runner's stdout. The driver never fabricates a request
  body. The runner's `response_status` is cross-checked against the
  mock's served status inside the driver.
- **S0 evidence files:** the `npm run verify:s0` regression run
  regenerates `07_evidence/s0/` files; they were checked after the run
  and restored to HEAD where unchanged in substance, so the diff stays
  scoped to T006 work (T004/T005 precedent).
