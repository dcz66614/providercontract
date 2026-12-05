/**
 * P040 ProviderContract — OpenAI JavaScript adapter (T004).
 *
 * Drives the OFFICIAL `openai` JS SDK (pinned 7.69.0) through its PUBLIC
 * call path only: `client.chat.completions.create()` with a public
 * `baseURL` and a public injected `fetch`. Every request the adapter
 * produces comes from a real SDK call — the adapter never hand-builds
 * request JSON and never touches SDK internals.
 *
 * Transport (T002 loopback contract): `baseURL` points at the local Mock
 * Provider on 127.0.0.1 and the injected `fetch` delegates to the real
 * global `fetch`, recording the wire request/response as it passes
 * through. No real model, no real API key (fixed fake value), no egress.
 *
 * Mapping (intent -> SDK call, PROJECT_BOOK.md §6.1):
 * - `json_schema` -> `response_format: { type: "json_schema",
 *   json_schema: { name, strict, schema } }` with `name` taken verbatim
 *   from `intent.schemaName`.
 * - `json_object` -> `response_format: { type: "json_object" }` (no
 *   schema is ever sent on this path).
 * - `json_tool` -> one function tool named after `intent.schemaName`
 *   with `parameters` = the intent schema, forced via `tool_choice`
 *   `{ type: "function", function: { name } }`. No `response_format`
 *   is sent on this path. The frozen fixture intent carries no
 *   `description` field, so the tool description is the fixed
 *   synthetic string "Return the answer as JSON." (the golden contract
 *   predicts exactly this string; see DECISIONS.md D6 / D9).
 *
 * Retries are disabled (`maxRetries: 0`, a public client option) so one
 * fixture run produces exactly one wire request: the golden contract
 * models one request per fixture, and a retried Provider Error would
 * otherwise triple the capture. This is client configuration, not a
 * monkeypatch.
 *
 * Response handling: on success the SDK-parsed completion is recorded
 * as `normalizedResult` (content / refusal / finish reason / tool
 * calls). On an `APIError` (e.g. the synthetic HTTP 500) the
 * observation carries `normalizedError` with category `PROVIDER_ERROR`
 * and the SDK's own `code` / `type`; the error is NOT thrown, because
 * a Provider Error is a legitimate fixture outcome, not a harness
 * failure. If the SDK throws before any request reaches the wire
 * (client-side validation), there is no observation to return and the
 * original error propagates so the caller can record it as an explicit
 * SDK refusal (EXPECTED_UNSUPPORTED), never as a silent pass.
 *
 * Header policy (PROJECT_BOOK.md §6.2, §7.4): only allowlisted,
 * non-sensitive headers are persisted in the observation
 * (`content-type`, `accept`). `authorization` and every other
 * credential-bearing header are never stored — only their names would
 * appear in the mock's own capture, with no values.
 */

import { readFileSync } from "node:fs";
import OpenAI from "openai";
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
 * plan's shape. T008/T009 may lift it into core via ADR if they need
 * one shared definition.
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

export const ADAPTER_ID = "openai-node" as const;
export const SDK_NAME = "openai" as const;

/**
 * Fixed fake key for every adapter call. Never a real key (none exists
 * here). Same value as the S0 smoke call, so the credential story is
 * identical across T002/T004.
 */
export const FAKE_API_KEY = "sk-fake-s0-providercontract";

/**
 * Fixed synthetic tool description. The frozen fixture intent carries
 * no `description` field, so every `json_tool` call uses this string —
 * exactly the value the frozen golden contract predicts (D6 / D9).
 */
export const DEFAULT_TOOL_DESCRIPTION = "Return the answer as JSON.";

/** Read the installed `openai` SDK version from its own package.json. */
export function readOpenAISdkVersion(): string {
  const url = new URL(
    "../../../node_modules/openai/package.json",
    import.meta.url,
  );
  const pkg = JSON.parse(readFileSync(url, "utf8")) as { version: string };
  return pkg.version;
}

