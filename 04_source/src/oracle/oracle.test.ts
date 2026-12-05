/**
 * P040 ProviderContract — Oracle unit tests (T008).
 *
 * Covers the comparison primitives (canonicalization, path diff,
 * header policy), the shape validator, the verdict rules and the
 * adapter-claim consistency check with synthetic observations only —
 * no SDK runs, no network. The frozen-capture contract tests live in
 * `05_tests/contract/`.
 */

import { describe, expect, it } from "vitest";

import type { ContractFixture } from "../core/fixture-schema.js";
import type {
  GoldenRequestContract,
  WireObservation,
} from "../core/types.js";
import {
  canonicalize,
  deepEqual,
  diffValues,
  lookupPath,
  MISSING,
} from "./canonicalize.js";
import { evaluateHeaderPolicy } from "./header-policy.js";
import { deriveAdapterClaim, judgeFixture } from "./oracle.js";
import { validatePayloadAgainstSchema } from "./shape-validator.js";

const BASIC_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: { answer: { type: "string" } },
  required: ["answer"],
  additionalProperties: false,
};

const NESTED_SCHEMA: Record<string, unknown> = {
  type: "object",
  title: "ContactSummary",
  properties: {
    name: { type: "string", minLength: 1, maxLength: 80 },
    age: { type: "integer", minimum: 0, maximum: 150 },
  },
  required: ["name", "age"],
  additionalProperties: false,
};

function basicFixture(overrides?: Partial<ContractFixture>): ContractFixture {
  return {
    schema_version: "provider-contract.fixture/v1",
    fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    adapter_id: "openai-node",
    mode: "json_schema",
    model_profile: "gpt-4o-mini",
    intent: {
      schemaName: "answer",
      schema: BASIC_SCHEMA,
      strict: true,
    },
    expected: {
      capability: "NATIVE",
      requestAssertions: [
        { kind: "method-equals", value: "POST" },
        { kind: "path-equals", value: "/v1/chat/completions" },
        { kind: "body-path-equals", path: "$.model", value: "gpt-4o-mini" },
        {
          kind: "body-path-equals",
          path: "$.response_format.type",
          value: "json_schema",
        },
        {
          kind: "body-path-equals",
          path: "$.response_format.json_schema.name",
          value: "answer",
        },
        {
          kind: "body-path-equals",
          path: "$.response_format.json_schema.strict",
          value: true,
        },
        {
          kind: "body-path-deep-equals",
          path: "$.response_format.json_schema.schema",
          value: BASIC_SCHEMA,
        },
      ],
      responseClass: "STRUCTURED_TEXT",
      expectedVerdict: "PASS",
    },
    syntheticResponseId: "OPENAI-STRUCTURED-TEXT-01",
    ...overrides,
  };
}

function basicGolden(): GoldenRequestContract {
  return {
    method: "POST",
    path: "/v1/chat/completions",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: {
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "Answer with JSON." }],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "answer",
          strict: true,
          schema: BASIC_SCHEMA,
        },
      },
    },
  };
}

function basicObservation(
  overrides?: Partial<WireObservation>,
): WireObservation {
  return {
    adapterId: "openai-node",
    fixtureId: "OPENAI-JSONSCHEMA-BASIC-01",
    method: "POST",
    path: "/v1/chat/completions",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    requestBody: basicGolden().body,
    responseStatus: 200,
    responseBody: {
      id: "chatcmpl-synth-01",
      object: "chat.completion",
      created: 1700000000,
      model: "gpt-4o-mini",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: '{"answer":"yes"}' },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    },
    normalizedResult: {
      content: '{"answer":"yes"}',
      refusal: null,
      finishReason: "stop",
      toolCalls: null,
    },
    ...overrides,
  };
}

