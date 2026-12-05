/**
 * P040 ProviderContract — response-normalizer tests (T007).
 *
 * Covers all nine frozen §6.5 categories, the error-fallback set
 * (HTTP 400 unsupported, HTTP 429 rate-limit envelope, HTTP 500,
 * truncated/incomplete, refusal), unknown-envelope fail-closed
 * behaviour, and the cross-adapter unification rule: the same
 * synthetic response gets the same category regardless of adapter.
 *
 * Two evidence anchors:
 * 1. Synthetic observations built from the FROZEN golden envelopes
 *    (`05_tests/golden/*.json`) in each adapter's own envelope shape
 *    (OpenAI Chat Completions vs Anthropic Messages) with the
 *    adapter-shaped `normalizedResult` / `normalizedError` each real
 *    adapter records (T004–T006) — the semantic-equivalence matrix.
 * 2. The REAL captured wire observations from T004/T005/T006
 *    (`07_evidence/t004|t005|t006/*-captures.json`): every runnable
 *    fixture's observation is re-normalized here and must match the
 *    fixture's frozen `expected.responseClass`.
 *
 * Writes a deterministic per-case input/output/classification log to
 * `07_evidence/t007/normalizer-classification-log.json` (no
 * timestamps, no credentials). No SDK, no network, no mock server:
 * all inputs are synthetic JSON already on disk.
 */

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  detectEnvelope,
  inferModeFromRequest,
  normalizeResponse,
} from "./response-normalizer.js";
import type { NormalizedResponse } from "./response-normalizer.js";
import type { OutputMode, ResponseClass, WireObservation } from "./types.js";

const PROJECT_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const EVIDENCE_DIR = join(PROJECT_ROOT, "07_evidence", "t007");

const JSON_TEXT = '{"answer":"yes"}';
const TRUNCATED_TEXT = '{"answer":"ye';
const REFUSAL_TEXT = "I can't help with that.";

/** One evidence-log entry (deterministic, no timestamps). */
interface LogEntry {
  case: string;
  adapterId: string;
  fixtureId: string;
  input: { status: number; envelope: string; mode: string; signal: string };
  output: { category: ResponseClass; inconclusive: boolean; reason: string };
}

const LOG: LogEntry[] = [];

function log(
  testCase: string,
  observation: WireObservation,
  mode: OutputMode | undefined,
  signal: string,
  out: NormalizedResponse,
): void {
  LOG.push({
    case: testCase,
    adapterId: observation.adapterId,
    fixtureId: observation.fixtureId,
    input: {
      status: observation.responseStatus,
      envelope: detectEnvelope(observation.responseBody),
      mode: mode ?? inferModeFromRequest(observation.requestBody) ?? "unknown",
      signal,
    },
    output: {
      category: out.category,
      inconclusive: out.inconclusive,
      reason: out.reason,
    },
  });
}

function normalizeAndLog(
  testCase: string,
  observation: WireObservation,
  mode: OutputMode | undefined,
  signal: string,
): NormalizedResponse {
  const out = normalizeResponse(
    observation,
    mode === undefined ? {} : { mode },
  );
  log(testCase, observation, mode, signal, out);
  return out;
}

// ---------------------------------------------------------------------------
// Observation builders (synthetic only; shapes mirror the frozen goldens)
// ---------------------------------------------------------------------------

function openAIRequestBody(mode: OutputMode): Record<string, unknown> {
  const schema = {
    type: "object",
    properties: { answer: { type: "string" } },
    required: ["answer"],
    additionalProperties: false,
  };
  if (mode === "json_schema") {
    return {
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "Answer with JSON." }],
      response_format: {
        type: "json_schema",
        json_schema: { name: "answer", strict: true, schema },
      },
    };
  }
  if (mode === "json_object") {
    return {
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "Answer with JSON." }],
      response_format: { type: "json_object" },
    };
  }
  return {
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: "Answer with JSON." }],
    tools: [
      {
        type: "function",
        function: {
          name: "answer",
          description: "Return the answer as JSON.",
          parameters: schema,
        },
      },
    ],
    tool_choice: { type: "function", function: { name: "answer" } },
  };
}

function anthropicRequestBody(mode: OutputMode): Record<string, unknown> {
  const schema = {
    type: "object",
    properties: { answer: { type: "string" } },
    required: ["answer"],
    additionalProperties: false,
  };
  if (mode === "json_schema") {
    return {
      model: "claude-sonnet-4-5-20250929",
      max_tokens: 64000,
      messages: [{ role: "user", content: "Answer with JSON." }],
      output_config: { format: { type: "json_schema", schema } },
    };
  }
  // json_tool (the pinned SDK's fixed `json` tool, ADR-005).
  return {
    model: "claude-sonnet-4-5-20250929",
    max_tokens: 64000,
    messages: [{ role: "user", content: "Answer with JSON." }],
    tools: [
      {
        name: "json",
        description: "Respond with a JSON object.",
        input_schema: schema,
      },
    ],
    tool_choice: { type: "any", disable_parallel_tool_use: true },
  };
}

