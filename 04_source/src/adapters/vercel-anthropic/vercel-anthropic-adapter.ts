/**
 * P040 ProviderContract — Vercel AI Anthropic adapter (T005).
 *
 * Drives the OFFICIAL `ai` SDK (pinned 7.1.0) + `@ai-sdk/anthropic`
 * (pinned 4.0.114) through their PUBLIC call paths only:
 * `generateText` + `Output.object` against a provider built with
 * `createAnthropic` and a public `baseURL` / injected `fetch` pointing
 * at the loopback Mock Provider. Every request the adapter produces
 * comes from a real SDK call — the adapter never hand-builds request
 * JSON and never touches SDK internals. (`generateObject` is
 * deprecated in `ai` 7.1.0; `generateText` + `Output.object` is the
 * path S0 already proved.)
 *
 * Transport (T002 loopback contract): `baseURL` points at the local
 * Mock Provider on 127.0.0.1 and the injected `fetch` delegates to the
 * real global `fetch`, recording the wire request/response as it passes
 * through. No real model, no real API key (fixed fake value), no
 * egress. Retries are disabled (`maxRetries: 0`, a public
 * `generateText` option, default 2) so one fixture run produces
 * exactly one wire request: the golden contract models one request per
 * fixture, and a retried Provider Error (HTTP 429) would otherwise
 * triple the capture. This is call configuration, not a monkeypatch.
 *
 * Mapping (intent -> SDK call, PROJECT_BOOK.md §6.1):
 * - `json_schema` -> `Output.object({ schema: jsonSchema(intent.schema) })`
 *   with the provider's default mode (`outputFormat`): the provider
 *   sends native `output_config.format = { type: "json_schema",
 *   schema }`. The provider sanitizes the schema first
 *   (`sanitizeJsonSchema`): constraint keywords (`minimum` /
 *   `maximum` / `minLength` / `maxLength` / `minItems` / `maxItems`)
 *   are dropped from the wire schema and folded into synthetic
 *   `description` strings — see ADR-006. The basic-schema fixtures
 *   carry no constraint keywords and go over verbatim.
 * - `json_tool` -> the same `Output.object` call plus the public
 *   provider option `structuredOutputMode: "jsonTool"`. The provider
 *   then builds its own fixed JSON response tool internally (tool
 *   named `"json"`, description `"Respond with a JSON object."`,
 *   `input_schema` = the intent schema verbatim) and forces it via
 *   `tool_choice: { type: "any", disable_parallel_tool_use: true }`.
 *   There is no public entry point to rename that tool — see ADR-005.
 *   No `output_config` is sent on this path.
 * - `json_object` -> NOT_APPLICABLE: the pinned SDK exposes no
 *   `json_object`-only output mode for Anthropic (D4). `run()` throws
 *   an explicit error for it instead of silently running the wrong
 *   mode; the test records those fixtures as NOT_APPLICABLE without
 *   ever calling the SDK.
 *
 * `strict` (D5 / ADR-007): the frozen intent carries `strict:true`,
 * but neither the public `Output.object` API nor the provider exposes
 * any strict input for the native path, and Anthropic's
 * `output_config.format` has no strict wire field. `strict` is
 * therefore silently dropped — the adapter cannot forward it through
 * any public entry. The golden asserts no strict wire field, which
 * matches the wire; the intent's strictness is recorded as dropped,
 * not satisfied. The adapter never claims otherwise.
 *
 * Beta Header rule (ADR-002 / ADR-007, the core of this task): the
 * pinned SDK sends NO `anthropic-beta` header on either P040 path.
 * The `structured-outputs-2025-11-13` beta exists in the SDK but is
 * added only when user-defined function tools are sent with a model
 * that supports structured output + strict tools; the native path
 * sends no tools, and the jsonTool path calls the tool preparer with
 * structured output disabled for the internal `json` tool. Both paths
 * send `anthropic-version: 2023-06-01`. The test asserts header
 * absence on both paths (golden `absentHeaders` + an explicit
 * header-policy test).
 *
 * Response handling: on success the SDK-parsed result is recorded as
 * `normalizedResult` (`output` / `text` / `finishReason` /
 * `toolCalls`). On the jsonTool path the SDK consumes the `json` tool
 * call into `output` and surfaces no tool call in the result, so the
 * normalized `toolCalls` are read back from the captured wire
 * response body — the same envelope the SDK just parsed — and the
 * provenance is stated here, not hidden. On an `APICallError` (e.g.
 * the synthetic HTTP 429) the observation carries `normalizedError`
 * with category `PROVIDER_ERROR` and the SDK's own status code; the
 * error is NOT thrown, because a Provider Error is a legitimate
 * fixture outcome, not a harness failure. On a
 * `NoObjectGeneratedError` (refusal text / truncated JSON under
 * `Output.object` — the SDK throws instead of returning a partial
 * object) the observation carries `normalizedError` whose category
 * comes from the wire response's `stop_reason` (`refusal` ->
 * `REFUSAL`, `max_tokens` -> `INCOMPLETE`, anything else ->
 * `ADAPTER_PARSE_ERROR`) and whose `messageClass` is the SDK error
 * name; the SDK error is the classification, the wire envelope is the
 * discriminator — T007's normalizer unifies this later. If the SDK
 * throws before any request reaches the wire (client-side validation),
 * there is no observation to return and the original error propagates
 * so the caller can record it as an explicit SDK refusal
 * (EXPECTED_UNSUPPORTED), never as a silent pass.
 *
 * Header policy (PROJECT_BOOK.md §6.2, §7.4): only allowlisted,
 * non-sensitive headers are persisted in the observation
 * (`content-type`, `accept`, `anthropic-version`, `anthropic-beta`).
 * `authorization` / `x-api-key` and every other credential-bearing
 * header are never stored — only their names would appear in the
 * mock's own capture, with no values.
 */

