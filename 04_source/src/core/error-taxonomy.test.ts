/**
 * P040 ProviderContract — error-taxonomy unit tests (T007).
 *
 * Pure mapping tests: no SDK, no network, no mock. Every case uses a
 * synthetic envelope only (the frozen golden envelopes or small
 * hand-built variants of them).
 */

import { describe, expect, it } from "vitest";

import {
  categoryCanPass,
  classifyHttpError,
  extractProviderErrorBody,
  isKnownErrorEnvelope,
  isUnsupportedErrorSignal,
} from "./error-taxonomy.js";

const OPENAI_500_BODY = {
  error: {
    message: "Internal server error (synthetic).",
    type: "server_error",
    code: "internal_error",
  },
};

const OPENAI_400_UNSUPPORTED_BODY = {
  error: {
    message:
      "response_format of type json_schema is not supported for this model (synthetic).",
    type: "invalid_request_error",
    code: "unsupported_response_format",
  },
};

const OPENAI_400_GENERIC_BODY = {
  error: {
    message: "Invalid request (synthetic).",
    type: "invalid_request_error",
    code: "invalid_request",
  },
};

const ANTHROPIC_429_BODY = {
  type: "error",
  error: {
    type: "rate_limit_error",
    message: "Rate limit exceeded (synthetic).",
  },
};

describe("isKnownErrorEnvelope", () => {
  it("recognises the OpenAI-style { error: {...} } envelope", () => {
    expect(isKnownErrorEnvelope(OPENAI_500_BODY)).toBe(true);
    expect(isKnownErrorEnvelope(OPENAI_400_UNSUPPORTED_BODY)).toBe(true);
  });

  it("recognises the Anthropic-style { type: 'error', error: {...} } envelope", () => {
    expect(isKnownErrorEnvelope(ANTHROPIC_429_BODY)).toBe(true);
  });

  it("rejects success envelopes and unknown shapes", () => {
    expect(
      isKnownErrorEnvelope({
        choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
      }),
    ).toBe(false);
    expect(isKnownErrorEnvelope({ unexpected: true })).toBe(false);
    expect(isKnownErrorEnvelope(null)).toBe(false);
    expect(isKnownErrorEnvelope("Internal server error")).toBe(false);
    expect(isKnownErrorEnvelope({ error: "a bare string is not an envelope" })).toBe(false);
  });
});

describe("extractProviderErrorBody", () => {
  it("returns the inner error and the envelope kind", () => {
    expect(extractProviderErrorBody(OPENAI_500_BODY)).toEqual({
      inner: OPENAI_500_BODY.error,
      envelope: "openai",
    });
    expect(extractProviderErrorBody(ANTHROPIC_429_BODY)).toEqual({
      inner: ANTHROPIC_429_BODY.error,
      envelope: "anthropic",
    });
  });

  it("returns null for anything else", () => {
    expect(extractProviderErrorBody({})).toBeNull();
    expect(extractProviderErrorBody(null)).toBeNull();
  });
});

describe("isUnsupportedErrorSignal", () => {
  it("is true for HTTP 400 with code unsupported_response_format", () => {
    expect(
      isUnsupportedErrorSignal(400, OPENAI_400_UNSUPPORTED_BODY),
    ).toBe(true);
  });

  it("is true for HTTP 400 with a 'not supported' message and no code", () => {
    expect(
      isUnsupportedErrorSignal(400, {
        error: { message: "json_schema is not supported for this model.", type: "invalid_request_error" },
      }),
    ).toBe(true);
  });

  it("is true for HTTP 400 with the signal in the SDK hint code", () => {
    expect(
      isUnsupportedErrorSignal(
        400,
        { error: { message: "Bad request.", type: "invalid_request_error" } },
        { code: "unsupported_response_format" },
      ),
    ).toBe(true);
  });

  it("is false for a 400 with no unsupported signal", () => {
    expect(isUnsupportedErrorSignal(400, OPENAI_400_GENERIC_BODY)).toBe(false);
  });

  it("is false for the same wording on any other status (429 / 500 stay provider errors)", () => {
    expect(
      isUnsupportedErrorSignal(429, {
        error: { message: "unsupported model.", type: "rate_limit_error", code: "unsupported_response_format" },
      }),
    ).toBe(false);
    expect(
      isUnsupportedErrorSignal(500, OPENAI_400_UNSUPPORTED_BODY),
    ).toBe(false);
  });
});