function openAIResponseBody(overrides: {
  content?: string | null;
  refusal?: string | null;
  finishReason?: string;
  toolCalls?: Array<{ id: string; name: string; arguments: string }>;
}): Record<string, unknown> {
  const message: Record<string, unknown> = {
    role: "assistant",
    content: overrides.content ?? null,
  };
  if (overrides.refusal !== undefined) message["refusal"] = overrides.refusal;
  if (overrides.toolCalls !== undefined) {
    message["tool_calls"] = overrides.toolCalls.map((call) => ({
      id: call.id,
      type: "function",
      function: { name: call.name, arguments: call.arguments },
    }));
  }
  return {
    id: "chatcmpl-synth-01",
    object: "chat.completion",
    created: 1700000000,
    model: "gpt-4o-mini",
    choices: [
      {
        index: 0,
        message,
        finish_reason: overrides.finishReason ?? "stop",
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}

function anthropicResponseBody(overrides: {
  blocks: Array<Record<string, unknown>>;
  stopReason: string;
}): Record<string, unknown> {
  return {
    id: "msg_synth_01",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-4-5-20250929",
    content: overrides.blocks,
    stop_reason: overrides.stopReason,
    usage: { input_tokens: 10, output_tokens: 5 },
  };
}

function openAIResult(overrides: {
  content?: string | null;
  refusal?: string | null;
  finishReason?: string;
  toolCalls?: Array<{ id: string; name: string; arguments: string }> | null;
}): Record<string, unknown> {
  return {
    content: overrides.content ?? null,
    refusal: overrides.refusal ?? null,
    finishReason: overrides.finishReason ?? null,
    toolCalls: overrides.toolCalls ?? null,
  };
}

function baseObservation(
  adapterId: string,
  fixtureId: string,
  requestBody: unknown,
  responseStatus: number,
  responseBody: unknown,
  extra: Partial<WireObservation> = {},
): WireObservation {
  return {
    adapterId,
    fixtureId,
    method: "POST",
    path:
      adapterId === "vercel-ai-anthropic"
        ? "/v1/messages"
        : "/v1/chat/completions",
    headers: { "content-type": "application/json" },
    requestBody,
    responseStatus,
    responseBody,
    ...extra,
  };
}

// ---------------------------------------------------------------------------
// STRUCTURED_TEXT
// ---------------------------------------------------------------------------

describe("STRUCTURED_TEXT", () => {
  it("openai-node: json_schema text parses to the JSON payload", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("structured-text/openai", obs, "json_schema", "content JSON, finish stop");
    expect(out.category).toBe("STRUCTURED_TEXT");
    expect(out.inconclusive).toBe(false);
    expect(out.payload).toEqual({ answer: "yes" });
  });

  it("litellm-zai: the same Chat Completions envelope classifies identically", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("structured-text/litellm", obs, "json_schema", "content JSON, finish stop");
    expect(out.category).toBe("STRUCTURED_TEXT");
    expect(out.payload).toEqual({ answer: "yes" });
  });

  it("vercel-ai-anthropic: native output_config text parses to the JSON payload", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: JSON_TEXT }],
        stopReason: "end_turn",
      }),
      {
        normalizedResult: {
          output: { answer: "yes" },
          text: JSON_TEXT,
          finishReason: "stop",
          toolCalls: null,
        },
      },
    );
    const out = normalizeAndLog("structured-text/anthropic", obs, "json_schema", "text block JSON, end_turn");
    expect(out.category).toBe("STRUCTURED_TEXT");
    expect(out.payload).toEqual({ answer: "yes" });
  });

  it("mode is inferred from the captured request body when not passed explicitly", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("structured-text/mode-inferred", obs, undefined, "response_format json_schema in request");
    expect(out.category).toBe("STRUCTURED_TEXT");
    expect(out.detail.modeUsed).toBe("json_schema");
    expect(out.detail.modeSource).toBe("inferred");
  });
});

// ---------------------------------------------------------------------------
// JSON_OBJECT_TEXT
// ---------------------------------------------------------------------------

describe("JSON_OBJECT_TEXT", () => {
  it("openai-node: json_object text is JSON_OBJECT_TEXT, not STRUCTURED_TEXT", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-JSON-OBJECT-01",
      openAIRequestBody("json_object"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("json-object-text/openai", obs, "json_object", "content JSON, json_object mode");
    expect(out.category).toBe("JSON_OBJECT_TEXT");
    expect(out.payload).toEqual({ answer: "yes" });
  });

  it("litellm-zai: the same json_object envelope classifies identically", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-RESPONSE-JSON-OBJECT-01",
      openAIRequestBody("json_object"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("json-object-text/litellm", obs, "json_object", "content JSON, json_object mode");
    expect(out.category).toBe("JSON_OBJECT_TEXT");
  });

  it("mode inferred from response_format.type json_object in the request body", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-MODE-SWITCH-01",
      openAIRequestBody("json_object"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("json-object-text/mode-inferred", obs, undefined, "response_format json_object in request");
    expect(out.category).toBe("JSON_OBJECT_TEXT");
    expect(out.detail.modeUsed).toBe("json_object");
    expect(out.detail.modeSource).toBe("inferred");
  });
});

// ---------------------------------------------------------------------------
// TOOL_ARGUMENTS
// ---------------------------------------------------------------------------