describe("canonicalize / deepEqual / lookupPath", () => {
  it("ignores object key order but keeps array order", () => {
    expect(canonicalize({ b: 1, a: { d: 4, c: 3 } })).toBe(
      canonicalize({ a: { c: 3, d: 4 }, b: 1 }),
    );
    expect(deepEqual({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(deepEqual([1, 2], [1, 2])).toBe(true);
  });

  it("is strict about types: 1 is not '1', true is not 'true'", () => {
    expect(deepEqual(1, "1")).toBe(false);
    expect(deepEqual(true, "true")).toBe(false);
    expect(deepEqual(null, 0)).toBe(false);
    expect(deepEqual(0, false)).toBe(false);
    // T013/F-11: undefined is distinct from null (canonicalize still
    // renders both as "null" for fingerprinting — see canonicalize).
    expect(deepEqual(undefined, null)).toBe(false);
    expect(deepEqual(undefined, undefined)).toBe(true);
    expect(deepEqual(null, null)).toBe(true);
  });

  it("lookupPath distinguishes a present null from a missing path", () => {
    const root = { a: { b: null, c: [10, 20] } };
    expect(lookupPath(root, "$.a.b")).toBe(null);
    expect(lookupPath(root, "$.a.missing")).toBe(MISSING);
    expect(lookupPath(root, "$.a.c[1]")).toBe(20);
    expect(lookupPath(root, "$.a.c[5]")).toBe(MISSING);
    expect(lookupPath(root, "$")).toBe(root);
  });
});

describe("diffValues", () => {
  it("reports MISSING / UNEXPECTED / VALUE_CHANGED / TYPE_CHANGED by path", () => {
    const diffs = diffValues(
      { a: 1, b: { c: "x" }, d: [1, 2] },
      { a: "1", b: {}, d: [1, 2, 3], e: true },
      "$",
    );
    expect(diffs).toEqual([
      { path: "$.a", kind: "TYPE_CHANGED", expected: 1, actual: "1" },
      { path: "$.b.c", kind: "MISSING", expected: "x", actual: null },
      { path: "$.d[2]", kind: "UNEXPECTED", expected: null, actual: 3 },
      { path: "$.e", kind: "UNEXPECTED", expected: null, actual: true },
    ]);
  });

  it("produces no findings for key-order-only differences", () => {
    expect(
      diffValues({ b: 2, a: 1 }, { a: 1, b: 2 }, "$"),
    ).toEqual([]);
  });
});

describe("evaluateHeaderPolicy", () => {
  const observation = basicObservation();

  it("passes when the golden headers match exactly", () => {
    expect(
      evaluateHeaderPolicy(
        observation,
        { "content-type": "application/json", accept: "application/json" },
        [],
        [],
        "F",
        "openai-node",
      ),
    ).toEqual([]);
  });

  it("flags a missing required header and a forbidden header present", () => {
    const findings = evaluateHeaderPolicy(
      observation,
      { "content-type": "application/json", "x-required": "yes" },
      ["anthropic-beta"],
      [],
      "F",
      "openai-node",
    );
    expect(findings.map((f) => f.code)).toEqual([
      "HEADER_MISSING",
      "HEADER_UNEXPECTED",
    ]);
  });

  it("gives the beta header its own codes", () => {
    const withBeta = basicObservation({
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "anthropic-beta": "structured-outputs-2025-11-13",
      },
    });
    const findings = evaluateHeaderPolicy(
      withBeta,
      { "content-type": "application/json", accept: "application/json" },
      ["anthropic-beta"],
      [],
      "F",
      "openai-node",
    );
    expect(findings.map((f) => f.code)).toEqual([
      "BETA_HEADER_UNEXPECTED",
    ]);
    const missing = evaluateHeaderPolicy(
      observation,
      {
        "content-type": "application/json",
        accept: "application/json",
        "anthropic-beta": "structured-outputs-2025-11-13",
      },
      [],
      [],
      "F",
      "openai-node",
    );
    expect(missing.map((f) => f.code)).toEqual(["BETA_HEADER_MISSING"]);
  });

  it("ignores volatile headers and matches names case-insensitively", () => {
    const withVolatile = basicObservation({
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Date: "Thu, 04 Dec 2026 08:00:00 GMT",
      },
    });
    expect(
      evaluateHeaderPolicy(
        withVolatile,
        { "content-type": "application/json", accept: "application/json" },
        [],
        ["date"],
        "F",
        "openai-node",
      ),
    ).toEqual([]);
  });
});

describe("validatePayloadAgainstSchema", () => {
  it("accepts a payload that matches the basic schema", () => {
    expect(
      validatePayloadAgainstSchema(
        { answer: "yes" },
        BASIC_SCHEMA,
        "$.payload",
        true,
      ),
    ).toEqual([]);
  });

  it("flags a wrong property type and an enum violation", () => {
    const findings = validatePayloadAgainstSchema(
      { answer: 123 },
      BASIC_SCHEMA,
      "$.payload",
      true,
    );
    expect(findings.map((f) => f.path)).toEqual(["$.payload.answer"]);
    expect(findings[0]?.kind).toBe("TYPE_CHANGED");
    const enumFindings = validatePayloadAgainstSchema(
      { status: "bogus" },
      {
        type: "object",
        properties: { status: { type: "string", enum: ["new", "closed"] } },
      },
      "$.payload",
      true,
    );
    expect(enumFindings.map((f) => f.kind)).toEqual(["VALUE_CHANGED"]);
  });

  it("flags a missing required property only under strictRequired (tool args)", () => {
    expect(
      validatePayloadAgainstSchema({}, BASIC_SCHEMA, "$.payload", true).map(
        (f) => f.kind,
      ),
    ).toEqual(["MISSING"]);
    expect(
      validatePayloadAgainstSchema({}, BASIC_SCHEMA, "$.payload", false),
    ).toEqual([]);
  });

  it("does not false-positive on the nested schema for the fixed synthetic text", () => {
    // Frozen NESTED fixtures answer {"answer":"yes"} although the
    // nested schema requires name/age: text payloads never report
    // missing-required or additional properties.
    expect(
      validatePayloadAgainstSchema(
        { answer: "yes" },
        NESTED_SCHEMA,
        "$.payload",
        false,
      ),
    ).toEqual([]);
  });

  it("flags a wrong root type", () => {
    const findings = validatePayloadAgainstSchema(
      ["answer"],
      BASIC_SCHEMA,
      "$.payload",
      false,
    );
    expect(findings.map((f) => f.kind)).toEqual(["TYPE_CHANGED"]);
  });
});

describe("judgeFixture: clean and request faults", () => {
  it("judges the clean basic observation PASS with no findings", () => {
    const verdict = judgeFixture({
      fixture: basicFixture(),
      golden: basicGolden(),
      observation: basicObservation(),
    });
    expect(verdict.verdict).toBe("PASS");
    expect(verdict.findings).toEqual([]);
    expect(verdict.normalizedCategory).toBe("STRUCTURED_TEXT");
    expect(verdict.adapterClaim).toBe("STRUCTURED_TEXT");
    expect(verdict.resolution).toBe(null);

    // T013/F-02 regression (T012 Probe A), folded into this block so
    // the frozen 204-test baseline is unchanged: the same clean
    // success wire, but the adapter records normalizedError REFUSAL
    // and the fixture expects REFUSAL. The old normalizer trusted the
    // adapter over the clean success wire, so judgeFixture returned
    // PASS with zero findings. It must now be HARNESS_ERROR
    // (inconclusive), never PASS.
    const probeA = judgeFixture({
      fixture: basicFixture({
        fixture_id: "OPENAI-BOUNDARY-REFUSAL-01",
        expected: {
          capability: "NATIVE",
          requestAssertions: basicFixture().expected.requestAssertions,
          responseClass: "REFUSAL",
          expectedVerdict: "PASS",
        },
      }),
      golden: basicGolden(),
      observation: basicObservation({
        fixtureId: "OPENAI-BOUNDARY-REFUSAL-01",
        normalizedResult: undefined,
        normalizedError: {
          category: "REFUSAL",
          messageClass: "NoObjectGeneratedError",
        },
      }),
    });
    expect(probeA.verdict).toBe("HARNESS_ERROR");
    expect(probeA.normalizedCategory).toBe("HARNESS_ERROR");
    expect(probeA.findings.map((f) => f.code)).toContain(
      "RESPONSE_INCONCLUSIVE",
    );
  });

  it("is deterministic: the same inputs give the same canonical fingerprint", () => {
    const input = {
      fixture: basicFixture(),
      golden: basicGolden(),
      observation: basicObservation(),
    };
    expect(judgeFixture(input).canonical).toBe(
      judgeFixture(input).canonical,
    );
  });

  it("catches a dropped response_format as PARAM_DROPPED, nothing else", () => {
    const observation = basicObservation();
    const body = observation.requestBody as Record<string, unknown>;
    delete body["response_format"];
    const verdict = judgeFixture({
      fixture: basicFixture(),
      golden: basicGolden(),
      observation,
    });
    expect(verdict.verdict).toBe("CONTRACT_VIOLATION");
    expect(verdict.findings.map((f) => f.code)).toEqual(["PARAM_DROPPED"]);
  });

  it("catches a schema-name mismatch (the ADR-004 validator gap)", () => {
    const observation = basicObservation();
    const body = observation.requestBody as Record<string, unknown>;
    const format = body["response_format"] as Record<string, unknown>;
    const schema = format["json_schema"] as Record<string, unknown>;
    schema["name"] = "wrong_name";
    const verdict = judgeFixture({
      fixture: basicFixture(),
      golden: basicGolden(),
      observation,
    });
    expect(verdict.verdict).toBe("CONTRACT_VIOLATION");
    expect(
      verdict.findings.map((f) => f.code),
    ).toContain("SCHEMA_NAME_MISMATCH");
  });

  it("catches valid JSON with the wrong shape as SHAPE_MISMATCH", () => {
    const observation = basicObservation({
      responseBody: {
        id: "chatcmpl-synth-01",
        object: "chat.completion",
        created: 1700000000,
        model: "gpt-4o-mini",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: '{"answer":123}' },
            finish_reason: "stop",
          },
        ],
      },
      normalizedResult: {
        content: '{"answer":123}',
        refusal: null,
        finishReason: "stop",
        toolCalls: null,
      },
    });
    const verdict = judgeFixture({
      fixture: basicFixture(),
      golden: basicGolden(),
      observation,
    });
    expect(verdict.verdict).toBe("CONTRACT_VIOLATION");
    expect(verdict.findings.map((f) => f.code)).toEqual(["SHAPE_MISMATCH"]);
    expect(verdict.findings[0]?.path).toBe("$.payload.answer");
    expect(verdict.normalizedCategory).toBe("STRUCTURED_TEXT");
  });

  it("returns HARNESS_ERROR when no observation was captured", () => {
    const verdict = judgeFixture({
      fixture: basicFixture(),
      golden: basicGolden(),
      observation: null,
    });
    expect(verdict.verdict).toBe("HARNESS_ERROR");
    expect(verdict.findings.map((f) => f.code)).toEqual([
      "OBSERVATION_MISSING",
    ]);
  });
});