import { readFileSync } from "node:fs";
import { createAnthropic } from "@ai-sdk/anthropic";
import {
  APICallError,
  generateText,
  jsonSchema,
  NoObjectGeneratedError,
  Output,
} from "ai";
import type { JSONSchema7 } from "ai";
import {
  ALLOWLISTED_HEADERS,
} from "../../mock-provider/mock-provider.js";
import {
  MODEL_PROFILES,
  SYNTHETIC_USER_PROMPT,
} from "../../core/types.js";
import type { ContractFixture } from "../../core/fixture-schema.js";
import type { WireObservation } from "../../core/types.js";

/**
 * `AdapterRunner` (IMPLEMENTATION_PLAN.md §4.1). The frozen
 * `src/core/types.ts` (T003) does not declare this interface, so it
 * lives here, next to the runner that implements it, with exactly the
 * plan's shape — same as the OpenAI adapter (T004). T008/T009 may lift
 * it into core via ADR if they need one shared definition.
 */
export interface AdapterRunner {
  readonly adapterId: string;
  readonly sdkName: string;
  readonly sdkVersion: string;
  run(
    fixture: ContractFixture,
    localEndpoint: string,
  ): Promise<WireObservation>;
}

export const ADAPTER_ID = "vercel-ai-anthropic" as const;
export const SDK_NAME = "@ai-sdk/anthropic" as const;

/**
 * Fixed fake key for every adapter call. Never a real key (none exists
 * here). Same value as the S0 smoke call, so the credential story is
 * identical across T002/T004/T005.
 */
export const FAKE_API_KEY = "sk-fake-s0-providercontract";

/** Read an installed SDK's version from its own package.json. */
export function readSdkVersion(packageName: string): string {
  const url = new URL(
    `../../../node_modules/${packageName}/package.json`,
    import.meta.url,
  );
  const pkg = JSON.parse(readFileSync(url, "utf8")) as { version: string };
  return pkg.version;
}

/** One request/response pair as seen by the injected `fetch`. */
export interface CapturedWireCall {
  method: string;
  /** Path only (`/v1/messages`); host is always loopback. */
  path: string;
  /** Allowlisted header values only (lower-cased names). */
  headers: Record<string, string>;
  /** Parsed JSON body, or `{ __raw: string }` when the body is not JSON. */
  requestBody: unknown;
  /** HTTP status, or 0 when no HTTP response was received. */
  responseStatus: number;
  /** Parsed JSON response body, or `{ __raw: string }` / null. */
  responseBody: unknown;
}

function parseJsonLoosely(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { __raw: text.slice(0, 1000) };
  }
}

function headerValue(
  headers: HeadersInit | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  return new Headers(headers).get(name) ?? undefined;
}

/**
 * Public `fetch` injection that records the single wire call the SDK
 * makes and delegates the actual transport to the real global `fetch`.
 * The recorded call is written into `slot` (at most one call per
 * adapter run, since retries are disabled). Same shape as the OpenAI
 * adapter's capturing fetch (T004).
 */