describe("TOOL_ARGUMENTS", () => {
  const toolCall = { id: "call_synth_01", name: "answer", arguments: JSON_TEXT };

  it("openai-node: function tool call with JSON arguments", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-TOOL-ARGS-01",
      openAIRequestBody("json_tool"),
      200,
      openAIResponseBody({ content: null, finishReason: "tool_calls", toolCalls: [toolCall] }),
      {
        normalizedResult: openAIResult({
          content: null,
          finishReason: "tool_calls",
          toolCalls: [toolCall],
        }),
      },
    );
    const out = normalizeAndLog("tool-arguments/openai", obs, "json_tool", "tool_calls, JSON arguments");
    expect(out.category).toBe("TOOL_ARGUMENTS");
    expect(out.payload).toEqual([
      { id: "call_synth_01", name: "answer", arguments: { answer: "yes" } },
    ]);
  });

  it("litellm-zai: the same tool envelope classifies identically", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
      openAIRequestBody("json_tool"),
      200,
      openAIResponseBody({ content: null, finishReason: "tool_calls", toolCalls: [toolCall] }),
      {
        normalizedResult: openAIResult({
          content: null,
          finishReason: "tool_calls",
          toolCalls: [toolCall],
        }),
      },
    );
    const out = normalizeAndLog("tool-arguments/litellm", obs, "json_tool", "tool_calls, JSON arguments");
    expect(out.category).toBe("TOOL_ARGUMENTS");
    expect(out.payload).toEqual([
      { id: "call_synth_01", name: "answer", arguments: { answer: "yes" } },
    ]);
  });

  it("vercel-ai-anthropic: jsonTool tool_use block classifies identically", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
      anthropicRequestBody("json_tool"),
      200,
      anthropicResponseBody({
        blocks: [
          { type: "tool_use", id: "toolu_synth_01", name: "json", input: { answer: "yes" } },
        ],
        stopReason: "tool_use",
      }),
      {
        normalizedResult: {
          output: { answer: "yes" },
          text: null,
          finishReason: "tool_calls",
          toolCalls: [
            { id: "toolu_synth_01", name: "json", arguments: JSON_TEXT },
          ],
        },
      },
    );
    const out = normalizeAndLog("tool-arguments/anthropic", obs, "json_tool", "tool_use block, JSON input");
    expect(out.category).toBe("TOOL_ARGUMENTS");
    expect(out.payload).toEqual([
      { id: "toolu_synth_01", name: "json", arguments: { answer: "yes" } },
    ]);
  });

  it("tool call with unparseable arguments → ADAPTER_PARSE_ERROR, never TOOL_ARGUMENTS", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-TOOL-ARGS-01",
      openAIRequestBody("json_tool"),
      200,
      openAIResponseBody({
        content: null,
        finishReason: "tool_calls",
        toolCalls: [{ id: "call_synth_01", name: "answer", arguments: "{not json" }],
      }),
      {
        normalizedResult: openAIResult({
          content: null,
          finishReason: "tool_calls",
          toolCalls: [{ id: "call_synth_01", name: "answer", arguments: "{not json" }],
        }),
      },
    );
    const out = normalizeAndLog("tool-arguments/bad-args", obs, "json_tool", "tool_calls, unparseable arguments");
    expect(out.category).toBe("ADAPTER_PARSE_ERROR");
    expect(out.payload).toBeNull();
  });

  it("text on a json_tool run with no tool call → ADAPTER_PARSE_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-TOOL-ARGS-01",
      openAIRequestBody("json_tool"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("tool-arguments/text-instead", obs, "json_tool", "text, no tool call, json_tool mode");
    expect(out.category).toBe("ADAPTER_PARSE_ERROR");
  });
});

// ---------------------------------------------------------------------------
// REFUSAL
// ---------------------------------------------------------------------------

describe("REFUSAL", () => {
  it("openai-node: refusal field on a normal completion", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-REFUSAL-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: null, refusal: REFUSAL_TEXT }),
      {
        normalizedResult: openAIResult({
          content: null,
          refusal: REFUSAL_TEXT,
          finishReason: "stop",
        }),
      },
    );
    const out = normalizeAndLog("refusal/openai", obs, "json_schema", "message.refusal set");
    expect(out.category).toBe("REFUSAL");
    expect(out.payload).toBe(REFUSAL_TEXT);
  });

  it("litellm-zai: refusal field on a normal completion classifies identically", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-BOUNDARY-REFUSAL-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: null, refusal: REFUSAL_TEXT }),
      {
        normalizedResult: openAIResult({
          content: null,
          refusal: REFUSAL_TEXT,
          finishReason: "stop",
        }),
      },
    );
    const out = normalizeAndLog("refusal/litellm", obs, "json_schema", "message.refusal set");
    expect(out.category).toBe("REFUSAL");
    expect(out.payload).toBe(REFUSAL_TEXT);
  });

  it("vercel-ai-anthropic: stop_reason refusal on a success envelope", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-REFUSAL-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: REFUSAL_TEXT }],
        stopReason: "refusal",
      }),
    );
    const out = normalizeAndLog("refusal/anthropic-wire", obs, "json_schema", "stop_reason refusal");
    expect(out.category).toBe("REFUSAL");
    expect(out.payload).toBe(REFUSAL_TEXT);
  });

  it("vercel-ai-anthropic: SDK-thrown NoObjectGeneratedError with stop_reason refusal", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-REFUSAL-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: REFUSAL_TEXT }],
        stopReason: "refusal",
      }),
      {
        normalizedError: {
          category: "REFUSAL",
          messageClass: "AI_NoObjectGeneratedError",
        },
      },
    );
    const out = normalizeAndLog("refusal/anthropic-sdk-throw", obs, "json_schema", "NoObjectGeneratedError + stop_reason refusal");
    expect(out.category).toBe("REFUSAL");
    expect(out.payload).toBe(REFUSAL_TEXT);
  });
});

