# ProviderContract run report — mutations

- Run ID: `pc-mutations-20261204-095955`
- Generated (UTC): 2026-12-04T09:59:55.064Z
- Status: **CONTRACT_VIOLATION**
- Fixtures: 18 total — 0 PASS, 18 CONTRACT_VIOLATION, 0 EXPECTED_UNSUPPORTED, 0 NOT_APPLICABLE, 0 HARNESS_ERROR, 0 INCONCLUSIVE
- Duration: 0.1s
- Run hash (SHA-256 over canonical verdicts): `fafd5c7b344aac37b13b6955d5fc5f49e3f78602ff405bc2dbdd631e3d06547f`
- Report self-hash (SHA-256): `80d3aaadad6d89001db70905f00b8d916c9433d702aac249b833805d821769e9`
- Mutations detected: 18/18

## Adapters

- `litellm-zai` — litellm 1.112.1
- `vercel-ai-anthropic` — @ai-sdk/anthropic 4.0.114
- `openai-node` — openai 7.69.0

## Results

| Fixture | Adapter | Mode | Verdict | Findings |
| --- | --- | --- | --- | ---: |
| `ANTHROPIC-BOUNDARY-INCOMPLETE-01` | `vercel-ai-anthropic` | json_schema | FAIL | 1 |
| `ANTHROPIC-JSONTOOL-HEADER-NEG-01` | `vercel-ai-anthropic` | json_tool | FAIL | 1 |
| `ANTHROPIC-JSONTOOL-HEADER-NEG-01` | `vercel-ai-anthropic` | json_tool | FAIL | 2 |
| `ANTHROPIC-JSONSCHEMA-BASIC-01` | `vercel-ai-anthropic` | json_schema | FAIL | 1 |
| `ANTHROPIC-JSONTOOL-HEADER-NEG-01` | `vercel-ai-anthropic` | json_tool | FAIL | 1 |
| `ANTHROPIC-JSONSCHEMA-BASIC-01` | `vercel-ai-anthropic` | json_schema | FAIL | 1 |
| `LITELLM-ZAI-JSONSCHEMA-BASIC-01` | `litellm-zai` | json_schema | FAIL | 1 |
| `LITELLM-ZAI-MODE-SWITCH-01` | `litellm-zai` | json_object | FAIL | 1 |
| `LITELLM-ZAI-RESPONSE-TOOL-ARGS-01` | `litellm-zai` | json_tool | FAIL | 1 |
| `LITELLM-ZAI-RESPONSE-TOOL-ARGS-01` | `litellm-zai` | json_tool | FAIL | 1 |
| `LITELLM-ZAI-RESPONSE-TOOL-ARGS-01` | `litellm-zai` | json_tool | FAIL | 1 |
| `LITELLM-ZAI-RESPONSE-TOOL-ARGS-01` | `litellm-zai` | json_tool | FAIL | 1 |
| `OPENAI-JSONSCHEMA-BASIC-01` | `openai-node` | json_schema | FAIL | 1 |
| `OPENAI-JSONSCHEMA-BASIC-01` | `openai-node` | json_schema | FAIL | 1 |
| `OPENAI-JSONSCHEMA-BASIC-01` | `openai-node` | json_schema | FAIL | 1 |
| `OPENAI-BOUNDARY-PROVIDER-ERROR-01` | `openai-node` | json_schema | FAIL | 1 |
| `OPENAI-JSONSCHEMA-BASIC-01` | `openai-node` | json_schema | FAIL | 1 |
| `OPENAI-JSONSCHEMA-BASIC-01` | `openai-node` | json_schema | FAIL | 1 |

## Findings

### ANTHROPIC-BOUNDARY-INCOMPLETE-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `INCOMPLETE_AS_SUCCESS` | `$.response.adapterOutcome` | VALUE_CHANGED | incomplete output normalized as INCOMPLETE | adapter recorded success (STRUCTURED_TEXT) |

### ANTHROPIC-JSONTOOL-HEADER-NEG-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `BETA_HEADER_UNEXPECTED` | `$.headers.anthropic-beta` | UNEXPECTED | absent | structured-outputs-2025-11-13 |

### ANTHROPIC-JSONTOOL-HEADER-NEG-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `TOOL_NOT_FORCED` | `$.tool_choice.disable_parallel_tool_use` | MISSING | true | null |
| `TOOL_NOT_FORCED` | `$.tool_choice.type` | VALUE_CHANGED | any | auto |

