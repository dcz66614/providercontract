/**
 * P040 ProviderContract — response normalizer (T007).
 *
 * Maps one frozen `WireObservation` (PROJECT_BOOK.md §6.2, plan §4.3)
 * onto the fixed §6.5 categories, the SAME way for all three adapters.
 * The normalizer reads only the observation — the wire envelope
 * (`responseStatus` / `responseBody`), the SDK-parsed
 * `normalizedResult` / `normalizedError` the adapter recorded, and the
 * captured `requestBody` — and never touches an adapter's wire mapping
 * (T004–T006 are untouched by this task).
 *
 * Why this exists: the three adapters surface the same provider
 * outcome differently at the adapter level —
 * - litellm returns refusal / incomplete as NORMAL completions
 *   (`refusal` field / `finish_reason: "length"`, T006);
 * - Vercel throws `AI_NoObjectGeneratedError` for both and classifies
 *   via the wire `stop_reason` (`refusal` / `max_tokens`, T005);
 * - OpenAI parses them via the SDK into `normalizedResult`
 *   (`refusal` / `finish_reason`, T004).
 * The normalizer unifies them: the same synthetic response gets the
 * same category regardless of adapter. The `adapterId` on the
 * observation is carried into the detail for provenance only and NEVER
 * influences the classification (tested by swapping it).
 *
 * Classification precedence (ADR-010; deterministic, fail-closed):
 * 0. Malformed observation (missing / non-object response body with
 *    no usable SDK result, missing status) → HARNESS_ERROR,
 *    inconclusive. Never success.
 * 1. `normalizedError` present (the SDK threw or the runner reported
 *    an error) → error path, NEVER success:
 *    - HARNESS_ERROR → HARNESS_ERROR.
 *    - REFUSAL / INCOMPLETE → the wire's terminal signal when the
 *      wire carries one (`refusal` field / `stop_reason: refusal` /
 *      `finish_reason: length` / `stop_reason: max_tokens`); when the
 *      wire carries no terminal signal AND is a clean success envelope
 *      (2xx, recognised OpenAI/Anthropic shape, with text or tool-call
 *      content), the adapter error contradicts the wire and the
 *      observation is HARNESS_ERROR (inconclusive) — the adapter's
 *      claim is never trusted over a clean success wire (T013/F-02,
 *      ADR-018). Only when the wire is NOT a clean success envelope
 *      (no body content to judge from) does the adapter's category
 *      stand, flagged in `detail.warnings`. A wire/adapter
 *      disagreement is recorded in `detail.warnings`, never silently
 *      resolved to success.
 *    - ADAPTER_PARSE_ERROR → ADAPTER_PARSE_ERROR even when the wire
 *      text happens to JSON-parse: the SDK threw, so the response did
 *      not parse into the requested shape.
 *    - PROVIDER_ERROR / EXPLICIT_UNSUPPORTED → re-derived from the
 *      wire error envelope via `error-taxonomy.ts` when the body is a
 *      known envelope, else the adapter's category.
 *    - Any other category string → HARNESS_ERROR (unrecognised
 *      category, fail closed).
 * 2. HTTP status >= 400, or an error envelope at any status →
 *    `classifyHttpError` (400 + unsupported signal →
 *    EXPLICIT_UNSUPPORTED; 429 rate limit, 500, other errors →
 *    PROVIDER_ERROR; unrecognised envelope → HARNESS_ERROR).
 * 3. Success envelope (status 2xx, no error envelope), in order:
 *    refusal signal → REFUSAL; incomplete signal → INCOMPLETE;
 *    tool call(s) → TOOL_ARGUMENTS (arguments must JSON-parse, else
 *    ADAPTER_PARSE_ERROR); text content → STRUCTURED_TEXT or
 *    JSON_OBJECT_TEXT by mode (content must JSON-parse, else
 *    ADAPTER_PARSE_ERROR; text on a `json_tool` run with no tool call
 *    → ADAPTER_PARSE_ERROR, the call the mode requires never came).
 * 4. Anything else (unknown envelope shape, empty success content
 *    with no tool call / refusal / incomplete signal) →
 *    HARNESS_ERROR, inconclusive. Unknown is never success.
 *
 * STRUCTURED_TEXT vs JSON_OBJECT_TEXT: the wire text is identical in
 * both cases (JSON text `{"answer":"yes"}`); only the requested mode
 * distinguishes them (book §3.3: `json_object` is JSON syntax only,
 * `json_schema` is schema-constrained text). The mode comes from the
 * caller's `mode` option, else is inferred from the captured
 * `requestBody` (`response_format.type`, or Anthropic
 * `output_config.format.type` / the `tools`-without-`output_config`
 * jsonTool shape), else defaults to STRUCTURED_TEXT with
 * `detail.modeSource: "default"` recorded. T008 passes the fixture
 * mode explicitly.
 *
 * No retries, no network, no model. All inputs are synthetic.
 */

