/**
 * P040 ProviderContract — error taxonomy (T007).
 *
 * Pure mapping from a provider HTTP error envelope to the frozen §6.5
 * response/error categories. No adapter imports, no I/O, no retries:
 * classification only. The harness NEVER retries a real service on the
 * basis of this mapping — there is no real service (PROJECT_BOOK.md
 * §6.5: the 429 envelope is checked for mapping only).
 *
 * Precedence (frozen here so T008 can rely on it; see ADR-010):
 * - An HTTP 400 whose error code or message says the requested
 *   response format / schema / mode is not supported is
 *   EXPLICIT_UNSUPPORTED (the LiteLLM #37720 class: the provider
 *   refuses the contract explicitly instead of silently dropping it).
 * - Any other HTTP error status (400 without an unsupported signal,
 *   401/403/404, 429 rate limit, 500/502/503/504) is PROVIDER_ERROR.
 * - An error body that is not a recognised provider envelope is NOT a
 *   provider error at all: it classifies as HARNESS_ERROR, never as
 *   success and never as a provider error the oracle could excuse.
 *
 * Recognised provider error envelopes (the only shapes the three
 * pinned adapters can produce against the loopback mock):
 * - OpenAI-style: `{ error: { message, type, code } }` — openai-node
 *   and litellm-zai (Chat Completions).
 * - Anthropic-style: `{ type: "error", error: { type, message } }` —
 *   vercel-ai-anthropic (Messages API).
 */

import type { ResponseClass } from "./types.js";

/** Error categories this module can return. */
export type ErrorTaxonomyCategory =
  | "PROVIDER_ERROR"
  | "EXPLICIT_UNSUPPORTED"
  | "HARNESS_ERROR";

/** Hints the caller may already have from the SDK's own error object. */
export interface ErrorHints {
  /** SDK error code (e.g. OpenAI `error.code`, litellm `exc.code`). */
  code?: string;
  /** SDK error type (e.g. OpenAI `error.type`). */
  errorType?: string;
  /** SDK exception name (e.g. `BadRequestError`, `APICallError`). */
  messageClass?: string;
}