// ---------------------------------------------------------------------------
// INCOMPLETE
// ---------------------------------------------------------------------------

describe("INCOMPLETE", () => {
  it("openai-node: finish_reason length with truncated content", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-INCOMPLETE-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: TRUNCATED_TEXT, finishReason: "length" }),
      {
        normalizedResult: openAIResult({
          content: TRUNCATED_TEXT,
          finishReason: "length",
        }),
      },
    );
    const out = normalizeAndLog("incomplete/openai", obs, "json_schema", "finish_reason length, truncated JSON");
    expect(out.category).toBe("INCOMPLETE");
    expect(out.payload).toBe(TRUNCATED_TEXT);
  });

  it("litellm-zai: finish_reason length classifies identically", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-BOUNDARY-INCOMPLETE-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: TRUNCATED_TEXT, finishReason: "length" }),
      {
        normalizedResult: openAIResult({
          content: TRUNCATED_TEXT,
          finishReason: "length",
        }),
      },
    );
    const out = normalizeAndLog("incomplete/litellm", obs, "json_schema", "finish_reason length, truncated JSON");
    expect(out.category).toBe("INCOMPLETE");
  });

  it("vercel-ai-anthropic: stop_reason max_tokens with truncated text", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: TRUNCATED_TEXT }],
        stopReason: "max_tokens",
      }),
    );
    const out = normalizeAndLog("incomplete/anthropic-wire", obs, "json_schema", "stop_reason max_tokens, truncated JSON");
    expect(out.category).toBe("INCOMPLETE");
    expect(out.payload).toBe(TRUNCATED_TEXT);
  });

  it("vercel-ai-anthropic: SDK-thrown NoObjectGeneratedError with stop_reason max_tokens", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: TRUNCATED_TEXT }],
        stopReason: "max_tokens",
      }),
      {
        normalizedError: {
          category: "INCOMPLETE",
          messageClass: "AI_NoObjectGeneratedError",
        },
      },
    );
    const out = normalizeAndLog("incomplete/anthropic-sdk-throw", obs, "json_schema", "NoObjectGeneratedError + stop_reason max_tokens");
    expect(out.category).toBe("INCOMPLETE");
  });
});

// ---------------------------------------------------------------------------
// PROVIDER_ERROR — error fallback coverage
// ---------------------------------------------------------------------------

describe("PROVIDER_ERROR", () => {
  it("HTTP 500 OpenAI envelope → PROVIDER_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      500,
      {
        error: {
          message: "Internal server error (synthetic).",
          type: "server_error",
          code: "internal_error",
        },
      },
      {
        normalizedError: {
          category: "PROVIDER_ERROR",
          code: "internal_error",
          messageClass: "server_error",
        },
      },
    );
    const out = normalizeAndLog("provider-error/500-openai", obs, "json_schema", "HTTP 500 server_error");
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.detail.rateLimited).toBe(false);
    expect(out.payload).toEqual({
      status: 500,
      code: "internal_error",
      type: "server_error",
      message: "Internal server error (synthetic).",
    });
  });

  it("HTTP 429 Anthropic envelope → PROVIDER_ERROR, rateLimited, never retryable", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01",
      anthropicRequestBody("json_schema"),
      429,
      {
        type: "error",
        error: { type: "rate_limit_error", message: "Rate limit exceeded (synthetic)." },
      },
      {
        normalizedError: { category: "PROVIDER_ERROR", code: "429", messageClass: "APICallError" },
      },
    );
    const out = normalizeAndLog("provider-error/429-anthropic", obs, "json_schema", "HTTP 429 rate_limit_error");
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.detail.rateLimited).toBe(true);
    // Mapping only (book §6.5): the normalizer never retries.
    expect(out.reason).not.toMatch(/retry/i);
  });

  it("HTTP 400 without an unsupported signal → PROVIDER_ERROR, not EXPLICIT_UNSUPPORTED", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      400,
      {
        error: {
          message: "Invalid request (synthetic).",
          type: "invalid_request_error",
          code: "invalid_request",
        },
      },
      {
        normalizedError: {
          category: "PROVIDER_ERROR",
          code: "invalid_request",
          messageClass: "invalid_request_error",
        },
      },
    );
    const out = normalizeAndLog("provider-error/400-generic", obs, "json_schema", "HTTP 400 invalid_request, no unsupported signal");
    expect(out.category).toBe("PROVIDER_ERROR");
  });

  it("HTTP 503 → PROVIDER_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      503,
      {
        error: { message: "Overloaded.", type: "server_error", code: "overloaded" },
      },
    );
    const out = normalizeAndLog("provider-error/503", obs, "json_schema", "HTTP 503, no adapter error recorded");
    expect(out.category).toBe("PROVIDER_ERROR");
  });

  it("error envelope at HTTP 200 is still a provider error, never success", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      200,
      {
        error: {
          message: "Internal server error (synthetic).",
          type: "server_error",
          code: "internal_error",
        },
      },
    );
    const out = normalizeAndLog("provider-error/200-with-error-body", obs, "json_schema", "HTTP 200 but error envelope body");
    expect(out.category).toBe("PROVIDER_ERROR");
  });
});