import {
  classifyHttpError,
  isKnownErrorEnvelope,
} from "./error-taxonomy.js";
import type { OutputMode, ResponseClass, WireObservation } from "./types.js";

/** How the mode used for the STRUCTURED_TEXT / JSON_OBJECT_TEXT split was found. */
export type ModeSource = "explicit" | "inferred" | "default";

/** Which provider envelope shape the wire response body has. */
export type WireEnvelope = "openai" | "anthropic" | "error" | "unknown";

/** Detail carried with every normalized response (evidence-friendly). */
export interface NormalizationDetail {
  adapterId: string;
  fixtureId: string;
  httpStatus: number;
  envelope: WireEnvelope;
  /** Mode used for the text split (explicit > inferred > default). */
  modeUsed: OutputMode | "unknown";
  modeSource: ModeSource;
  /** OpenAI/litellm `finish_reason`, when the envelope carries one. */
  finishReason?: string;
  /** Anthropic `stop_reason`, when the envelope carries one. */
  stopReason?: string;
  /** Provider / SDK error code, when one was classified. */
  errorCode?: string;
  /** SDK exception name from `normalizedError.messageClass`, when present. */
  messageClass?: string;
  /** True for a 429 rate-limit envelope (mapping only, never retried). */
  rateLimited?: boolean;
  /** Non-fatal notes: unknown reason values, wire/adapter disagreements. */
  warnings: string[];
}

/** One normalized response: the category, the parsed payload, and why. */
export interface NormalizedResponse {
  category: ResponseClass;
  /**
   * Parsed payload for success categories (parsed JSON for text,
   * `{ id, name, arguments }[]` for tool calls, refusal text for
   * REFUSAL, partial text for INCOMPLETE, `{ status, code, type,
   * message }` for provider errors); null for ADAPTER_PARSE_ERROR /
   * HARNESS_ERROR.
   */
  payload: unknown;
  detail: NormalizationDetail;
  /**
   * True when the observation could not be judged (unknown envelope,
   * missing body, empty success). INCONCLUSIVE in report terms: the
   * oracle must not pass the fixture on an inconclusive result.
   */
  inconclusive: boolean;
  /** Stable one-line reason for evidence logs. */
  reason: string;
}