/** Result of classifying one provider HTTP error. */
export interface ClassifiedProviderError {
  category: ErrorTaxonomyCategory;
  /** HTTP status that was classified. */
  httpStatus: number;
  /** Provider error code, when the envelope carries one. */
  code?: string;
  /** Provider error type, when the envelope carries one. */
  errorType?: string;
  /** Provider error message, truncated to 500 chars, synthetic only. */
  message?: string;
  /** True for a 429 rate-limit envelope. Mapping only — never retried. */
  rateLimited: boolean;
  /**
   * Always false. A rate-limit (or any provider error) is mapped, never
   * retried: there is no real service to retry against, and the book
   * (§6.5) forbids automatic retries of an external service.
   */
  retryable: false;
  /** Stable reason string for evidence logs. */
  reason: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * The `error` object inside a recognised provider envelope, or null
 * when the body is not a recognised envelope. Returns the inner error
 * record plus which envelope shape it is.
 */
export function extractProviderErrorBody(
  body: unknown,
): { inner: Record<string, unknown>; envelope: "openai" | "anthropic" } | null {
  if (!isRecord(body)) return null;
  const error = body["error"];
  if (isRecord(error)) {
    // OpenAI-style: { error: { message, type, code } }.
    if (body["type"] === "error") {
      return { inner: error, envelope: "anthropic" };
    }
    return { inner: error, envelope: "openai" };
  }
  return null;
}

/** True when the body is a recognised provider error envelope. */
export function isKnownErrorEnvelope(body: unknown): boolean {
  return extractProviderErrorBody(body) !== null;
}

/**
 * True when the error signals that the requested contract is not
 * supported by the provider. Only meaningful for HTTP 400: a 400 whose
 * code is `unsupported_*` (the frozen golden uses
 * `unsupported_response_format`) or whose message says the
 * response_format / schema / mode / model is "not supported" /
 * "unsupported" is an explicit refusal of the contract, not a generic
 * provider failure. The same wording on any other status does NOT
 * promote the error to EXPLICIT_UNSUPPORTED — a 429 that mentions
 * "unsupported" is still a rate limit, a 500 still a server error.
 */
export function isUnsupportedErrorSignal(
  status: number,
  body: unknown,
  hints: ErrorHints = {},
): boolean {
  if (status !== 400) return false;
  const extracted = extractProviderErrorBody(body);
  const code =
    asNonEmptyString(hints.code) ??
    asNonEmptyString(extracted?.inner["code"]);
  if (code !== undefined && /^unsupported(_|$)/i.test(code)) return true;
  const message =
    asNonEmptyString(extracted?.inner["message"]) ??
    asNonEmptyString(isRecord(body) ? body["message"] : undefined);
  if (message !== undefined && /not supported|unsupported/i.test(message)) {
    return true;
  }
  return false;
}

/**
 * Classify one provider HTTP error from its status, body and optional
 * SDK hints. Returns HARNESS_ERROR (never success) when the body is
 * not a recognised provider error envelope — the caller must treat
 * that as an unjudgeable observation, not as a provider outcome.
 *
 * `retryable` is always false by construction (see the interface doc).
 */
export function classifyHttpError(
  status: number,
  body: unknown,
  hints: ErrorHints = {},
): ClassifiedProviderError {
  const extracted = extractProviderErrorBody(body);
  if (extracted === null) {
    return {
      category: "HARNESS_ERROR",
      httpStatus: status,
      rateLimited: false,
      retryable: false,
      reason:
        `HTTP ${status} with an unrecognised error envelope: ` +
        `not an OpenAI-style { error: {...} } or Anthropic-style ` +
        `{ type: "error", error: {...} } body; cannot be judged a ` +
        `provider error`,
    };
  }
  const inner = extracted.inner;
  const code =
    asNonEmptyString(hints.code) ?? asNonEmptyString(inner["code"]);
  const errorType =
    asNonEmptyString(hints.errorType) ?? asNonEmptyString(inner["type"]);
  const rawMessage = asNonEmptyString(inner["message"]);
  const message =
    rawMessage !== undefined ? rawMessage.slice(0, 500) : undefined;
  const rateLimited = status === 429;
  if (isUnsupportedErrorSignal(status, body, hints)) {
    return {
      category: "EXPLICIT_UNSUPPORTED",
      httpStatus: status,
      code,
      errorType,
      message,
      rateLimited,
      retryable: false,
      reason:
        `HTTP 400 explicitly refuses the requested contract ` +
        `(code ${code ?? "n/a"}): provider-side explicit unsupported, ` +
        `not a silent drop`,
    };
  }
  const kind =
    status === 429
      ? "rate limit"
      : status >= 500
        ? "server error"
        : status === 400
          ? "bad request"
          : `HTTP ${status} error`;
  return {
    category: "PROVIDER_ERROR",
    httpStatus: status,
    code,
    errorType,
    message,
    rateLimited,
    retryable: false,
    reason: `HTTP ${status} provider ${kind} (${code ?? errorType ?? "no code"})`,
  };
}

/**
 * Map a §6.5 category to the fixture verdict the oracle (T008) may
 * assign to it. Success categories (STRUCTURED_TEXT, JSON_OBJECT_TEXT,
 * TOOL_ARGUMENTS) map to PASS only when the fixture expects that class;
 * the oracle compares against `expected.responseClass` — this helper
 * only records which categories can ever be a pass and which can
 * never be one. REFUSAL / INCOMPLETE / PROVIDER_ERROR /
 * EXPLICIT_UNSUPPORTED are legitimate boundary outcomes (their
 * fixtures carry `expectedVerdict: PASS` with that response class);
 * ADAPTER_PARSE_ERROR / HARNESS_ERROR can never be a pass.
 */
export function categoryCanPass(category: ResponseClass): boolean {
  return (
    category === "STRUCTURED_TEXT" ||
    category === "JSON_OBJECT_TEXT" ||
    category === "TOOL_ARGUMENTS" ||
    category === "REFUSAL" ||
    category === "INCOMPLETE" ||
    category === "PROVIDER_ERROR" ||
    category === "EXPLICIT_UNSUPPORTED"
  );
}