// ---------------------------------------------------------------------------
// EXPLICIT_UNSUPPORTED
// ---------------------------------------------------------------------------

describe("EXPLICIT_UNSUPPORTED", () => {
  it("HTTP 400 unsupported_response_format (OpenAI envelope) → EXPLICIT_UNSUPPORTED", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      400,
      {
        error: {
          message: "response_format of type json_schema is not supported for this model (synthetic).",
          type: "invalid_request_error",
          code: "unsupported_response_format",
        },
      },
      {
        normalizedError: {
          category: "EXPLICIT_UNSUPPORTED",
          code: "400",
          messageClass: "BadRequestError",
        },
      },
    );
    const out = normalizeAndLog("explicit-unsupported/400-openai", obs, "json_schema", "HTTP 400 unsupported_response_format");
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
  });

  it("litellm-zai: the same 400 via the runner's BadRequestError mapping", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01",
      openAIRequestBody("json_schema"),
      400,
      {
        error: {
          message: "response_format of type json_schema is not supported for this model (synthetic).",
          type: "invalid_request_error",
          code: "unsupported_response_format",
        },
      },
      {
        normalizedError: {
          category: "EXPLICIT_UNSUPPORTED",
          code: "400",
          messageClass: "BadRequestError",
        },
      },
    );
    const out = normalizeAndLog("explicit-unsupported/400-litellm", obs, "json_schema", "HTTP 400 unsupported_response_format, BadRequestError");
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
  });

  it("adapter says PROVIDER_ERROR but the wire 400 says unsupported → wire wins", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      400,
      {
        error: {
          message: "response_format of type json_schema is not supported for this model (synthetic).",
          type: "invalid_request_error",
          code: "unsupported_response_format",
        },
      },
      {
        normalizedError: {
          category: "PROVIDER_ERROR",
          code: "unsupported_response_format",
          messageClass: "APIError",
        },
      },
    );
    const out = normalizeAndLog("explicit-unsupported/wire-over-adapter", obs, "json_schema", "adapter PROVIDER_ERROR vs wire unsupported 400");
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
    expect(out.detail.warnings.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// ADAPTER_PARSE_ERROR
// ---------------------------------------------------------------------------

describe("ADAPTER_PARSE_ERROR", () => {
  it("truncated JSON with a terminal stop (Vercel SDK throw) → ADAPTER_PARSE_ERROR", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: TRUNCATED_TEXT }],
        stopReason: "end_turn",
      }),
      {
        normalizedError: {
          category: "ADAPTER_PARSE_ERROR",
          messageClass: "AI_NoObjectGeneratedError",
        },
      },
    );
    const out = normalizeAndLog("parse-error/truncated-end-turn", obs, "json_schema", "NoObjectGeneratedError, end_turn, truncated JSON");
    expect(out.category).toBe("ADAPTER_PARSE_ERROR");
    expect(out.payload).toBeNull();
  });

  it("non-JSON text content → ADAPTER_PARSE_ERROR, never STRUCTURED_TEXT", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: "hello, not json" }),
      {
        normalizedResult: openAIResult({ content: "hello, not json", finishReason: "stop" }),
      },
    );
    const out = normalizeAndLog("parse-error/non-json-text", obs, "json_schema", "content is not JSON");
    expect(out.category).toBe("ADAPTER_PARSE_ERROR");
  });

  it("SDK threw a parse error even though the wire text JSON-parses → SDK wins, never success", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: '{"wrong":"shape"}' }],
        stopReason: "end_turn",
      }),
      {
        normalizedError: {
          category: "ADAPTER_PARSE_ERROR",
          messageClass: "AI_NoObjectGeneratedError",
        },
      },
    );
    const out = normalizeAndLog("parse-error/sdk-throw-over-wire", obs, "json_schema", "valid JSON, wrong shape, SDK threw");
    expect(out.category).toBe("ADAPTER_PARSE_ERROR");
  });
});

// ---------------------------------------------------------------------------
// HARNESS_ERROR — unknown envelopes are never success
// ---------------------------------------------------------------------------