/** Options for `normalizeResponse`. */
export interface NormalizeOptions {
  /** Requested structured-output mode (from the fixture). Overrides inference. */
  mode?: OutputMode;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

/** Detect the provider envelope shape of a wire response body. */
export function detectEnvelope(body: unknown): WireEnvelope {
  if (!isRecord(body)) return "unknown";
  if (isKnownErrorEnvelope(body)) return "error";
  if (Array.isArray(body["choices"])) return "openai";
  if (Array.isArray(body["content"])) return "anthropic";
  return "unknown";
}

/**
 * Infer the requested mode from the captured request body, or null
 * when the body carries no mode signal. OpenAI/litellm:
 * `response_format.type`; Anthropic native: `output_config.format`
 * (always `json_schema` on that path); Anthropic jsonTool: `tools`
 * present with no `output_config`.
 */
export function inferModeFromRequest(requestBody: unknown): OutputMode | null {
  if (!isRecord(requestBody)) return null;
  const responseFormat = requestBody["response_format"];
  if (isRecord(responseFormat)) {
    const type = responseFormat["type"];
    if (type === "json_schema" || type === "json_object") return type;
  }
  if (isRecord(requestBody["output_config"])) return "json_schema";
  if (Array.isArray(requestBody["tools"])) return "json_tool";
  return null;
}

/** The SDK-parsed result shapes the three adapters record (T004–T006). */
interface ParsedResultShape {
  content?: unknown;
  text?: unknown;
  output?: unknown;
  refusal?: unknown;
  finishReason?: unknown;
  toolCalls?: unknown;
}

function readParsedResult(observation: WireObservation): ParsedResultShape {
  if (!isRecord(observation.normalizedResult)) return {};
  return observation.normalizedResult as ParsedResultShape;
}

/** First OpenAI choice message, or null. */
function openAIChoiceMessage(
  body: unknown,
): Record<string, unknown> | null {
  if (!isRecord(body)) return null;
  const choices = body["choices"];
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const choice = choices[0];
  if (!isRecord(choice)) return null;
  const message = choice["message"];
  return isRecord(message) ? message : null;
}

/** Anthropic content blocks, or []. */
function anthropicContentBlocks(body: unknown): Record<string, unknown>[] {
  if (!isRecord(body)) return [];
  const content = body["content"];
  if (!Array.isArray(content)) return [];
  return content.filter((block): block is Record<string, unknown> =>
    isRecord(block),
  );
}

function anthropicStopReason(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  return asNonEmptyString(body["stop_reason"]);
}

function openAIFinishReason(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  const choices = body["choices"];
  if (!Array.isArray(choices) || choices.length === 0) return undefined;
  const choice = choices[0];
  if (!isRecord(choice)) return undefined;
  return asNonEmptyString(choice["finish_reason"]);
}

/** Text content of the wire response, from either envelope shape. */
function wireTextContent(body: unknown): string | null {
  const message = openAIChoiceMessage(body);
  if (message !== null) {
    const content = asNonEmptyString(message["content"]);
    if (content !== undefined) return content;
    return null;
  }
  const texts = anthropicContentBlocks(body)
    .filter((block) => block["type"] === "text")
    .map((block) => asNonEmptyString(block["text"]))
    .filter((text): text is string => text !== undefined);
  return texts.length > 0 ? texts.join("") : null;
}

/** Tool calls from the wire response, in normalized `{ id, name, arguments }` form. */
function wireToolCalls(
  body: unknown,
): Array<{ id: string; name: string; arguments: string }> {
  const message = openAIChoiceMessage(body);
  if (message !== null) {
    const calls = message["tool_calls"];
    if (!Array.isArray(calls)) return [];
    const out: Array<{ id: string; name: string; arguments: string }> = [];
    for (const call of calls) {
      if (!isRecord(call)) continue;
      const fn = isRecord(call["function"]) ? call["function"] : null;
      out.push({
        id: asNonEmptyString(call["id"]) ?? "",
        name: fn !== null ? (asNonEmptyString(fn["name"]) ?? "") : "",
        arguments:
          fn !== null ? (asNonEmptyString(fn["arguments"]) ?? "") : "",
      });
    }
    return out;
  }
  const out: Array<{ id: string; name: string; arguments: string }> = [];
  for (const block of anthropicContentBlocks(body)) {
    if (block["type"] !== "tool_use") continue;
    out.push({
      id: asNonEmptyString(block["id"]) ?? "",
      name: asNonEmptyString(block["name"]) ?? "",
      // Anthropic tool input arrives already parsed; re-serialise so
      // the payload shape matches the OpenAI/litellm string form.
      arguments: JSON.stringify(block["input"] ?? null),
    });
  }
  return out;
}

/** Tool calls from the SDK-parsed result (all three adapters use this shape). */
function resultToolCalls(
  result: ParsedResultShape,
): Array<{ id: string; name: string; arguments: string }> | null {
  if (!Array.isArray(result.toolCalls) || result.toolCalls.length === 0) {
    return null;
  }
  const out: Array<{ id: string; name: string; arguments: string }> = [];
  for (const call of result.toolCalls) {
    if (!isRecord(call)) continue;
    const args = call["arguments"];
    out.push({
      id: asNonEmptyString(call["id"]) ?? "",
      name: asNonEmptyString(call["name"]) ?? "",
      arguments:
        typeof args === "string"
          ? args
          : args === undefined
            ? ""
            : JSON.stringify(args),
    });
  }
  return out.length > 0 ? out : null;
}

/** Text content of the SDK-parsed result (openai/litellm `content`, vercel `text`/`output`). */
function resultTextContent(result: ParsedResultShape): string | null {
  const content = asNonEmptyString(result.content);
  if (content !== undefined) return content;
  const text = asNonEmptyString(result.text);
  if (text !== undefined) return text;
  if (result.output !== undefined && result.output !== null) {
    return JSON.stringify(result.output);
  }
  return null;
}

function resultFinishReason(result: ParsedResultShape): string | undefined {
  return asNonEmptyString(result.finishReason);
}

/**
 * The wire's terminal signal, if it carries one: REFUSAL for an
 * OpenAI/litellm `refusal` field or Anthropic `stop_reason: refusal`;
 * INCOMPLETE for `finish_reason: length` or `stop_reason: max_tokens`.
 */
function wireTerminalSignal(
  observation: WireObservation,
): "REFUSAL" | "INCOMPLETE" | null {
  const body = observation.responseBody;
  const result = readParsedResult(observation);
  if (asNonEmptyString(result.refusal) !== undefined) return "REFUSAL";
  const message = openAIChoiceMessage(body);
  if (
    message !== null &&
    asNonEmptyString(message["refusal"]) !== undefined
  ) {
    return "REFUSAL";
  }
  if (anthropicStopReason(body) === "refusal") return "REFUSAL";
  const finishReason =
    resultFinishReason(result) ?? openAIFinishReason(body);
  if (finishReason === "length") return "INCOMPLETE";
  if (anthropicStopReason(body) === "max_tokens") return "INCOMPLETE";
  return null;
}

/**
 * True when the wire response is a clean success envelope: a 2xx
 * status, a recognised OpenAI/Anthropic shape (not an error or
 * unknown envelope), and actual success content (text or tool calls).
 * An adapter REFUSAL/INCOMPLETE error against such a wire contradicts
 * the only evidence available, so the observation is inconclusive
 * (T013/F-02, ADR-018) rather than the adapter's category.
 */
function isCleanSuccessEnvelope(observation: WireObservation): boolean {
  const status =
    typeof observation.responseStatus === "number"
      ? observation.responseStatus
      : 0;
  if (status < 200 || status >= 300) return false;
  const envelope = detectEnvelope(observation.responseBody);
  if (envelope !== "openai" && envelope !== "anthropic") return false;
  if (wireTextContent(observation.responseBody) !== null) return true;
  return wireToolCalls(observation.responseBody).length > 0;
}

function baseDetail(
  observation: WireObservation,
  envelope: WireEnvelope,
  modeUsed: OutputMode | "unknown",
  modeSource: ModeSource,
): NormalizationDetail {
  const result = readParsedResult(observation);
  const detail: NormalizationDetail = {
    adapterId: observation.adapterId,
    fixtureId: observation.fixtureId,
    httpStatus:
      typeof observation.responseStatus === "number"
        ? observation.responseStatus
        : 0,
    envelope,
    modeUsed,
    modeSource,
    warnings: [],
  };
  const finishReason =
    resultFinishReason(result) ?? openAIFinishReason(observation.responseBody);
  if (finishReason !== undefined) detail.finishReason = finishReason;
  const stopReason = anthropicStopReason(observation.responseBody);
  if (stopReason !== undefined) detail.stopReason = stopReason;
  if (
    isRecord(observation.normalizedError) &&
    typeof observation.normalizedError.messageClass === "string"
  ) {
    detail.messageClass = observation.normalizedError.messageClass;
  }
  return detail;
}

function harnessError(
  observation: WireObservation,
  envelope: WireEnvelope,
  modeUsed: OutputMode | "unknown",
  modeSource: ModeSource,
  reason: string,
): NormalizedResponse {
  return {
    category: "HARNESS_ERROR",
    payload: null,
    detail: baseDetail(observation, envelope, modeUsed, modeSource),
    inconclusive: true,
    reason,
  };
}

/**
 * Normalize one wire observation onto the frozen §6.5 categories.
 * Deterministic and total: every observation yields exactly one
 * category, and unknown / unjudgeable observations yield
 * HARNESS_ERROR (inconclusive), never a success category.
 */
export function normalizeResponse(
  observation: WireObservation,
  options: NormalizeOptions = {},
): NormalizedResponse {
  const envelope = detectEnvelope(observation.responseBody);
  const modeUsed: OutputMode | "unknown" =
    options.mode ?? inferModeFromRequest(observation.requestBody) ?? "unknown";
  const modeSource: ModeSource =
    options.mode !== undefined
      ? "explicit"
      : inferModeFromRequest(observation.requestBody) !== null
        ? "inferred"
        : "default";
  const effectiveMode: OutputMode =
    modeUsed === "unknown" ? "json_schema" : modeUsed;

  // Step 0 — malformed observation: no status, or no response body and
  // no SDK-parsed result/error to judge. Fail closed.
  const hasBody =
    observation.responseBody !== undefined &&
    observation.responseBody !== null;
  const hasSdkOutcome =
    observation.normalizedResult !== undefined ||
    observation.normalizedError !== undefined;
  if (typeof observation.responseStatus !== "number") {
    return harnessError(
      observation,
      envelope,
      modeUsed,
      modeSource,
      "observation is malformed (missing HTTP status); cannot be judged",
    );
  }
  if (!hasBody && !hasSdkOutcome) {
    return harnessError(
      observation,
      envelope,
      modeUsed,
      modeSource,
      "observation carries no response body and no SDK result/error; cannot be judged",
    );
  }
  if (!hasBody) {
    // No body, but the SDK reported an error: fall through to step 1,
    // where the SDK error is the judgement. With no error either, the
    // check above already returned HARNESS_ERROR.
  }

  const error = isRecord(observation.normalizedError)
    ? observation.normalizedError
    : null;

  // Step 1 — the SDK threw / the runner reported an error. Never success.
  if (error !== null) {
    const adapterCategory =
      typeof error.category === "string" ? error.category : "";
    const code =
      typeof error.code === "string" ? error.code : undefined;
    const detail = baseDetail(observation, envelope, modeUsed, modeSource);
    if (code !== undefined) detail.errorCode = code;

    if (adapterCategory === "HARNESS_ERROR") {
      return {
        category: "HARNESS_ERROR",
        payload: null,
        detail,
        inconclusive: true,
        reason: `SDK/harness error (${detail.messageClass ?? "unknown error"}); harness failure, not a provider outcome`,
      };
    }
    if (adapterCategory === "REFUSAL" || adapterCategory === "INCOMPLETE") {
      const wireSignal = wireTerminalSignal(observation);
      if (wireSignal === null && isCleanSuccessEnvelope(observation)) {
        // T013/F-02 (ADR-018): the adapter claims a terminal outcome
        // the wire does not carry, and the wire is a clean success
        // envelope — the adapter error contradicts the only evidence
        // available. Trusting it would let the normalizer return the
        // adapter's own category, which `checkAdapterClaim` then
        // compares against itself and passes (the T012 Probe-A
        // false-pass). Inconclusive, never a pass, never the
        // adapter's category.
        detail.warnings.push(
          `adapter classified ${adapterCategory} but the wire is a clean success envelope with no terminal signal; adapter error not trusted`,
        );
        return {
          category: "HARNESS_ERROR",
          payload: null,
          detail,
          inconclusive: true,
          reason: `adapter reported ${adapterCategory} but the wire carries a clean success envelope with no refusal/incomplete signal; contradiction is inconclusive`,
        };
      }
      if (wireSignal !== null && wireSignal !== adapterCategory) {
        detail.warnings.push(
          `adapter classified ${adapterCategory} but the wire terminal signal is ${wireSignal}; wire signal wins`,
        );
      }
      const category: ResponseClass = wireSignal ?? adapterCategory;
      const result = readParsedResult(observation);
      const refusalText =
        asNonEmptyString(result.refusal) ??
        asNonEmptyString(openAIChoiceMessage(observation.responseBody)?.["refusal"]) ??
        wireTextContent(observation.responseBody);
      return {
        category,
        payload:
          category === "REFUSAL"
            ? (refusalText ?? null)
            : (wireTextContent(observation.responseBody) ??
              resultTextContent(result) ??
              null),
        detail,
        inconclusive: false,
        reason:
          category === "REFUSAL"
            ? "refusal signal (refusal field / stop_reason refusal)"
            : "incomplete signal (finish_reason length / stop_reason max_tokens)",
      };
    }
    if (adapterCategory === "ADAPTER_PARSE_ERROR") {
      return {
        category: "ADAPTER_PARSE_ERROR",
        payload: null,
        detail,
        inconclusive: false,
        reason: `SDK failed to parse the response into the requested shape (${detail.messageClass ?? "unknown error"}); wire text is not trusted over the SDK failure`,
      };
    }
    if (
      adapterCategory === "PROVIDER_ERROR" ||
      adapterCategory === "EXPLICIT_UNSUPPORTED"
    ) {
      const status =
        typeof observation.responseStatus === "number"
          ? observation.responseStatus
          : 0;
      if (status >= 400 && isKnownErrorEnvelope(observation.responseBody)) {
        const classified = classifyHttpError(
          status,
          observation.responseBody,
          {
            code,
            messageClass: detail.messageClass,
          },
        );
        if (classified.category === "HARNESS_ERROR") {
          return {
            category: "HARNESS_ERROR",
            payload: null,
            detail,
            inconclusive: true,
            reason: classified.reason,
          };
        }
        if (classified.category !== adapterCategory) {
          detail.warnings.push(
            `adapter classified ${adapterCategory} but the wire error envelope classifies as ${classified.category}; wire envelope wins`,
          );
        }
        detail.errorCode = classified.code ?? code;
        detail.rateLimited = classified.rateLimited;
        return {
          category: classified.category,
          payload: {
            status,
            code: classified.code ?? null,
            type: classified.errorType ?? null,
            message: classified.message ?? null,
          },
          detail,
          inconclusive: false,
          reason: classified.reason,
        };
      }
      // No classifiable wire envelope, but the SDK raised a provider
      // error: keep the adapter's category (the SDK saw the failure),
      // flagged, never upgraded to success.
      detail.warnings.push(
        "adapter reported a provider error with no classifiable wire error envelope; adapter category kept",
      );
      return {
        category: adapterCategory,
        payload: {
          status,
          code: code ?? null,
          type: null,
          message: null,
        },
        detail,
        inconclusive: false,
        reason: `adapter-reported ${adapterCategory} with no classifiable wire envelope`,
      };
    }
    // Unrecognised adapter category string: fail closed.
    return {
      category: "HARNESS_ERROR",
      payload: null,
      detail,
      inconclusive: true,
      reason: `adapter reported unrecognised error category "${adapterCategory}"; cannot be trusted as a provider outcome`,
    };
  }

  // Step 2 — HTTP error status, or an error envelope at any status.
  const status =
    typeof observation.responseStatus === "number"
      ? observation.responseStatus
      : 0;
  if (status >= 400 || envelope === "error") {
    const classified = classifyHttpError(
      status,
      observation.responseBody,
      {},
    );
    const detail = baseDetail(observation, envelope, modeUsed, modeSource);
    detail.rateLimited = classified.rateLimited;
    if (classified.code !== undefined) detail.errorCode = classified.code;
    if (classified.category === "HARNESS_ERROR") {
      return {
        category: "HARNESS_ERROR",
        payload: null,
        detail,
        inconclusive: true,
        reason: classified.reason,
      };
    }
    return {
      category: classified.category,
      payload: {
        status,
        code: classified.code ?? null,
        type: classified.errorType ?? null,
        message: classified.message ?? null,
      },
      detail,
      inconclusive: false,
      reason: classified.reason,
    };
  }

  // Step 3 — success envelope (2xx, no error envelope), in order.
  const detail = baseDetail(observation, envelope, modeUsed, modeSource);
  const finishReason = detail.finishReason;
  const stopReason = detail.stopReason;
  if (finishReason !== undefined && finishReason !== "stop" && finishReason !== "tool_calls") {
    detail.warnings.push(`unrecognised finish_reason "${finishReason}"`);
  }
  if (
    stopReason !== undefined &&
    !["end_turn", "tool_use", "refusal", "max_tokens"].includes(stopReason)
  ) {
    detail.warnings.push(`unrecognised stop_reason "${stopReason}"`);
  }

  // 3a. Refusal.
  const terminal = wireTerminalSignal(observation);
  if (terminal === "REFUSAL") {
    const result = readParsedResult(observation);
    const refusalText =
      asNonEmptyString(result.refusal) ??
      asNonEmptyString(openAIChoiceMessage(observation.responseBody)?.["refusal"]) ??
      wireTextContent(observation.responseBody);
    return {
      category: "REFUSAL",
      payload: refusalText ?? null,
      detail,
      inconclusive: false,
      reason: "refusal signal (refusal field / stop_reason refusal)",
    };
  }
  // 3b. Incomplete / truncated.
  if (terminal === "INCOMPLETE") {
    const result = readParsedResult(observation);
    return {
      category: "INCOMPLETE",
      payload:
        wireTextContent(observation.responseBody) ??
        resultTextContent(result) ??
        null,
      detail,
      inconclusive: false,
      reason: "incomplete signal (finish_reason length / stop_reason max_tokens)",
    };
  }

  // 3c. Tool calls.
  const calls =
    wireToolCalls(observation.responseBody).length > 0
      ? wireToolCalls(observation.responseBody)
      : (resultToolCalls(readParsedResult(observation)) ?? []);
  if (calls.length > 0) {
    const parsed: Array<{ id: string; name: string; arguments: unknown }> = [];
    for (const call of calls) {
      const args = parseJson(call.arguments);
      if (!args.ok) {
        return {
          category: "ADAPTER_PARSE_ERROR",
          payload: null,
          detail,
          inconclusive: false,
          reason: `tool call "${call.name}" arguments are not valid JSON; the call cannot be parsed into the requested shape`,
        };
      }
      parsed.push({ id: call.id, name: call.name, arguments: args.value });
    }
    return {
      category: "TOOL_ARGUMENTS",
      payload: parsed,
      detail,
      inconclusive: false,
      reason: `tool call(s) received (${parsed.map((c) => c.name).join(", ")}) with JSON-parsable arguments`,
    };
  }

  // 3d. Text content.
  if (envelope === "unknown") {
    return harnessError(
      observation,
      envelope,
      modeUsed,
      modeSource,
      "success status with an unrecognised response envelope (neither OpenAI choices nor Anthropic content); cannot be judged",
    );
  }
  const result = readParsedResult(observation);
  const text =
    wireTextContent(observation.responseBody) ?? resultTextContent(result);
  if (text === null) {
    return harnessError(
      observation,
      envelope,
      modeUsed,
      modeSource,
      "success status with no text content, no tool call, no refusal and no incomplete signal; empty response cannot be judged",
    );
  }
  if (effectiveMode === "json_tool") {
    return {
      category: "ADAPTER_PARSE_ERROR",
      payload: null,
      detail,
      inconclusive: false,
      reason:
        "json_tool run returned text instead of the forced tool call; the required call never arrived",
    };
  }
  const parsedText = parseJson(text);
  if (!parsedText.ok) {
    return {
      category: "ADAPTER_PARSE_ERROR",
      payload: null,
      detail,
      inconclusive: false,
      reason: "text content is not valid JSON; cannot be parsed into the requested structured shape",
    };
  }
  const category: ResponseClass =
    effectiveMode === "json_object" ? "JSON_OBJECT_TEXT" : "STRUCTURED_TEXT";
  return {
    category,
    payload: parsedText.value,
    detail,
    inconclusive: false,
    reason:
      category === "JSON_OBJECT_TEXT"
        ? "JSON-parsable text under json_object mode (JSON syntax only, no schema adherence claimed)"
        : "JSON-parsable text under json_schema mode",
  };
}