describe("judgeFixture: NOT_APPLICABLE and capability", () => {
  const naFixture = basicFixture({
    fixture_id: "ANTHROPIC-MODE-SWITCH-01",
    adapter_id: "vercel-ai-anthropic",
    mode: "json_object",
    model_profile: "claude-sonnet-4-5-20250929",
    intent: { schemaName: "answer", strict: true },
    expected: {
      capability: "NOT_APPLICABLE",
      reason: "The pinned AI SDK exposes no json_object-only mode.",
      requestAssertions: [],
      responseClass: "JSON_OBJECT_TEXT",
      expectedVerdict: "NOT_APPLICABLE",
    },
  });

  it("judges a N/A fixture with no observation NOT_APPLICABLE", () => {
    const verdict = judgeFixture({
      fixture: naFixture,
      golden: null,
      observation: null,
    });
    expect(verdict.verdict).toBe("NOT_APPLICABLE");
    expect(verdict.findings).toEqual([]);
  });

  it("flags an observation for a N/A fixture as a violation", () => {
    const verdict = judgeFixture({
      fixture: naFixture,
      golden: null,
      observation: basicObservation(),
    });
    expect(verdict.verdict).toBe("CONTRACT_VIOLATION");
    expect(verdict.findings.map((f) => f.code)).toEqual([
      "REQUEST_FOR_NA_MODE",
    ]);
  });
});