export function makeCapturingFetch(
  slot: { call: CapturedWireCall | null },
): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const method =
      init?.method ??
      (typeof input !== "string" && !(input instanceof URL)
        ? input.method
        : "GET");
    const headersInit =
      init?.headers ??
      (typeof input !== "string" && !(input instanceof URL)
        ? input.headers
        : undefined);
    const headers: Record<string, string> = {};
    for (const name of ALLOWLISTED_HEADERS) {
      const value = headerValue(headersInit, name);
      if (value !== undefined) headers[name] = value;
    }
    let rawBody = "";
    if (typeof init?.body === "string") {
      rawBody = init.body;
    } else if (init?.body !== undefined && init.body !== null) {
      rawBody = String(init.body);
    } else if (typeof input !== "string" && !(input instanceof URL)) {
      rawBody = await input.clone().text();
    }
    const response = await fetch(input, init);
    const responseText = await response.clone().text();
    slot.call = {
      method,
      path: new URL(url).pathname,
      headers,
      requestBody: parseJsonLoosely(rawBody),
      responseStatus: response.status,
      responseBody: parseJsonLoosely(responseText),
    };
    return response;
  }) as typeof fetch;
}

export interface NormalizedToolCall {
  id: string;
  name: string;
  arguments: string;
}

/**
 * Read `tool_use` blocks out of a captured Anthropic wire response
 * body. Used ONLY on the jsonTool path, where the SDK consumes the
 * `json` tool call into `output` and surfaces no tool call in the
 * `generateText` result — the wire response is the only record of the
 * call, and it is the same envelope the SDK just parsed.
 */
export function extractToolCallsFromResponse(
  responseBody: unknown,
): NormalizedToolCall[] {
  if (typeof responseBody !== "object" || responseBody === null) return [];
  const content = (responseBody as Record<string, unknown>).content;
  if (!Array.isArray(content)) return [];
  const calls: NormalizedToolCall[] = [];
  for (const block of content) {
    if (
      typeof block === "object" &&
      block !== null &&
      (block as Record<string, unknown>).type === "tool_use"
    ) {
      const b = block as Record<string, unknown>;
      calls.push({
        id: typeof b.id === "string" ? b.id : "",
        name: typeof b.name === "string" ? b.name : "",
        arguments: JSON.stringify(b.input ?? null),
      });
    }
  }
  return calls;
}

/** Recursively scan a JSON value for any key named `strict`. */
export function containsStrictKey(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  if (Array.isArray(value)) return value.some(containsStrictKey);
  return Object.entries(value as Record<string, unknown>).some(
    ([key, child]) => key === "strict" || containsStrictKey(child),
  );
}

/**
 * Run one fixture through the real Vercel AI SDK + Anthropic provider
 * against the loopback endpoint and return the wire observation
 * (plan §4.1 `AdapterRunner`).
 *
 * @param fixture - frozen `ContractFixture` (adapter
 *   `vercel-ai-anthropic`).
 * @param localEndpoint - loopback base URL of the Mock Provider,
 *   e.g. `http://127.0.0.1:PORT` (the provider appends `/v1/messages`
 *   via `baseURL: <endpoint>/v1`, reproducing the real Anthropic
 *   endpoint shape against the mock).
 */
