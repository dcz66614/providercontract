# ProviderContract run report — core

- Run ID: `pc-core-20261204-095829`
- Generated (UTC): 2026-12-04T09:58:29.718Z
- Status: **PASS**
- Fixtures: 30 total — 28 PASS, 0 CONTRACT_VIOLATION, 0 EXPECTED_UNSUPPORTED, 2 NOT_APPLICABLE, 0 HARNESS_ERROR, 0 INCONCLUSIVE
- Duration: 64.1s
- Run hash (SHA-256 over canonical verdicts): `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c`
- Report self-hash (SHA-256): `d9a276a6c7e82f2acbf73c0ede6cf929f47507bdfc5488ab9587389e99295ed9`

## Adapters

- `openai-node` — openai 7.69.0
- `vercel-ai-anthropic` — @ai-sdk/anthropic 4.0.114
- `litellm-zai` — litellm 1.112.1

## Results

| Fixture | Adapter | Mode | Verdict | Findings |
| --- | --- | --- | --- | ---: |
| `ANTHROPIC-BOUNDARY-INCOMPLETE-01` | `vercel-ai-anthropic` | json_schema | PASS | 0 |
| `ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01` | `vercel-ai-anthropic` | json_schema | PASS | 0 |
| `ANTHROPIC-BOUNDARY-REFUSAL-01` | `vercel-ai-anthropic` | json_schema | PASS | 0 |
| `ANTHROPIC-JSONSCHEMA-BASIC-01` | `vercel-ai-anthropic` | json_schema | PASS | 0 |
| `ANTHROPIC-JSONSCHEMA-NESTED-01` | `vercel-ai-anthropic` | json_schema | PASS | 0 |
| `ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01` | `vercel-ai-anthropic` | json_schema | PASS | 0 |
| `ANTHROPIC-JSONTOOL-HEADER-NEG-01` | `vercel-ai-anthropic` | json_tool | PASS | 0 |
| `ANTHROPIC-MODE-SWITCH-01` | `vercel-ai-anthropic` | json_object | N/A | 0 |
| `ANTHROPIC-RESPONSE-JSON-OBJECT-01` | `vercel-ai-anthropic` | json_object | N/A | 0 |
| `ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01` | `vercel-ai-anthropic` | json_schema | PASS | 0 |
| `LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01` | `litellm-zai` | json_schema | PASS | 0 |
| `LITELLM-ZAI-BOUNDARY-INCOMPLETE-01` | `litellm-zai` | json_schema | PASS | 0 |
| `LITELLM-ZAI-BOUNDARY-REFUSAL-01` | `litellm-zai` | json_schema | PASS | 0 |
| `LITELLM-ZAI-JSONSCHEMA-BASIC-01` | `litellm-zai` | json_schema | PASS | 0 |
| `LITELLM-ZAI-JSONSCHEMA-NESTED-01` | `litellm-zai` | json_schema | PASS | 0 |
| `LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01` | `litellm-zai` | json_schema | PASS | 0 |
| `LITELLM-ZAI-MODE-SWITCH-01` | `litellm-zai` | json_object | PASS | 0 |
| `LITELLM-ZAI-RESPONSE-JSON-OBJECT-01` | `litellm-zai` | json_object | PASS | 0 |
| `LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01` | `litellm-zai` | json_schema | PASS | 0 |
| `LITELLM-ZAI-RESPONSE-TOOL-ARGS-01` | `litellm-zai` | json_tool | PASS | 0 |
| `OPENAI-BOUNDARY-INCOMPLETE-01` | `openai-node` | json_schema | PASS | 0 |
| `OPENAI-BOUNDARY-PROVIDER-ERROR-01` | `openai-node` | json_schema | PASS | 0 |
| `OPENAI-BOUNDARY-REFUSAL-01` | `openai-node` | json_schema | PASS | 0 |
| `OPENAI-JSONSCHEMA-BASIC-01` | `openai-node` | json_schema | PASS | 0 |
| `OPENAI-JSONSCHEMA-NESTED-01` | `openai-node` | json_schema | PASS | 0 |
| `OPENAI-JSONSCHEMA-STRICT-FALSE-01` | `openai-node` | json_schema | PASS | 0 |
| `OPENAI-MODE-SWITCH-01` | `openai-node` | json_object | PASS | 0 |
| `OPENAI-RESPONSE-JSON-OBJECT-01` | `openai-node` | json_object | PASS | 0 |
| `OPENAI-RESPONSE-STRUCTURED-TEXT-01` | `openai-node` | json_schema | PASS | 0 |
| `OPENAI-RESPONSE-TOOL-ARGS-01` | `openai-node` | json_tool | PASS | 0 |

## Findings

### ANTHROPIC-MODE-SWITCH-01 — NOT_APPLICABLE

_No findings recorded._

### ANTHROPIC-RESPONSE-JSON-OBJECT-01 — NOT_APPLICABLE

_No findings recorded._


_Synthetic data only: no real model, no real API key, loopback Mock Provider only. Schema `provider-contract.report/v1`._