/** One request/response pair as seen by the injected `fetch`. */
export interface CapturedWireCall {
  method: string;
  /** Path only (`/v1/chat/completions`); host is always loopback. */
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
 * adapter run, since retries are disabled).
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
 * Run one fixture through the real OpenAI SDK against the loopback
 * endpoint and return the wire observation (plan §4.1 `AdapterRunner`).
 *
 * @param fixture - frozen `ContractFixture` (adapter `openai-node`).
 * @param localEndpoint - loopback base URL of the Mock Provider,
 *   e.g. `http://127.0.0.1:PORT` (the SDK appends `/v1/...` via
 *   `baseURL`).
 */
export async function runOpenAIAdapter(
  fixture: ContractFixture,
  localEndpoint: string,
): Promise<WireObservation> {
  const slot: { call: CapturedWireCall | null } = { call: null };
  const client = new OpenAI({
    apiKey: FAKE_API_KEY,
    baseURL: `${localEndpoint}/v1`,
    fetch: makeCapturingFetch(slot),
    // One fixture run = one wire request (see module docstring).
    maxRetries: 0,
  });

  const messages = [{ role: "user" as const, content: SYNTHETIC_USER_PROMPT }];
  const model = fixture.model_profile;
  const schemaName = fixture.intent.schemaName ?? "answer";
  const strict = fixture.intent.strict;

  try {
    let completion: OpenAI.Chat.Completions.ChatCompletion;
    if (fixture.mode === "json_schema") {
      completion = await client.chat.completions.create({
        model,
        messages,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: schemaName,
            strict,
            schema: fixture.intent.schema,
          },
        },
      });
    } else if (fixture.mode === "json_object") {
      completion = await client.chat.completions.create({
        model,
        messages,
        response_format: { type: "json_object" },
      });
    } else {
      // json_tool: forced function call carrying the intent schema.
      completion = await client.chat.completions.create({
        model,
        messages,
        tools: [
          {
            type: "function",
            function: {
              name: schemaName,
              description: DEFAULT_TOOL_DESCRIPTION,
              parameters: fixture.intent.schema,
              strict,
            },
          },
        ],
        tool_choice: {
          type: "function",
          function: { name: schemaName },
        },
      });
    }

    if (slot.call === null) {
      // The SDK returned without touching the wire: no observation exists.
      throw new Error(
        "openai SDK returned a completion without issuing an HTTP request",
      );
    }
    const choice = completion.choices[0];
    // SDK 7.69 types tool_calls as a union (function | custom); only
    // function calls carry `.function`. The frozen fixtures only ever
    // produce function calls.
    const toolCalls: NormalizedToolCall[] = [];
    for (const call of choice?.message.tool_calls ?? []) {
      if (call.type === "function") {
        toolCalls.push({
          id: call.id,
          name: call.function.name,
          arguments: call.function.arguments,
        });
      }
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
      normalizedResult: {
        content: choice?.message.content ?? null,
        refusal: choice?.message.refusal ?? null,
        finishReason: choice?.finish_reason ?? null,
        toolCalls: toolCalls.length > 0 ? toolCalls : null,
      },
    };
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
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
          code: error.code ?? undefined,
          messageClass: error.type ?? error.name,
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

/** `AdapterRunner` (plan §4.1) for `openai-node`. */
export function createOpenAIAdapterRunner(): AdapterRunner {
  return {
    adapterId: ADAPTER_ID,
    sdkName: SDK_NAME,
    sdkVersion: readOpenAISdkVersion(),
    run: (fixture: ContractFixture, localEndpoint: string) =>
      runOpenAIAdapter(fixture, localEndpoint),
  };
}

/** Frozen model profile for this adapter (PROJECT_BOOK.md §3.2). */
export const OPENAI_MODEL_PROFILE = MODEL_PROFILES["openai-node"];