export async function runVercelAnthropicAdapter(
  fixture: ContractFixture,
  localEndpoint: string,
): Promise<WireObservation> {
  if (fixture.mode === "json_object") {
    // D4: the pinned SDK exposes no json_object-only output mode for
    // Anthropic. Refuse explicitly — never silently run the wrong mode.
    throw new Error(
      `vercel-ai-anthropic: mode "json_object" is NOT_APPLICABLE — ` +
        `ai 7.1.0 + @ai-sdk/anthropic 4.0.114 expose no json_object-only ` +
        `output mode for Anthropic (generateText output is either a ` +
        `structured object via native outputFormat or jsonTool)`,
    );
  }
  if (fixture.intent.schema === undefined) {
    throw new Error(
      `vercel-ai-anthropic: fixture ${fixture.fixture_id} (${fixture.mode}) ` +
        `carries no intent schema; nothing to send as outputFormat/jsonTool`,
    );
  }

  const slot: { call: CapturedWireCall | null } = { call: null };
  const anthropic = createAnthropic({
    apiKey: FAKE_API_KEY,
    baseURL: `${localEndpoint}/v1`,
    fetch: makeCapturingFetch(slot),
  });

  const schema = jsonSchema(fixture.intent.schema as JSONSchema7);
  const output = Output.object({ schema });
  const isJsonTool = fixture.mode === "json_tool";

  try {
    const result = await generateText({
      model: anthropic(fixture.model_profile),
      prompt: SYNTHETIC_USER_PROMPT,
      output,
      // Public provider option: "jsonTool" selects the SDK's forced
      // JSON response tool fallback; anything else (incl. the default
      // "auto") takes the native outputFormat path for this model.
      ...(isJsonTool
        ? {
            providerOptions: {
              anthropic: { structuredOutputMode: "jsonTool" },
            },
          }
        : {}),
      // One fixture run = one wire request (see module docstring).
      maxRetries: 0,
    });

    if (slot.call === null) {
      // The SDK returned without touching the wire: no observation exists.
      throw new Error(
        "anthropic SDK returned a result without issuing an HTTP request",
      );
    }
    const toolCalls = isJsonTool
      ? extractToolCallsFromResponse(slot.call.responseBody)
      : null;
    return {
      adapterId: ADAPTER_ID,
      fixtureId: fixture.fixture_id,
      method: slot.call.method,
      path: slot.call.path,
      headers: slot.call.headers,
      requestBody: slot.call.requestBody,
      responseStatus: slot.call.responseStatus,
      responseBody: slot.call.responseBody,
      normalizedResult: {
        output: result.output ?? null,
        text: result.text ?? null,
        finishReason: result.finishReason ?? null,
        toolCalls: toolCalls !== null && toolCalls.length > 0 ? toolCalls : null,
      },
    };
  } catch (error) {
    if (error instanceof APICallError) {
      // A Provider Error is a fixture outcome, not a harness failure:
      // return the observation with the SDK's own error classification.
      if (slot.call === null) {
        // Error before any wire request (should not happen for the
        // frozen fixtures): nothing was captured, propagate it.
        throw error;
      }
      return {
        adapterId: ADAPTER_ID,
        fixtureId: fixture.fixture_id,
        method: slot.call.method,
        path: slot.call.path,
        headers: slot.call.headers,
        requestBody: slot.call.requestBody,
        responseStatus: slot.call.responseStatus,
        responseBody: slot.call.responseBody,
        normalizedError: {
          category: "PROVIDER_ERROR",
          code: String(error.statusCode),
          messageClass: error.name,
        },
      };
    }
    if (error instanceof NoObjectGeneratedError) {
      // Under Output.object the SDK throws instead of returning a
      // partial object for refusal / truncated JSON. The wire
      // response's stop_reason discriminates the two frozen cases;
      // the SDK error name is recorded as the message class.
      if (slot.call === null) {
        throw error;
      }
      const stopReason =
        typeof slot.call.responseBody === "object" &&
        slot.call.responseBody !== null
          ? (slot.call.responseBody as Record<string, unknown>).stop_reason
          : undefined;
      const category =
        stopReason === "refusal"
          ? "REFUSAL"
          : stopReason === "max_tokens"
            ? "INCOMPLETE"
            : "ADAPTER_PARSE_ERROR";
      return {
        adapterId: ADAPTER_ID,
        fixtureId: fixture.fixture_id,
        method: slot.call.method,
        path: slot.call.path,
        headers: slot.call.headers,
        requestBody: slot.call.requestBody,
        responseStatus: slot.call.responseStatus,
        responseBody: slot.call.responseBody,
        normalizedError: {
          category,
          messageClass: error.name,
        },
      };
    }
    if (slot.call !== null) {
      // Non-API error after a request was captured (e.g. transport
      // failure): record it as a harness-side error, do not fake success.
      return {
        adapterId: ADAPTER_ID,
        fixtureId: fixture.fixture_id,
        method: slot.call.method,
        path: slot.call.path,
        headers: slot.call.headers,
        requestBody: slot.call.requestBody,
        responseStatus: slot.call.responseStatus,
        responseBody: slot.call.responseBody,
        normalizedError: {
          category: "HARNESS_ERROR",
          messageClass:
            error instanceof Error ? error.name : "UnknownError",
        },
      };
    }
    // No request reached the wire: propagate the SDK's explicit error.
    throw error;
  }
}

/** `AdapterRunner` (plan §4.1) for `vercel-ai-anthropic`. */
export function createVercelAnthropicAdapterRunner(): AdapterRunner {
  return {
    adapterId: ADAPTER_ID,
    sdkName: SDK_NAME,
    sdkVersion: readSdkVersion("@ai-sdk/anthropic"),
    run: (fixture: ContractFixture, localEndpoint: string) =>
      runVercelAnthropicAdapter(fixture, localEndpoint),
  };
}

/** Frozen model profile for this adapter (PROJECT_BOOK.md §3.2). */
export const ANTHROPIC_MODEL_PROFILE =
  MODEL_PROFILES["vercel-ai-anthropic"];

/** Pinned `ai` SDK version, read from its own package.json. */
export function readAiSdkVersion(): string {
  return readSdkVersion("ai");
}
