# OpenAI JavaScript adapter — `openai-node` (T004)

Drives the official `openai` JS SDK (pinned **7.69.0**) through its public
call path only: `client.chat.completions.create()` with a public `baseURL`
pointing at the loopback Mock Provider and a public injected `fetch` that
records the wire call. No hand-built requests, no SDK internals, no real
model, no real key (fixed fake `sk-fake-s0-providercontract`), loopback
only.

## Files

- `openai-adapter.ts` — `runOpenAIAdapter(fixture, localEndpoint)` and
  `createOpenAIAdapterRunner()` (plan §4.1 `AdapterRunner`).
- `openai-adapter.test.ts` — `npm run test:adapter:openai` (13 tests:
  10 fixture verdicts + runner identity + fixture/golden coverage +
  verdict roll-up). Writes per-fixture wire observations to
  `07_evidence/t004/openai-adapter-captures.json`.

## Intent → SDK mapping

| mode | SDK call |
|---|---|
| `json_schema` | `response_format: { type: "json_schema", json_schema: { name: intent.schemaName, strict: intent.strict, schema } }` |
| `json_object` | `response_format: { type: "json_object" }` (no schema) |
| `json_tool` | `tools: [{ type: "function", function: { name, description: "Return the answer as JSON.", parameters: schema, strict } }]`, `tool_choice: { type: "function", function: { name } }` (no `response_format`) |

All runs send the frozen synthetic prompt `"Answer with JSON."` and
model `gpt-4o-mini`. Retries are disabled (`maxRetries: 0`, public
client option) so one fixture run is exactly one wire request.

## Response handling

Success → `normalizedResult` (`content` / `refusal` / `finishReason` /
`toolCalls`). An SDK `APIError` (e.g. synthetic HTTP 500) is returned as
`normalizedError: { category: "PROVIDER_ERROR", code, messageClass }`,
not thrown — a Provider Error is a fixture outcome. Only an error
before any request reaches the wire propagates.

## Oracle notes (T004 determinations)

- **ADR-004**: the frozen NESTED oracle said `name: "answer"` while its
  intent declares `schemaName: "contact_summary"` — corrected via ADR,
  adapter sends the intent name verbatim.
- **D6 verified**: the golden `tools` / `tool_choice` shape matches
  openai 7.69.0 exactly (full-body deep equality in the test) — no
  correction needed.
- **D9**: the frozen intent carries no `description`, so `json_tool`
  uses the fixed synthetic description the golden predicts.