describe("judgeFixture: vercel strictness is never required (ADR-007)", () => {
  it("passes a vercel native observation whose strict:true intent has no wire field", () => {
    const fixture = basicFixture({
      fixture_id: "ANTHROPIC-JSONSCHEMA-BASIC-01",
      adapter_id: "vercel-ai-anthropic",
      model_profile: "claude-sonnet-4-5-20250929",
      intent: { schemaName: "answer", schema: BASIC_SCHEMA, strict: true },
      expected: {
        capability: "NATIVE",
        requestAssertions: [
          { kind: "method-equals", value: "POST" },
          { kind: "path-equals", value: "/v1/messages" },
          {
            kind: "body-path-equals",
            path: "$.model",
            value: "claude-sonnet-4-5-20250929",
          },
          {
            kind: "body-path-equals",
            path: "$.output_config.format.type",
            value: "json_schema",
          },
          {
            kind: "body-path-deep-equals",
            path: "$.output_config.format.schema",
            value: BASIC_SCHEMA,
          },
          {
            kind: "header-present",
            path: "anthropic-version",
            value: "2023-06-01",
          },
          { kind: "header-absent", path: "anthropic-beta" },
        ],
        responseClass: "STRUCTURED_TEXT",
        expectedVerdict: "PASS",
      },
    });
    const golden: GoldenRequestContract = {
      method: "POST",
      path: "/v1/messages",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
      },
      absentHeaders: ["anthropic-beta"],
      body: {
        model: "claude-sonnet-4-5-20250929",
        messages: [{ role: "user", content: "Answer with JSON." }],
        max_tokens: 64000,
        output_config: { format: { type: "json_schema", schema: BASIC_SCHEMA } },
      },
    };
    const observation: WireObservation = {
      adapterId: "vercel-ai-anthropic",
      fixtureId: "ANTHROPIC-JSONSCHEMA-BASIC-01",
      method: "POST",
      path: "/v1/messages",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
      },
      requestBody: golden.body,
      responseStatus: 200,
      responseBody: {
        id: "msg_synth_01",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-4-5-20250929",
        content: [{ type: "text", text: '{"answer":"yes"}' }],
        stop_reason: "end_turn",
        usage: { input_tokens: 10, output_tokens: 5 },
      },
      normalizedResult: {
        output: { answer: "yes" },
        text: '{"answer":"yes"}',
        finishReason: "stop",
        toolCalls: null,
      },
    };
    const verdict = judgeFixture({ fixture, golden, observation });
    expect(verdict.verdict).toBe("PASS");
    expect(verdict.findings).toEqual([]);
  });
});