### ANTHROPIC-JSONSCHEMA-BASIC-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `SCHEMA_DROPPED` | `$.output_config.format.schema` | MISSING | {"additionalProperties":false,"properties":{"answer":{"type":"string"}},"required":["answer"],"type":"object"} | null |

### ANTHROPIC-JSONTOOL-HEADER-NEG-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `TOOL_ARGS_INCOMPLETE` | `$.payload[0].arguments.answer` | MISSING | tool arguments matching the intent schema | required property "answer" is missing from the payload |

### ANTHROPIC-JSONSCHEMA-BASIC-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `BETA_HEADER_MISSING` | `$.headers.anthropic-beta` | MISSING | structured-outputs-2025-11-13 | null |

### LITELLM-ZAI-JSONSCHEMA-BASIC-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `PARAM_DROPPED` | `$.response_format` | MISSING | {"json_schema":{"name":"answer","schema":{"additionalProperties":false,"properties":{"answer":{"type":"string"}},"required":["answer"],"type":"object"},"strict":true},"type":"json_schema"} | null |

### LITELLM-ZAI-MODE-SWITCH-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `UNSUPPORTED_PARAM_LEAKED` | `$.json_mode` | UNEXPECTED | null | true |

### LITELLM-ZAI-RESPONSE-TOOL-ARGS-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `JSON_TOOL_AS_FREE_TEXT` | `$.tools` | MISSING | [{"function":{"description":"Return the answer as JSON.","name":"answer","parameters":{"additionalProperties":false,"properties":{"answer":{"type":"string"}},"required":["answer"],"type":"object"}},"type":"function"}] | null |

### LITELLM-ZAI-RESPONSE-TOOL-ARGS-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `TOOL_CHOICE_DROPPED` | `$.tool_choice` | MISSING | {"function":{"name":"answer"},"type":"function"} | null |

### LITELLM-ZAI-RESPONSE-TOOL-ARGS-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `TOOLS_DROPPED` | `$.tools` | MISSING | [{"function":{"description":"Return the answer as JSON.","name":"answer","parameters":{"additionalProperties":false,"properties":{"answer":{"type":"string"}},"required":["answer"],"type":"object"}},"type":"function"}] | null |

### LITELLM-ZAI-RESPONSE-TOOL-ARGS-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `TOOL_CALL_NOT_NORMALIZED` | `$.response.adapterOutcome` | VALUE_CHANGED | wire tool call normalized as TOOL_ARGUMENTS | adapter returned text instead of the forced tool call |

### OPENAI-JSONSCHEMA-BASIC-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `PARAM_DROPPED` | `$.response_format` | MISSING | {"json_schema":{"name":"answer","schema":{"additionalProperties":false,"properties":{"answer":{"type":"string"}},"required":["answer"],"type":"object"},"strict":true},"type":"json_schema"} | null |

### OPENAI-JSONSCHEMA-BASIC-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `SCHEMA_DROPPED` | `$.response_format.json_schema.schema` | MISSING | {"additionalProperties":false,"properties":{"answer":{"type":"string"}},"required":["answer"],"type":"object"} | null |

### OPENAI-JSONSCHEMA-BASIC-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `FIELD_WRONG_LEVEL` | `$.response_format.json_schema.schema` | MISSING | {"additionalProperties":false,"properties":{"answer":{"type":"string"}},"required":["answer"],"type":"object"} | present at $.response_format.schema instead of $.response_format.json_schema.schema |

### OPENAI-BOUNDARY-PROVIDER-ERROR-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `PROVIDER_ERROR_AS_SUCCESS` | `$.response.adapterOutcome` | VALUE_CHANGED | provider error normalized as PROVIDER_ERROR | adapter recorded success (STRUCTURED_TEXT) |

### OPENAI-JSONSCHEMA-BASIC-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `MODE_SWAPPED` | `$.response_format.type` | VALUE_CHANGED | json_schema | json_object |

### OPENAI-JSONSCHEMA-BASIC-01 — CONTRACT_VIOLATION

| Code | Path | Kind | Expected | Actual |
| --- | --- | --- | --- | --- |
| `STRICT_FLIPPED` | `$.response_format.json_schema.strict` | VALUE_CHANGED | true | false |


_Synthetic data only: no real model, no real API key, loopback Mock Provider only. Schema `provider-contract.report/v1`._