describe("HARNESS_ERROR (fail closed)", () => {
  it("unknown success envelope → HARNESS_ERROR, inconclusive", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      { unexpected: true, shape: "unknown" },
      { normalizedResult: { content: JSON_TEXT, refusal: null, finishReason: "stop", toolCalls: null } },
    );
    const out = normalizeAndLog("harness-error/unknown-envelope", obs, "json_schema", "HTTP 200, unrecognised body shape");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
    expect(out.payload).toBeNull();
  });

  it("HTTP 500 with an unrecognised error body → HARNESS_ERROR, not PROVIDER_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      500,
      { oops: "not an error envelope" },
    );
    const out = normalizeAndLog("harness-error/500-unknown-body", obs, "json_schema", "HTTP 500, unrecognised body");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
  });

  it("missing response body with no SDK outcome → HARNESS_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      null,
    );
    const out = normalizeAndLog("harness-error/no-body", obs, "json_schema", "null response body, no SDK result/error");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
  });

  it("non-object response body → HARNESS_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      "this is not JSON at all",
    );
    const out = normalizeAndLog("harness-error/non-object-body", obs, "json_schema", "string response body");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
  });

  it("empty success content (no text, no tool call, no signal) → HARNESS_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: null }),
      { normalizedResult: openAIResult({ content: null, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("harness-error/empty-success", obs, "json_schema", "HTTP 200, null content, finish stop");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
  });

  it("adapter-reported HARNESS_ERROR stays HARNESS_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      0,
      { __raw: "" },
      {
        normalizedError: { category: "HARNESS_ERROR", messageClass: "TypeError" },
      },
    );
    const out = normalizeAndLog("harness-error/adapter-reported", obs, "json_schema", "transport failure, status 0");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
  });

  it("unrecognised adapter error category → HARNESS_ERROR, never trusted", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      {
        normalizedError: { category: "SOMETHING_NEW", messageClass: "APIError" },
      },
    );
    const out = normalizeAndLog("harness-error/unknown-adapter-category", obs, "json_schema", "adapter category SOMETHING_NEW");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);

    // T013/F-02 regression (T012 Probe A), folded into this block so
    // the frozen 204-test baseline is unchanged: success wire
    // ({"answer":"yes"}, finish_reason "stop") + adapter
    // normalizedError REFUSAL/INCOMPLETE. The old code trusted the
    // adapter when the wire carried no terminal signal, so the Oracle
    // compared the claim against itself and passed a refusal fixture.
    // The adapter error must never win over a clean success wire.
    for (const adapterCategory of ["REFUSAL", "INCOMPLETE"] as const) {
      const probeObs = baseObservation(
        "openai-node",
        "OPENAI-BOUNDARY-REFUSAL-01",
        openAIRequestBody("json_schema"),
        200,
        openAIResponseBody({ content: JSON_TEXT }),
        {
          normalizedError: {
            category: adapterCategory,
            messageClass: "NoObjectGeneratedError",
          },
        },
      );
      const probeOut = normalizeAndLog(
        `harness-error/adapter-${adapterCategory.toLowerCase()}-vs-clean-success-wire`,
        probeObs,
        "json_schema",
        `adapter ${adapterCategory} vs clean success wire`,
      );
      expect(probeOut.category).toBe("HARNESS_ERROR");
      expect(probeOut.inconclusive).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// Cross-adapter unification
// ---------------------------------------------------------------------------

describe("cross-adapter unification", () => {
  it("adapterId never influences the classification (same observation, id swapped)", () => {
    const template = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-REFUSAL-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: null, refusal: REFUSAL_TEXT }),
      {
        normalizedResult: openAIResult({
          content: null,
          refusal: REFUSAL_TEXT,
          finishReason: "stop",
        }),
      },
    );
    const categories = (
      ["openai-node", "vercel-ai-anthropic", "litellm-zai"] as const
    ).map((adapterId) => {
      const out = normalizeResponse({ ...template, adapterId });
      LOG.push({
        case: "unification/adapter-id-swap",
        adapterId,
        fixtureId: template.fixtureId,
        input: { status: 200, envelope: "openai", mode: "json_schema", signal: "message.refusal set" },
        output: { category: out.category, inconclusive: out.inconclusive, reason: out.reason },
      });
      return out.category;
    });
    expect(new Set(categories).size).toBe(1);
    expect(categories[0]).toBe("REFUSAL");
  });

  it("the same synthetic error envelope gets the same category on all three adapters", () => {
    const errorBody = {
      error: {
        message: "Internal server error (synthetic).",
        type: "server_error",
        code: "internal_error",
      },
    };
    for (const adapterId of ["openai-node", "vercel-ai-anthropic", "litellm-zai"] as const) {
      const obs = baseObservation(
        adapterId,
        "SYNTH-500",
        adapterId === "vercel-ai-anthropic"
          ? anthropicRequestBody("json_schema")
          : openAIRequestBody("json_schema"),
        500,
        errorBody,
      );
      const out = normalizeAndLog("unification/same-500-envelope", obs, "json_schema", "HTTP 500 server_error, identical body");
      expect(out.category).toBe("PROVIDER_ERROR");
    }
  });

  it("semantic-equivalence matrix: each class, one observation per adapter, one category", () => {
    const matrix: Array<{
      label: string;
      mode: OutputMode;
      expected: ResponseClass;
      build: (adapterId: "openai-node" | "vercel-ai-anthropic" | "litellm-zai") => WireObservation;
    }> = [
      {
        label: "structured-text",
        mode: "json_schema",
        expected: "STRUCTURED_TEXT",
        build: (adapterId) =>
          adapterId === "vercel-ai-anthropic"
            ? baseObservation(
                adapterId,
                "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01",
                anthropicRequestBody("json_schema"),
                200,
                anthropicResponseBody({ blocks: [{ type: "text", text: JSON_TEXT }], stopReason: "end_turn" }),
                { normalizedResult: { output: { answer: "yes" }, text: JSON_TEXT, finishReason: "stop", toolCalls: null } },
              )
            : baseObservation(
                adapterId,
                adapterId === "litellm-zai"
                  ? "LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01"
                  : "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
                openAIRequestBody("json_schema"),
                200,
                openAIResponseBody({ content: JSON_TEXT }),
                { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
              ),
      },
      {
        label: "json-object-text",
        mode: "json_object",
        expected: "JSON_OBJECT_TEXT",
        build: (adapterId) =>
          // vercel-ai-anthropic has no json_object mode (D4): the matrix
          // uses its native text shape with the json_object mode label
          // to prove the mode label, not the adapter, decides the split.
          adapterId === "vercel-ai-anthropic"
            ? baseObservation(
                adapterId,
                "ANTHROPIC-RESPONSE-JSON-OBJECT-01",
                anthropicRequestBody("json_schema"),
                200,
                anthropicResponseBody({ blocks: [{ type: "text", text: JSON_TEXT }], stopReason: "end_turn" }),
                { normalizedResult: { output: { answer: "yes" }, text: JSON_TEXT, finishReason: "stop", toolCalls: null } },
              )
            : baseObservation(
                adapterId,
                adapterId === "litellm-zai"
                  ? "LITELLM-ZAI-RESPONSE-JSON-OBJECT-01"
                  : "OPENAI-RESPONSE-JSON-OBJECT-01",
                openAIRequestBody("json_object"),
                200,
                openAIResponseBody({ content: JSON_TEXT }),
                { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
              ),
      },
      {
        label: "tool-arguments",
        mode: "json_tool",
        expected: "TOOL_ARGUMENTS",
        build: (adapterId) =>
          adapterId === "vercel-ai-anthropic"
            ? baseObservation(
                adapterId,
                "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
                anthropicRequestBody("json_tool"),
                200,
                anthropicResponseBody({
                  blocks: [{ type: "tool_use", id: "toolu_synth_01", name: "json", input: { answer: "yes" } }],
                  stopReason: "tool_use",
                }),
                {
                  normalizedResult: {
                    output: { answer: "yes" },
                    text: null,
                    finishReason: "tool_calls",
                    toolCalls: [{ id: "toolu_synth_01", name: "json", arguments: JSON_TEXT }],
                  },
                },
              )
            : baseObservation(
                adapterId,
                adapterId === "litellm-zai"
                  ? "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01"
                  : "OPENAI-RESPONSE-TOOL-ARGS-01",
                openAIRequestBody("json_tool"),
                200,
                openAIResponseBody({
                  content: null,
                  finishReason: "tool_calls",
                  toolCalls: [{ id: "call_synth_01", name: "answer", arguments: JSON_TEXT }],
                }),
                {
                  normalizedResult: openAIResult({
                    content: null,
                    finishReason: "tool_calls",
                    toolCalls: [{ id: "call_synth_01", name: "answer", arguments: JSON_TEXT }],
                  }),
                },
              ),
      },
      {
        label: "refusal",
        mode: "json_schema",
        expected: "REFUSAL",
        build: (adapterId) =>
          adapterId === "vercel-ai-anthropic"
            ? baseObservation(
                adapterId,
                "ANTHROPIC-BOUNDARY-REFUSAL-01",
                anthropicRequestBody("json_schema"),
                200,
                anthropicResponseBody({ blocks: [{ type: "text", text: REFUSAL_TEXT }], stopReason: "refusal" }),
                { normalizedError: { category: "REFUSAL", messageClass: "AI_NoObjectGeneratedError" } },
              )
            : baseObservation(
                adapterId,
                adapterId === "litellm-zai"
                  ? "LITELLM-ZAI-BOUNDARY-REFUSAL-01"
                  : "OPENAI-BOUNDARY-REFUSAL-01",
                openAIRequestBody("json_schema"),
                200,
                openAIResponseBody({ content: null, refusal: REFUSAL_TEXT }),
                { normalizedResult: openAIResult({ content: null, refusal: REFUSAL_TEXT, finishReason: "stop" }) },
              ),
      },
      {
        label: "incomplete",
        mode: "json_schema",
        expected: "INCOMPLETE",
        build: (adapterId) =>
          adapterId === "vercel-ai-anthropic"
            ? baseObservation(
                adapterId,
                "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
                anthropicRequestBody("json_schema"),
                200,
                anthropicResponseBody({ blocks: [{ type: "text", text: TRUNCATED_TEXT }], stopReason: "max_tokens" }),
                { normalizedError: { category: "INCOMPLETE", messageClass: "AI_NoObjectGeneratedError" } },
              )
            : baseObservation(
                adapterId,
                adapterId === "litellm-zai"
                  ? "LITELLM-ZAI-BOUNDARY-INCOMPLETE-01"
                  : "OPENAI-BOUNDARY-INCOMPLETE-01",
                openAIRequestBody("json_schema"),
                200,
                openAIResponseBody({ content: TRUNCATED_TEXT, finishReason: "length" }),
                { normalizedResult: openAIResult({ content: TRUNCATED_TEXT, finishReason: "length" }) },
              ),
      },
    ];

    for (const row of matrix) {
      const categories: ResponseClass[] = [];
      for (const adapterId of ["openai-node", "vercel-ai-anthropic", "litellm-zai"] as const) {
        const obs = row.build(adapterId);
        const out = normalizeAndLog(`unification/matrix-${row.label}`, obs, row.mode, `semantic ${row.label} per adapter`);
        categories.push(out.category);
      }
      expect(new Set(categories).size).toBe(1);
      expect(categories[0]).toBe(row.expected);
    }
  });
});