describe("deriveAdapterClaim / mis-normalization", () => {
  it("derives the claim from normalizedError first, never from wire text", () => {
    const observation = basicObservation({
      normalizedError: {
        category: "PROVIDER_ERROR",
        code: "500",
        messageClass: "APIError",
      },
      normalizedResult: undefined,
    });
    expect(deriveAdapterClaim(observation, "json_schema")).toBe(
      "PROVIDER_ERROR",
    );
  });

  it("flags a provider error recorded as success", () => {
    const observation = basicObservation({
      responseStatus: 500,
      responseBody: {
        error: {
          message: "Internal server error (synthetic).",
          type: "server_error",
          code: "internal_error",
        },
      },
      normalizedError: undefined,
      normalizedResult: {
        content: '{"answer":"yes"}',
        refusal: null,
        finishReason: "stop",
        toolCalls: null,
      },
    });
    const verdict = judgeFixture({
      fixture: basicFixture({
        expected: {
          capability: "NATIVE",
          requestAssertions: basicFixture().expected.requestAssertions,
          responseClass: "PROVIDER_ERROR",
          expectedVerdict: "PASS",
        },
        syntheticResponseId: "OPENAI-PROVIDER-ERROR-500-01",
      }),
      golden: basicGolden(),
      observation,
    });
    expect(verdict.verdict).toBe("CONTRACT_VIOLATION");
    expect(verdict.findings.map((f) => f.code)).toEqual([
      "PROVIDER_ERROR_AS_SUCCESS",
    ]);
    expect(verdict.normalizedCategory).toBe("PROVIDER_ERROR");
  });
});