describe("classifyHttpError", () => {
  it("HTTP 500 OpenAI envelope → PROVIDER_ERROR, never retryable", () => {
    const out = classifyHttpError(500, OPENAI_500_BODY);
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.httpStatus).toBe(500);
    expect(out.code).toBe("internal_error");
    expect(out.errorType).toBe("server_error");
    expect(out.rateLimited).toBe(false);
    expect(out.retryable).toBe(false);
  });

  it("HTTP 429 Anthropic envelope → PROVIDER_ERROR with rateLimited true, never retryable", () => {
    const out = classifyHttpError(429, ANTHROPIC_429_BODY);
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.rateLimited).toBe(true);
    // Mapping only (book §6.5): the harness must never retry a real
    // service on the basis of this mapping — there is no real service.
    expect(out.retryable).toBe(false);
    expect(out.errorType).toBe("rate_limit_error");
  });

  it("HTTP 429 OpenAI-style envelope → PROVIDER_ERROR, rateLimited true", () => {
    const out = classifyHttpError(429, {
      error: { message: "Rate limit.", type: "rate_limit_error", code: "rate_limit_exceeded" },
    });
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.rateLimited).toBe(true);
    expect(out.retryable).toBe(false);
  });

  it("HTTP 400 unsupported_response_format → EXPLICIT_UNSUPPORTED", () => {
    const out = classifyHttpError(400, OPENAI_400_UNSUPPORTED_BODY);
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
    expect(out.code).toBe("unsupported_response_format");
    expect(out.rateLimited).toBe(false);
    expect(out.retryable).toBe(false);
  });

  it("HTTP 400 Anthropic-style unsupported envelope → EXPLICIT_UNSUPPORTED", () => {
    const out = classifyHttpError(400, {
      type: "error",
      error: {
        type: "invalid_request_error",
        message: "output_config of type json_schema is not supported.",
      },
    });
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
  });

  it("HTTP 400 without an unsupported signal → PROVIDER_ERROR (not unsupported)", () => {
    const out = classifyHttpError(400, OPENAI_400_GENERIC_BODY);
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.code).toBe("invalid_request");
  });

  it("HTTP 503 / 502 → PROVIDER_ERROR", () => {
    expect(
      classifyHttpError(503, {
        error: { message: "Overloaded.", type: "server_error", code: "overloaded" },
      }).category,
    ).toBe("PROVIDER_ERROR");
    expect(
      classifyHttpError(502, {
        error: { message: "Bad gateway.", type: "server_error", code: "bad_gateway" },
      }).category,
    ).toBe("PROVIDER_ERROR");
  });

  it("unknown envelope → HARNESS_ERROR, never success, never a provider error", () => {
    const out = classifyHttpError(500, { unexpected: true });
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.retryable).toBe(false);
    const out2 = classifyHttpError(400, "plain text body");
    expect(out2.category).toBe("HARNESS_ERROR");
  });

  it("truncates a long provider message to 500 chars", () => {
    const out = classifyHttpError(500, {
      error: { message: "x".repeat(600), type: "server_error", code: "internal_error" },
    });
    expect(out.message?.length).toBe(500);
  });

  it("prefers the SDK hint code when the envelope carries none", () => {
    const out = classifyHttpError(
      400,
      { error: { message: "response_format not supported.", type: "invalid_request_error" } },
      { code: "unsupported_response_format" },
    );
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
    expect(out.code).toBe("unsupported_response_format");
  });
});

describe("categoryCanPass", () => {
  it("success and legitimate boundary categories can pass", () => {
    for (const c of [
      "STRUCTURED_TEXT",
      "JSON_OBJECT_TEXT",
      "TOOL_ARGUMENTS",
      "REFUSAL",
      "INCOMPLETE",
      "PROVIDER_ERROR",
      "EXPLICIT_UNSUPPORTED",
    ] as const) {
      expect(categoryCanPass(c)).toBe(true);
    }
  });

  it("parse / harness errors can never pass", () => {
    expect(categoryCanPass("ADAPTER_PARSE_ERROR")).toBe(false);
    expect(categoryCanPass("HARNESS_ERROR")).toBe(false);
  });
});