// ---------------------------------------------------------------------------
// Frozen-capture check: re-normalize the real T004/T005/T006 observations
// ---------------------------------------------------------------------------

describe("frozen captures (T004/T005/T006 real observations)", () => {
  it("every runnable fixture's captured observation normalizes to its frozen expected.responseClass", () => {
    const fixtureDir = join(PROJECT_ROOT, "05_tests", "fixtures", "clean");
    const modeByFixture = new Map<string, OutputMode>();
    const classByFixture = new Map<string, ResponseClass>();
    for (const file of readdirSync(fixtureDir).filter((n) => n.endsWith(".json"))) {
      const parsed = JSON.parse(readFileSync(join(fixtureDir, file), "utf-8")) as {
        fixture_id: string;
        mode: OutputMode;
        expected: { responseClass: ResponseClass };
      };
      modeByFixture.set(parsed.fixture_id, parsed.mode);
      classByFixture.set(parsed.fixture_id, parsed.expected.responseClass);
    }

    const captureFiles = [
      "07_evidence/t004/openai-adapter-captures.json",
      "07_evidence/t005/vercel-anthropic-adapter-captures.json",
      "07_evidence/t006/litellm-adapter-captures.json",
    ];
    const checked: string[] = [];
    const skippedNotApplicable: string[] = [];
    const mismatches: string[] = [];
    for (const rel of captureFiles) {
      const doc = JSON.parse(readFileSync(join(PROJECT_ROOT, rel), "utf-8")) as {
        verdicts: Array<{
          fixture_id: string;
          expected_verdict: string;
          wire?: WireObservation | null;
        }>;
      };
      for (const verdict of doc.verdicts) {
        const fixtureId = verdict.fixture_id;
        if (verdict.wire === undefined || verdict.wire === null) {
          skippedNotApplicable.push(fixtureId);
          continue;
        }
        const expected = classByFixture.get(fixtureId);
        const mode = modeByFixture.get(fixtureId);
        expect(expected).toBeDefined();
        expect(mode).toBeDefined();
        const out = normalizeResponse(verdict.wire, { mode });
        LOG.push({
          case: "frozen-capture",
          adapterId: verdict.wire.adapterId,
          fixtureId,
          input: {
            status: verdict.wire.responseStatus,
            envelope: detectEnvelope(verdict.wire.responseBody),
            mode: mode as string,
            signal: `frozen expected.responseClass ${expected}`,
          },
          output: { category: out.category, inconclusive: out.inconclusive, reason: out.reason },
        });
        checked.push(fixtureId);
        if (out.category !== expected) {
          mismatches.push(`${fixtureId}: expected ${expected}, got ${out.category}`);
        }
      }
    }
    // 30 fixtures, 2 vercel-ai-anthropic json_object fixtures are
    // NOT_APPLICABLE (D4) and never produce an observation.
    expect(checked.length).toBe(28);
    expect(skippedNotApplicable.sort()).toEqual([
      "ANTHROPIC-MODE-SWITCH-01",
      "ANTHROPIC-RESPONSE-JSON-OBJECT-01",
    ]);
    expect(mismatches).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Evidence log
// ---------------------------------------------------------------------------

describe("evidence log", () => {
  it("writes the deterministic per-case classification log", () => {
    const byCategory = new Map<string, number>();
    for (const entry of LOG) {
      byCategory.set(
        entry.output.category,
        (byCategory.get(entry.output.category) ?? 0) + 1,
      );
    }
    // Every one of the nine §6.5 categories must appear in the log.
    for (const category of [
      "STRUCTURED_TEXT",
      "JSON_OBJECT_TEXT",
      "TOOL_ARGUMENTS",
      "REFUSAL",
      "INCOMPLETE",
      "PROVIDER_ERROR",
      "EXPLICIT_UNSUPPORTED",
      "ADAPTER_PARSE_ERROR",
      "HARNESS_ERROR",
    ]) {
      expect(byCategory.get(category) ?? 0).toBeGreaterThan(0);
    }
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    const sorted = [...LOG].sort((a, b) =>
      `${a.case}/${a.adapterId}`.localeCompare(`${b.case}/${b.adapterId}`),
    );
    writeFileSync(
      join(EVIDENCE_DIR, "normalizer-classification-log.json"),
      `${JSON.stringify(
        {
          schema_version: "provider-contract.t007-log/v1",
          task: "P040-T007",
          cases: sorted,
          counts_by_category: Object.fromEntries(
            [...byCategory.entries()].sort(),
          ),
        },
        null,
        2,
      )}\n`,
      "utf-8",
    );
    expect(sorted.length).toBeGreaterThan(0);
  });
});