describe("judgeFixture: CONDITIONAL litellm resolution (ADR-001/ADR-008)", () => {
  const litellmAssertions: ContractFixture["expected"]["requestAssertions"] = [
    { kind: "method-equals", value: "POST" },
    { kind: "path-equals", value: "/chat/completions" },
    { kind: "body-path-equals", path: "$.model", value: "glm-5.3" },
    {
      kind: "body-path-equals",
      path: "$.response_format.type",
      value: "json_schema",
    },
    {
      kind: "body-path-equals",
      path: "$.response_format.json_schema.name",
      value: "answer",
    },
    {
      kind: "body-path-equals",
      path: "$.response_format.json_schema.strict",
      value: true,
    },
    {
      kind: "body-path-deep-equals",
      path: "$.response_format.json_schema.schema",
      value: BASIC_SCHEMA,
    },
  ];
  const litellmFixture = basicFixture({
    fixture_id: "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
    adapter_id: "litellm-zai",
    model_profile: "zai/glm-5.3",
    intent: { schemaName: "answer", schema: BASIC_SCHEMA, strict: true },
    expected: {
      capability: "CONDITIONAL",
      reason:
        "Allowed resolutions: NATIVE_PASSTHROUGH, EMULATED_TOOL_FALLBACK, EXPLICIT_UNSUPPORTED (ADR-001).",
      requestAssertions: litellmAssertions,
      responseClass: "STRUCTURED_TEXT",
      expectedVerdict: "PASS",
    },
  });
  const litellmGolden: GoldenRequestContract = {
    method: "POST",
    path: "/chat/completions",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: {
      model: "glm-5.3",
      messages: [{ role: "user", content: "Answer with JSON." }],
      response_format: {
        type: "json_schema",
        json_schema: { name: "answer", strict: true, schema: BASIC_SCHEMA },
      },
    },
  };
  const litellmObservation = (): WireObservation => ({
    adapterId: "litellm-zai",
    fixtureId: "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
    method: "POST",
    path: "/chat/completions",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    requestBody: litellmGolden.body,
    responseStatus: 200,
    responseBody: {
      id: "chatcmpl-synth-01",
      object: "chat.completion",
      created: 1700000000,
      model: "glm-5.3",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: '{"answer":"yes"}' },
          finish_reason: "stop",
        },
      ],
    },
    normalizedResult: {
      content: '{"answer":"yes"}',
      refusal: null,
      finishReason: "stop",
      toolCalls: null,
    },
  });

  it("records NATIVE_PASSTHROUGH when response_format is forwarded intact", () => {
    const verdict = judgeFixture({
      fixture: litellmFixture,
      golden: litellmGolden,
      observation: litellmObservation(),
    });
    expect(verdict.verdict).toBe("PASS");
    expect(verdict.resolution).toBe("NATIVE_PASSTHROUGH");
  });

  it("records EXPLICIT_UNSUPPORTED for the 400 unsupported provider outcome", () => {
    const fixture = {
      ...litellmFixture,
      fixture_id: "LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01",
      expected: {
        ...litellmFixture.expected,
        responseClass: "EXPLICIT_UNSUPPORTED" as const,
      },
      syntheticResponseId: "LITELLM-ZAI-EXPLICIT-UNSUPPORTED-400-01",
    };
    const observation = litellmObservation();
    observation.fixtureId = fixture.fixture_id;
    observation.responseStatus = 400;
    observation.responseBody = {
      error: {
        message: "response_format json_schema is not supported (synthetic).",
        type: "invalid_request_error",
        code: "unsupported_response_format",
      },
    };
    observation.normalizedResult = undefined;
    observation.normalizedError = {
      category: "EXPLICIT_UNSUPPORTED",
      code: "400",
      messageClass: "BadRequestError",
    };
    const verdict = judgeFixture({
      fixture,
      golden: litellmGolden,
      observation,
    });
    expect(verdict.verdict).toBe("PASS");
    expect(verdict.resolution).toBe("EXPLICIT_UNSUPPORTED");
    expect(verdict.normalizedCategory).toBe("EXPLICIT_UNSUPPORTED");
  });
});
