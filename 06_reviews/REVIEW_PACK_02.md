# P040 REVIEW_PACK_02 — adapters, Python runner, Mock Provider, CLI, UI, tests, dependencies + licenses

Indexed commit: `fae1070` (P040 source freeze; the final freeze differs only in the three generated review artifacts).
All file contents below are byte-exact copies from that commit
(`git show <commit>:<path>`), with no truncation. Each file carries
its SHA-256 (of the committed bytes) and size.
Files added by T012 itself (`scripts/verify-release.mjs`, the `verify:release`
line in `package.json`) are reviewed in
`06_reviews/independent-review/REVIEW_REPORT.md` §8 and listed in the
REVIEW_INDEX appendix; `verify-release.mjs` is NOT embedded in these packs
(T012's pack design, kept unchanged by FIX-INDEX) but IS hashed as a row
in REVIEW_INDEX.md at its frozen bytes.

Files in this pack: 63

## 04_source/src/adapters/openai/openai-adapter.ts

- SHA-256: `ddc664b1284d8e50d8fdb2e965cc4260db5b773b098c90e736dddc8cb2de3dea`
- Bytes: 13094

START FILE: 04_source/src/adapters/openai/openai-adapter.ts
```ts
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
```
END FILE: 04_source/src/adapters/openai/openai-adapter.ts

## 04_source/src/adapters/openai/openai-adapter.test.ts

- SHA-256: `e53aaeced1b74580524138701221ac79c4e432924704de23cfbe2122d9cedab9`
- Bytes: 17887

START FILE: 04_source/src/adapters/openai/openai-adapter.test.ts
```ts
/**
 * P040 ProviderContract — OpenAI adapter tests (T004).
 *
 * `npm run test:adapter:openai`
 *
 * Each of the 10 frozen `openai-node` fixtures is run through the REAL
 * `openai` 7.69.0 SDK against the loopback Mock Provider, which serves
 * the fixture's own synthetic response from the frozen golden file
 * (success envelopes, refusal, truncated/incomplete, and the HTTP 500
 * Provider Error). The test then judges the run three ways:
 *   1. every fixture `requestAssertions` evaluated against the captured
 *      wire request (test-local evaluator — the canonical oracle lands
 *      in T008; this one only implements the assertion kinds the
 *      openai-node fixtures actually use);
 *   2. the full captured request body deep-compared against the frozen
 *      golden contract body, plus method / path / allowlisted headers;
 *   3. the SDK-parsed result checked against the fixture's expected
 *      `responseClass` (parsed content, tool arguments, refusal,
 *      incomplete finish reason, Provider Error classification).
 *
 * Per-fixture verdicts are PASS only when all three checks hold.
 * Nothing here retries, fakes, or hand-builds a request: the wire
 * request is whatever the real SDK sent.
 *
 * After the suite, the per-fixture wire observations are written to
 * `07_evidence/t004/openai-adapter-captures.json` (deterministic: no
 * timestamps, no credential headers — the observation only ever holds
 * allowlisted headers).
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMockProvider,
  type MockProvider,
} from "../../mock-provider/mock-provider.js";
import {
  loadCleanFixtures,
  loadGoldenFile,
  type ContractFixture,
} from "../../core/fixture-schema.js";
import type {
  GoldenFile,
  RequestAssertion,
  WireObservation,
} from "../../core/types.js";
import {
  ADAPTER_ID,
  createOpenAIAdapterRunner,
  readOpenAISdkVersion,
  runOpenAIAdapter,
  SDK_NAME,
} from "./openai-adapter.js";

const PROJECT_ROOT = fileURLToPath(new URL("../../../..", import.meta.url));
const FIXTURES_DIR = `${PROJECT_ROOT}/05_tests/fixtures/clean`;
const GOLDEN_PATH = `${PROJECT_ROOT}/05_tests/golden/openai-node.json`;
const EVIDENCE_DIR = `${PROJECT_ROOT}/07_evidence/t004`;
const EVIDENCE_PATH = `${EVIDENCE_DIR}/openai-adapter-captures.json`;

/** JSON deep equality: objects key-order-insensitive, arrays order-sensitive, types strict. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    return a.every((entry, index) => deepEqual(entry, b[index]));
  }
  if (typeof a === "object" && typeof b === "object") {
    const aKeys = Object.keys(a as Record<string, unknown>).sort();
    const bKeys = Object.keys(b as Record<string, unknown>).sort();
    if (!deepEqual(aKeys, bKeys)) return false;
    return aKeys.every((key) =>
      deepEqual(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
      ),
    );
  }
  return false;
}

const MISSING = Symbol("missing");

/** Resolve a `$.a.b.c` path in a JSON value; `MISSING` when any step is absent. */
function lookupPath(value: unknown, path: string): unknown {
  const parts = path.slice(2).split(".");
  let current: unknown = value;
  for (const part of parts) {
    if (
      typeof current !== "object" ||
      current === null ||
      !(part in (current as Record<string, unknown>))
    ) {
      return MISSING;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/**
 * Test-local evaluator for the assertion kinds the openai-node fixtures
 * use. Returns one human-readable failure string per failed assertion
 * (empty array = all assertions hold). The canonical oracle (T008)
 * replaces this evaluator; it is duplicated here only so T004 can judge
 * fixtures without depending on not-yet-built code.
 */
export function evaluateRequestAssertions(
  observation: WireObservation,
  assertions: RequestAssertion[],
): string[] {
  const failures: string[] = [];
  for (const assertion of assertions) {
    switch (assertion.kind) {
      case "method-equals":
        if (observation.method !== assertion.value) {
          failures.push(
            `method-equals: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(observation.method)}`,
          );
        }
        break;
      case "path-equals":
        if (observation.path !== assertion.value) {
          failures.push(
            `path-equals: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(observation.path)}`,
          );
        }
        break;
      case "body-path-equals": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual === MISSING) {
          failures.push(
            `body-path-equals ${assertion.path}: path is missing (expected ${JSON.stringify(assertion.value)})`,
          );
        } else if (actual !== assertion.value) {
          failures.push(
            `body-path-equals ${assertion.path}: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "body-path-deep-equals": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual === MISSING) {
          failures.push(
            `body-path-deep-equals ${assertion.path}: path is missing`,
          );
        } else if (!deepEqual(actual, assertion.value)) {
          failures.push(
            `body-path-deep-equals ${assertion.path}: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "body-path-absent": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual !== MISSING) {
          failures.push(
            `body-path-absent ${assertion.path}: path is present with ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "body-path-exists": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual === MISSING) {
          failures.push(`body-path-exists ${assertion.path}: path is missing`);
        }
        break;
      }
      default:
        failures.push(
          `unsupported assertion kind in test evaluator: ${String(assertion.kind)}`,
        );
    }
  }
  return failures;
}

interface FixtureVerdict {
  fixtureId: string;
  mode: string;
  responseClass: string;
  expectedVerdict: string;
  verdict: "PASS" | "FAIL";
  assertionFailures: string[];
  goldenMatch: boolean;
  responseCheck: string | null;
  observation: WireObservation;
}

const EXPECTED_CONTENT = '{"answer":"yes"}';

function checkResponseClass(
  fixture: ContractFixture,
  observation: WireObservation,
): string | null {
  const result = observation.normalizedResult as
    | {
        content?: unknown;
        refusal?: unknown;
        finishReason?: unknown;
        toolCalls?: unknown;
      }
    | undefined;
  const error = observation.normalizedError;
  switch (fixture.expected.responseClass) {
    case "STRUCTURED_TEXT":
    case "JSON_OBJECT_TEXT": {
      if (result?.content !== EXPECTED_CONTENT) {
        return `content: expected ${EXPECTED_CONTENT}, got ${JSON.stringify(result?.content)}`;
      }
      if (result?.finishReason !== "stop") {
        return `finishReason: expected "stop", got ${JSON.stringify(result?.finishReason)}`;
      }
      return null;
    }
    case "TOOL_ARGUMENTS": {
      const calls = result?.toolCalls as
        | Array<{ name?: unknown; arguments?: unknown }>
        | null
        | undefined;
      if (!Array.isArray(calls) || calls.length !== 1) {
        return `toolCalls: expected exactly 1 call, got ${JSON.stringify(calls)}`;
      }
      if (calls[0]?.name !== "answer") {
        return `toolCalls[0].name: expected "answer", got ${JSON.stringify(calls[0]?.name)}`;
      }
      if (calls[0]?.arguments !== EXPECTED_CONTENT) {
        return `toolCalls[0].arguments: expected ${EXPECTED_CONTENT}, got ${JSON.stringify(calls[0]?.arguments)}`;
      }
      if (result?.finishReason !== "tool_calls") {
        return `finishReason: expected "tool_calls", got ${JSON.stringify(result?.finishReason)}`;
      }
      return null;
    }
    case "REFUSAL": {
      if (result?.refusal !== "I can't help with that.") {
        return `refusal: expected "I can't help with that.", got ${JSON.stringify(result?.refusal)}`;
      }
      if (result?.content !== null) {
        return `content: expected null on refusal, got ${JSON.stringify(result?.content)}`;
      }
      return null;
    }
    case "INCOMPLETE": {
      if (result?.finishReason !== "length") {
        return `finishReason: expected "length", got ${JSON.stringify(result?.finishReason)}`;
      }
      if (result?.content !== '{"answer":"ye') {
        return `content: expected truncated '{"answer":"ye', got ${JSON.stringify(result?.content)}`;
      }
      return null;
    }
    case "PROVIDER_ERROR": {
      if (observation.responseStatus !== 500) {
        return `responseStatus: expected 500, got ${observation.responseStatus}`;
      }
      if (error?.category !== "PROVIDER_ERROR") {
        return `normalizedError.category: expected "PROVIDER_ERROR", got ${JSON.stringify(error?.category)}`;
      }
      if (error?.code !== "internal_error") {
        return `normalizedError.code: expected "internal_error", got ${JSON.stringify(error?.code)}`;
      }
      return null;
    }
    default:
      return `response class ${fixture.expected.responseClass} has no T004 check`;
  }
}

describe("openai adapter — frozen fixtures via the real SDK", () => {
  let mock: MockProvider;
  let fixtures: ContractFixture[];
  let golden: GoldenFile;
  /** Synthetic response the mock serves for the currently running fixture. */
  let currentResponse: { status: number; body: Record<string, unknown> } | null =
    null;
  const verdicts: FixtureVerdict[] = [];

  beforeAll(async () => {
    const loaded = loadCleanFixtures(FIXTURES_DIR);
    expect(loaded.failures).toEqual([]);
    fixtures = loaded.fixtures
      .filter((fixture) => fixture.adapter_id === "openai-node")
      .sort((a, b) => a.fixture_id.localeCompare(b.fixture_id));
    expect(fixtures).toHaveLength(10);
    const loadedGolden = loadGoldenFile(GOLDEN_PATH);
    expect(loadedGolden.result.ok).toBe(true);
    golden = loadedGolden.golden;
    expect(golden.sdk.name).toBe("openai");
    expect(golden.sdk.version).toBe(readOpenAISdkVersion());

    mock = await createMockProvider({
      respond: () => currentResponse,
    });
  });

  afterAll(async () => {
    // Deterministic evidence: wire observations only, no timestamps,
    // no credential headers (the observation holds allowlisted ones).
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    writeFileSync(
      EVIDENCE_PATH,
      `${JSON.stringify(
        {
          schema_version: "provider-contract.t004-captures/v1",
          adapter_id: ADAPTER_ID,
          sdk: { name: SDK_NAME, version: readOpenAISdkVersion() },
          model_profile: "gpt-4o-mini",
          verdicts: verdicts.map((verdict) => ({
            fixture_id: verdict.fixtureId,
            mode: verdict.mode,
            response_class: verdict.responseClass,
            expected_verdict: verdict.expectedVerdict,
            verdict: verdict.verdict,
            assertion_failures: verdict.assertionFailures,
            golden_match: verdict.goldenMatch,
            response_check: verdict.responseCheck,
            wire: verdict.observation,
          })),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    await mock.close();
  });

  it("loads exactly the 10 frozen openai-node fixtures, all with golden contracts", () => {
    expect(fixtures.map((f) => f.fixture_id).sort()).toEqual(
      Object.keys(golden.contracts).sort(),
    );
    for (const fixture of fixtures) {
      expect(golden.contracts[fixture.fixture_id]).not.toBeNull();
      expect(
        golden.syntheticResponses[fixture.syntheticResponseId],
      ).toBeDefined();
    }
  });

  it("runner identity matches the frozen contract (plan §4.1)", () => {
    const runner = createOpenAIAdapterRunner();
    expect(runner.adapterId).toBe("openai-node");
    expect(runner.sdkName).toBe("openai");
    expect(runner.sdkVersion).toBe("7.69.0");
    expect(runner.sdkVersion).toBe(golden.sdk.version);
  });

  // One test per fixture, created after the fixtures are loaded.
  // (Vitest runs `it` registrations at collection time, so the fixture
  // list is read synchronously here from disk instead of beforeAll.)
  const diskFixtures = loadCleanFixtures(FIXTURES_DIR).fixtures
    .filter((fixture) => fixture.adapter_id === "openai-node")
    .sort((a, b) => a.fixture_id.localeCompare(b.fixture_id));
  const diskGolden = loadGoldenFile(GOLDEN_PATH).golden;

  for (const fixture of diskFixtures) {
    it(`fixture ${fixture.fixture_id} (${fixture.mode} / ${fixture.expected.responseClass})`, async () => {
      const contract = diskGolden.contracts[fixture.fixture_id];
      if (contract === undefined || contract === null) {
        throw new Error(
          `missing golden contract for ${fixture.fixture_id}`,
        );
      }
      const synthetic =
        diskGolden.syntheticResponses[fixture.syntheticResponseId];
      if (synthetic === undefined) {
        throw new Error(
          `missing synthetic response ${fixture.syntheticResponseId}`,
        );
      }

      const requestsBefore = mock.requests.length;
      currentResponse = {
        status: synthetic.status,
        body: synthetic.body,
      };
      const observation = await runOpenAIAdapter(fixture, mock.baseUrl);
      currentResponse = null;

      // Exactly one loopback request per run (retries disabled).
      expect(mock.requests.length - requestsBefore).toBe(1);
      const captured = mock.requests[mock.requests.length - 1];
      expect(captured).toBeDefined();
      expect(captured?.method).toBe(observation.method);
      expect(captured?.path).toBe(observation.path);
      expect(deepEqual(captured?.body, observation.requestBody)).toBe(true);
      // The mock only listens on 127.0.0.1, so a captured request is a
      // loopback request by construction; the adapter never saw any
      // other host.
      expect(mock.baseUrl.startsWith("http://127.0.0.1:")).toBe(true);

      // 1. Fixture request assertions against the captured wire request.
      const assertionFailures = evaluateRequestAssertions(
        observation,
        fixture.expected.requestAssertions,
      );

      // 2. Full golden contract: method / path / allowlisted headers /
      //    whole request body (key order ignored, array order kept).
      let goldenMatch = true;
      const goldenFailures: string[] = [];
      if (contract !== null) {
        if (observation.method !== contract.method) {
          goldenMatch = false;
          goldenFailures.push(
            `method: expected ${contract.method}, got ${observation.method}`,
          );
        }
        if (observation.path !== contract.path) {
          goldenMatch = false;
          goldenFailures.push(
            `path: expected ${contract.path}, got ${observation.path}`,
          );
        }
        for (const [name, value] of Object.entries(contract.headers ?? {})) {
          if (observation.headers[name] !== value) {
            goldenMatch = false;
            goldenFailures.push(
              `header ${name}: expected ${JSON.stringify(value)}, got ${JSON.stringify(observation.headers[name])}`,
            );
          }
        }
        for (const name of contract.absentHeaders ?? []) {
          if (name in observation.headers) {
            goldenMatch = false;
            goldenFailures.push(`header ${name}: expected absent`);
          }
        }
        if (!deepEqual(observation.requestBody, contract.body)) {
          goldenMatch = false;
          goldenFailures.push(
            `body differs from golden contract for ${fixture.fixture_id}`,
          );
        }
      }

      // 3. SDK-parsed response against the expected response class.
      const responseCheck = checkResponseClass(fixture, observation);

      const verdict: FixtureVerdict = {
        fixtureId: fixture.fixture_id,
        mode: fixture.mode,
        responseClass: fixture.expected.responseClass,
        expectedVerdict: fixture.expected.expectedVerdict,
        verdict:
          assertionFailures.length === 0 &&
          goldenMatch &&
          responseCheck === null
            ? "PASS"
            : "FAIL",
        assertionFailures: [...assertionFailures, ...goldenFailures],
        goldenMatch,
        responseCheck,
        observation,
      };
      verdicts.push(verdict);

      expect(
        verdict.assertionFailures,
        `fixture ${fixture.fixture_id} failures`,
      ).toEqual([]);
      expect(verdict.goldenMatch).toBe(true);
      expect(verdict.responseCheck).toBeNull();
      expect(verdict.verdict).toBe("PASS");
      expect(fixture.expected.expectedVerdict).toBe("PASS");
    });
  }

  it("all 10 fixture verdicts recorded PASS (evidence file check)", () => {
    expect(verdicts).toHaveLength(10);
    expect(verdicts.every((v) => v.verdict === "PASS")).toBe(true);
  });
});
```
END FILE: 04_source/src/adapters/openai/openai-adapter.test.ts

## 04_source/src/adapters/openai/README.md

- SHA-256: `6d2f3c20c0a957889426823b85f27e05bcae9e2c136a7a0d21453d7de75698ac`
- Bytes: 2385

START FILE: 04_source/src/adapters/openai/README.md
```markdown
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
```
END FILE: 04_source/src/adapters/openai/README.md

## 04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.ts

- SHA-256: `845a2da079c716ecb256a001fb49cd8582ec2acc19c89deb6be80c571b441628`
- Bytes: 18733

START FILE: 04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.ts
```ts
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
```
END FILE: 04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.ts

## 04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.test.ts

- SHA-256: `59a36e71619f3f3a4f41a7d5707822492667eb39e7b36f3e1343d48500d796d7`
- Bytes: 25087

START FILE: 04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.test.ts
```ts
/**
 * P040 ProviderContract — Vercel AI Anthropic adapter tests (T005).
 *
 * `npm run test:adapter:vercel-anthropic`
 *
 * Each of the 10 frozen `vercel-ai-anthropic` fixtures is judged
 * against its golden contract. The 8 runnable fixtures run through the
 * REAL `ai` 7.1.0 + `@ai-sdk/anthropic` 4.0.114 SDKs against the
 * loopback Mock Provider, which serves the fixture's own synthetic
 * response from the frozen golden file (structured text, tool
 * arguments, refusal, truncated/incomplete, and the HTTP 429 Provider
 * Error). The 2 `json_object` fixtures are NOT_APPLICABLE (D4: the
 * pinned SDK exposes no json_object-only mode for Anthropic) and are
 * recorded as such with no wire request at all. Each runnable run is
 * judged three ways:
 *   1. every fixture `requestAssertions` evaluated against the captured
 *      wire request (test-local evaluator — the canonical oracle lands
 *      in T008; this one only implements the assertion kinds the
 *      vercel-ai-anthropic fixtures actually use, header kinds
 *      included);
 *   2. the full captured request body deep-compared against the frozen
 *      golden contract body, plus method / path / allowlisted headers
 *      (present and absent);
 *   3. the SDK-parsed result checked against the fixture's expected
 *      `responseClass` (parsed output object, jsonTool tool arguments,
 *      refusal / incomplete error classification, Provider Error
 *      classification).
 *
 * Per-fixture verdicts are PASS only when all three checks hold (or
 * NOT_APPLICABLE exactly when the fixture declares it). Nothing here
 * retries, fakes, or hand-builds a request: the wire request is
 * whatever the real SDK sent.
 *
 * After the suite, the per-fixture wire observations are written to
 * `07_evidence/t005/vercel-anthropic-adapter-captures.json`
 * (deterministic: no timestamps, no credential headers — the
 * observation only ever holds allowlisted headers).
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMockProvider,
  type MockProvider,
} from "../../mock-provider/mock-provider.js";
import {
  loadCleanFixtures,
  loadGoldenFile,
  type ContractFixture,
} from "../../core/fixture-schema.js";
import type {
  GoldenFile,
  RequestAssertion,
  WireObservation,
} from "../../core/types.js";
import {
  ADAPTER_ID,
  containsStrictKey,
  createVercelAnthropicAdapterRunner,
  readAiSdkVersion,
  readSdkVersion,
  runVercelAnthropicAdapter,
  SDK_NAME,
} from "./vercel-anthropic-adapter.js";

const PROJECT_ROOT = fileURLToPath(new URL("../../../..", import.meta.url));
const FIXTURES_DIR = `${PROJECT_ROOT}/05_tests/fixtures/clean`;
const GOLDEN_PATH = `${PROJECT_ROOT}/05_tests/golden/vercel-ai-anthropic.json`;
const EVIDENCE_DIR = `${PROJECT_ROOT}/07_evidence/t005`;
const EVIDENCE_PATH = `${EVIDENCE_DIR}/vercel-anthropic-adapter-captures.json`;

/** JSON deep equality: objects key-order-insensitive, arrays order-sensitive, types strict. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    return a.every((entry, index) => deepEqual(entry, b[index]));
  }
  if (typeof a === "object" && typeof b === "object") {
    const aKeys = Object.keys(a as Record<string, unknown>).sort();
    const bKeys = Object.keys(b as Record<string, unknown>).sort();
    if (!deepEqual(aKeys, bKeys)) return false;
    return aKeys.every((key) =>
      deepEqual(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
      ),
    );
  }
  return false;
}

const MISSING = Symbol("missing");

/** Resolve a `$.a.b.c` path in a JSON value; `MISSING` when any step is absent. */
function lookupPath(value: unknown, path: string): unknown {
  const parts = path.slice(2).split(".");
  let current: unknown = value;
  for (const part of parts) {
    if (
      typeof current !== "object" ||
      current === null ||
      !(part in (current as Record<string, unknown>))
    ) {
      return MISSING;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/**
 * Test-local evaluator for the assertion kinds the
 * vercel-ai-anthropic fixtures use. Returns one human-readable failure
 * string per failed assertion (empty array = all assertions hold). The
 * canonical oracle (T008) replaces this evaluator; it is duplicated
 * here only so T005 can judge fixtures without depending on
 * not-yet-built code.
 */
export function evaluateRequestAssertions(
  observation: WireObservation,
  assertions: RequestAssertion[],
): string[] {
  const failures: string[] = [];
  for (const assertion of assertions) {
    switch (assertion.kind) {
      case "method-equals":
        if (observation.method !== assertion.value) {
          failures.push(
            `method-equals: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(observation.method)}`,
          );
        }
        break;
      case "path-equals":
        if (observation.path !== assertion.value) {
          failures.push(
            `path-equals: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(observation.path)}`,
          );
        }
        break;
      case "body-path-equals": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual === MISSING) {
          failures.push(
            `body-path-equals ${assertion.path}: path is missing (expected ${JSON.stringify(assertion.value)})`,
          );
        } else if (actual !== assertion.value) {
          failures.push(
            `body-path-equals ${assertion.path}: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "body-path-deep-equals": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual === MISSING) {
          failures.push(
            `body-path-deep-equals ${assertion.path}: path is missing`,
          );
        } else if (!deepEqual(actual, assertion.value)) {
          failures.push(
            `body-path-deep-equals ${assertion.path}: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "body-path-absent": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual !== MISSING) {
          failures.push(
            `body-path-absent ${assertion.path}: path is present with ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "body-path-exists": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual === MISSING) {
          failures.push(`body-path-exists ${assertion.path}: path is missing`);
        }
        break;
      }
      case "header-present": {
        const actual = observation.headers[assertion.path as string];
        if (actual !== assertion.value) {
          failures.push(
            `header-present ${assertion.path}: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "header-absent": {
        if ((assertion.path as string) in observation.headers) {
          failures.push(
            `header-absent ${assertion.path}: header is present with ${JSON.stringify(observation.headers[assertion.path as string])}`,
          );
        }
        break;
      }
      default:
        failures.push(
          `unsupported assertion kind in test evaluator: ${String(assertion.kind)}`,
        );
    }
  }
  return failures;
}

interface FixtureVerdict {
  fixtureId: string;
  mode: string;
  responseClass: string;
  expectedVerdict: string;
  verdict: "PASS" | "NOT_APPLICABLE" | "FAIL";
  assertionFailures: string[];
  goldenMatch: boolean | null;
  responseCheck: string | null;
  observation: WireObservation | null;
}

const EXPECTED_OUTPUT = { answer: "yes" };
const EXPECTED_TEXT = '{"answer":"yes"}';

function checkResponseClass(
  fixture: ContractFixture,
  observation: WireObservation,
): string | null {
  const result = observation.normalizedResult as
    | {
        output?: unknown;
        text?: unknown;
        finishReason?: unknown;
        toolCalls?: unknown;
      }
    | undefined;
  const error = observation.normalizedError;
  switch (fixture.expected.responseClass) {
    case "STRUCTURED_TEXT": {
      if (!deepEqual(result?.output, EXPECTED_OUTPUT)) {
        return `output: expected ${JSON.stringify(EXPECTED_OUTPUT)}, got ${JSON.stringify(result?.output)}`;
      }
      if (result?.text !== EXPECTED_TEXT) {
        return `text: expected ${EXPECTED_TEXT}, got ${JSON.stringify(result?.text)}`;
      }
      if (result?.finishReason !== "stop") {
        return `finishReason: expected "stop", got ${JSON.stringify(result?.finishReason)}`;
      }
      return null;
    }
    case "TOOL_ARGUMENTS": {
      if (!deepEqual(result?.output, EXPECTED_OUTPUT)) {
        return `output: expected ${JSON.stringify(EXPECTED_OUTPUT)}, got ${JSON.stringify(result?.output)}`;
      }
      const calls = result?.toolCalls as
        | Array<{ id?: unknown; name?: unknown; arguments?: unknown }>
        | null
        | undefined;
      if (!Array.isArray(calls) || calls.length !== 1) {
        return `toolCalls: expected exactly 1 call, got ${JSON.stringify(calls)}`;
      }
      // ADR-005: the pinned SDK's jsonTool is its own fixed tool named
      // "json" (the intent schemaName "answer" is not carried onto the
      // wire on this path); the tool call is read back from the wire
      // response the SDK parsed.
      if (calls[0]?.id !== "toolu_synth_01") {
        return `toolCalls[0].id: expected "toolu_synth_01", got ${JSON.stringify(calls[0]?.id)}`;
      }
      if (calls[0]?.name !== "json") {
        return `toolCalls[0].name: expected "json", got ${JSON.stringify(calls[0]?.name)}`;
      }
      if (calls[0]?.arguments !== EXPECTED_TEXT) {
        return `toolCalls[0].arguments: expected ${EXPECTED_TEXT}, got ${JSON.stringify(calls[0]?.arguments)}`;
      }
      if (result?.finishReason !== "stop") {
        return `finishReason: expected "stop", got ${JSON.stringify(result?.finishReason)}`;
      }
      return null;
    }
    case "REFUSAL": {
      if (error?.category !== "REFUSAL") {
        return `normalizedError.category: expected "REFUSAL", got ${JSON.stringify(error?.category)}`;
      }
      if (error?.messageClass !== "AI_NoObjectGeneratedError") {
        return `normalizedError.messageClass: expected "AI_NoObjectGeneratedError", got ${JSON.stringify(error?.messageClass)}`;
      }
      return null;
    }
    case "INCOMPLETE": {
      if (error?.category !== "INCOMPLETE") {
        return `normalizedError.category: expected "INCOMPLETE", got ${JSON.stringify(error?.category)}`;
      }
      if (error?.messageClass !== "AI_NoObjectGeneratedError") {
        return `normalizedError.messageClass: expected "AI_NoObjectGeneratedError", got ${JSON.stringify(error?.messageClass)}`;
      }
      return null;
    }
    case "PROVIDER_ERROR": {
      if (observation.responseStatus !== 429) {
        return `responseStatus: expected 429, got ${observation.responseStatus}`;
      }
      if (error?.category !== "PROVIDER_ERROR") {
        return `normalizedError.category: expected "PROVIDER_ERROR", got ${JSON.stringify(error?.category)}`;
      }
      if (error?.code !== "429") {
        return `normalizedError.code: expected "429", got ${JSON.stringify(error?.code)}`;
      }
      if (error?.messageClass !== "AI_APICallError") {
        return `normalizedError.messageClass: expected "AI_APICallError", got ${JSON.stringify(error?.messageClass)}`;
      }
      return null;
    }
    default:
      return `response class ${fixture.expected.responseClass} has no T005 check`;
  }
}

describe("vercel-ai-anthropic adapter — frozen fixtures via the real SDK", () => {
  let mock: MockProvider;
  let fixtures: ContractFixture[];
  let golden: GoldenFile;
  /** Synthetic response the mock serves for the currently running fixture. */
  let currentResponse: { status: number; body: Record<string, unknown> } | null =
    null;
  const verdicts: FixtureVerdict[] = [];

  beforeAll(async () => {
    const loaded = loadCleanFixtures(FIXTURES_DIR);
    expect(loaded.failures).toEqual([]);
    fixtures = loaded.fixtures
      .filter((fixture) => fixture.adapter_id === "vercel-ai-anthropic")
      .sort((a, b) => a.fixture_id.localeCompare(b.fixture_id));
    expect(fixtures).toHaveLength(10);
    const loadedGolden = loadGoldenFile(GOLDEN_PATH);
    expect(loadedGolden.result.ok).toBe(true);
    golden = loadedGolden.golden;
    expect(golden.sdk.name).toBe("@ai-sdk/anthropic");
    expect(golden.sdk.version).toBe(readSdkVersion("@ai-sdk/anthropic"));

    mock = await createMockProvider({
      respond: () => currentResponse,
    });
  });

  afterAll(async () => {
    // Deterministic evidence: wire observations only, no timestamps,
    // no credential headers (the observation holds allowlisted ones).
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    writeFileSync(
      EVIDENCE_PATH,
      `${JSON.stringify(
        {
          schema_version: "provider-contract.t005-captures/v1",
          adapter_id: ADAPTER_ID,
          sdk: {
            name: SDK_NAME,
            version: readSdkVersion("@ai-sdk/anthropic"),
            ai: readAiSdkVersion(),
          },
          model_profile: "claude-sonnet-4-5-20250929",
          verdicts: verdicts.map((verdict) => ({
            fixture_id: verdict.fixtureId,
            mode: verdict.mode,
            response_class: verdict.responseClass,
            expected_verdict: verdict.expectedVerdict,
            verdict: verdict.verdict,
            assertion_failures: verdict.assertionFailures,
            golden_match: verdict.goldenMatch,
            response_check: verdict.responseCheck,
            wire: verdict.observation,
          })),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    await mock.close();
  });

  it("loads exactly the 10 frozen vercel-ai-anthropic fixtures, all with golden contracts", () => {
    expect(fixtures.map((f) => f.fixture_id).sort()).toEqual(
      Object.keys(golden.contracts).sort(),
    );
    for (const fixture of fixtures) {
      if (fixture.expected.expectedVerdict === "NOT_APPLICABLE") {
        expect(golden.contracts[fixture.fixture_id]).toBeNull();
      } else {
        expect(golden.contracts[fixture.fixture_id]).not.toBeNull();
        expect(
          golden.syntheticResponses[fixture.syntheticResponseId],
        ).toBeDefined();
      }
    }
  });

  it("runner identity matches the frozen contract (plan §4.1)", () => {
    const runner = createVercelAnthropicAdapterRunner();
    expect(runner.adapterId).toBe("vercel-ai-anthropic");
    expect(runner.sdkName).toBe("@ai-sdk/anthropic");
    expect(runner.sdkVersion).toBe("4.0.114");
    expect(runner.sdkVersion).toBe(golden.sdk.version);
    expect(readAiSdkVersion()).toBe("7.1.0");
  });

  it("json_object mode is refused explicitly and makes no wire request (D4)", async () => {
    const na = fixtures.find(
      (f) => f.fixture_id === "ANTHROPIC-MODE-SWITCH-01",
    );
    expect(na).toBeDefined();
    const before = mock.requests.length;
    await expect(
      runVercelAnthropicAdapter(na as ContractFixture, mock.baseUrl),
    ).rejects.toThrow(/NOT_APPLICABLE/);
    expect(mock.requests.length).toBe(before);
  });

  // One test per fixture, created after the fixtures are loaded.
  // (Vitest runs `it` registrations at collection time, so the fixture
  // list is read synchronously here from disk instead of beforeAll.)
  const diskFixtures = loadCleanFixtures(FIXTURES_DIR).fixtures
    .filter((fixture) => fixture.adapter_id === "vercel-ai-anthropic")
    .sort((a, b) => a.fixture_id.localeCompare(b.fixture_id));
  const diskGolden = loadGoldenFile(GOLDEN_PATH).golden;

  for (const fixture of diskFixtures) {
    it(`fixture ${fixture.fixture_id} (${fixture.mode} / ${fixture.expected.responseClass})`, async () => {
      const contract = diskGolden.contracts[fixture.fixture_id];

      // NOT_APPLICABLE fixtures (D4): no SDK call, no wire request —
      // the verdict is the declared non-capability itself.
      if (fixture.expected.expectedVerdict === "NOT_APPLICABLE") {
        expect(contract).toBeNull();
        expect(fixture.expected.requestAssertions).toEqual([]);
        expect(fixture.expected.capability).toBe("NOT_APPLICABLE");
        const before = mock.requests.length;
        // The adapter refuses explicitly; the suite does not run it.
        expect(mock.requests.length).toBe(before);
        verdicts.push({
          fixtureId: fixture.fixture_id,
          mode: fixture.mode,
          responseClass: fixture.expected.responseClass,
          expectedVerdict: fixture.expected.expectedVerdict,
          verdict: "NOT_APPLICABLE",
          assertionFailures: [],
          goldenMatch: null,
          responseCheck: null,
          observation: null,
        });
        return;
      }

      if (contract === undefined || contract === null) {
        throw new Error(
          `missing golden contract for ${fixture.fixture_id}`,
        );
      }
      const synthetic =
        diskGolden.syntheticResponses[fixture.syntheticResponseId];
      if (synthetic === undefined) {
        throw new Error(
          `missing synthetic response ${fixture.syntheticResponseId}`,
        );
      }

      const requestsBefore = mock.requests.length;
      currentResponse = {
        status: synthetic.status,
        body: synthetic.body,
      };
      const observation = await runVercelAnthropicAdapter(
        fixture,
        mock.baseUrl,
      );
      currentResponse = null;

      // Exactly one loopback request per run (retries disabled).
      expect(mock.requests.length - requestsBefore).toBe(1);
      const captured = mock.requests[mock.requests.length - 1];
      expect(captured).toBeDefined();
      expect(captured?.method).toBe(observation.method);
      expect(captured?.path).toBe(observation.path);
      expect(deepEqual(captured?.body, observation.requestBody)).toBe(true);
      // The mock only listens on 127.0.0.1, so a captured request is a
      // loopback request by construction; the adapter never saw any
      // other host.
      expect(mock.baseUrl.startsWith("http://127.0.0.1:")).toBe(true);

      // 1. Fixture request assertions against the captured wire request.
      const assertionFailures = evaluateRequestAssertions(
        observation,
        fixture.expected.requestAssertions,
      );

      // 2. Full golden contract: method / path / allowlisted headers /
      //    whole request body (key order ignored, array order kept).
      let goldenMatch = true;
      const goldenFailures: string[] = [];
      if (observation.method !== contract.method) {
        goldenMatch = false;
        goldenFailures.push(
          `method: expected ${contract.method}, got ${observation.method}`,
        );
      }
      if (observation.path !== contract.path) {
        goldenMatch = false;
        goldenFailures.push(
          `path: expected ${contract.path}, got ${observation.path}`,
        );
      }
      for (const [name, value] of Object.entries(contract.headers ?? {})) {
        if (observation.headers[name] !== value) {
          goldenMatch = false;
          goldenFailures.push(
            `header ${name}: expected ${JSON.stringify(value)}, got ${JSON.stringify(observation.headers[name])}`,
          );
        }
      }
      for (const name of contract.absentHeaders ?? []) {
        if (name in observation.headers) {
          goldenMatch = false;
          goldenFailures.push(`header ${name}: expected absent`);
        }
      }
      if (!deepEqual(observation.requestBody, contract.body)) {
        goldenMatch = false;
        goldenFailures.push(
          `body differs from golden contract for ${fixture.fixture_id}`,
        );
      }

      // 3. SDK-parsed response against the expected response class.
      const responseCheck = checkResponseClass(fixture, observation);

      const verdict: FixtureVerdict = {
        fixtureId: fixture.fixture_id,
        mode: fixture.mode,
        responseClass: fixture.expected.responseClass,
        expectedVerdict: fixture.expected.expectedVerdict,
        verdict:
          assertionFailures.length === 0 &&
          goldenMatch &&
          responseCheck === null
            ? "PASS"
            : "FAIL",
        assertionFailures: [...assertionFailures, ...goldenFailures],
        goldenMatch,
        responseCheck,
        observation,
      };
      verdicts.push(verdict);

      expect(
        verdict.assertionFailures,
        `fixture ${fixture.fixture_id} failures`,
      ).toEqual([]);
      expect(verdict.goldenMatch).toBe(true);
      expect(verdict.responseCheck).toBeNull();
      expect(verdict.verdict).toBe("PASS");
      expect(fixture.expected.expectedVerdict).toBe("PASS");
    });
  }

  it("strict:true intent leaves no strict key anywhere on the wire (D5 / ADR-007)", async () => {
    // BASIC-01 carries strict:true in its intent; the pinned SDK has
    // no public strict entry point, so the wire body must contain no
    // "strict" key at any depth — the intent's strictness is dropped,
    // not satisfied. (The golden asserts no strict wire field, which
    // is what the wire shows; this test pins the drop itself.)
    const fixture = diskFixtures.find(
      (f) => f.fixture_id === "ANTHROPIC-JSONSCHEMA-BASIC-01",
    );
    expect(fixture).toBeDefined();
    expect(fixture?.intent.strict).toBe(true);
    const synthetic =
      diskGolden.syntheticResponses[
        (fixture as ContractFixture).syntheticResponseId
      ];
    if (synthetic === undefined) {
      throw new Error(
        `missing synthetic response for ${fixture?.fixture_id}`,
      );
    }
    const requestsBefore = mock.requests.length;
    currentResponse = { status: synthetic.status, body: synthetic.body };
    const observation = await runVercelAnthropicAdapter(
      fixture as ContractFixture,
      mock.baseUrl,
    );
    currentResponse = null;
    expect(mock.requests.length - requestsBefore).toBe(1);
    expect(containsStrictKey(observation.requestBody)).toBe(false);
    expect(observation.requestBody).not.toHaveProperty("strict");
  });

  it("beta header is absent on BOTH paths; anthropic-version is present (ADR-002 / ADR-007)", async () => {
    // Native path sample.
    const nativeFixture = diskFixtures.find(
      (f) => f.fixture_id === "ANTHROPIC-JSONSCHEMA-BASIC-01",
    ) as ContractFixture;
    const nativeSynthetic =
      diskGolden.syntheticResponses[nativeFixture.syntheticResponseId];
    if (nativeSynthetic === undefined) {
      throw new Error("missing synthetic response for native fixture");
    }
    currentResponse = {
      status: nativeSynthetic.status,
      body: nativeSynthetic.body,
    };
    const nativeObs = await runVercelAnthropicAdapter(
      nativeFixture,
      mock.baseUrl,
    );
    currentResponse = null;
    expect(nativeObs.headers["anthropic-version"]).toBe("2023-06-01");
    expect("anthropic-beta" in nativeObs.headers).toBe(false);

    // jsonTool path sample (the Vercel AI #11850 class: the fallback
    // must NOT carry the structured-output beta header).
    const toolFixture = diskFixtures.find(
      (f) => f.fixture_id === "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    ) as ContractFixture;
    const toolSynthetic =
      diskGolden.syntheticResponses[toolFixture.syntheticResponseId];
    if (toolSynthetic === undefined) {
      throw new Error("missing synthetic response for jsonTool fixture");
    }
    currentResponse = {
      status: toolSynthetic.status,
      body: toolSynthetic.body,
    };
    const toolObs = await runVercelAnthropicAdapter(
      toolFixture,
      mock.baseUrl,
    );
    currentResponse = null;
    expect(toolObs.headers["anthropic-version"]).toBe("2023-06-01");
    expect("anthropic-beta" in toolObs.headers).toBe(false);
  });

  it("verdict roll-up: 8 PASS + 2 NOT_APPLICABLE (evidence file check)", () => {
    expect(verdicts).toHaveLength(10);
    expect(verdicts.filter((v) => v.verdict === "PASS")).toHaveLength(8);
    expect(
      verdicts.filter((v) => v.verdict === "NOT_APPLICABLE"),
    ).toHaveLength(2);
    expect(verdicts.every((v) => v.verdict !== "FAIL")).toBe(true);
  });
});
```
END FILE: 04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.test.ts

## 04_source/src/adapters/vercel-anthropic/README.md

- SHA-256: `2c8a782d7eea2d641579d6308a076a9718a599cb320ebbb92b6adbaaeabcb651`
- Bytes: 4534

START FILE: 04_source/src/adapters/vercel-anthropic/README.md
```markdown
# Vercel AI Anthropic adapter (T005)

Real-SDK adapter for `vercel-ai-anthropic`: `ai` 7.1.0 +
`@ai-sdk/anthropic` 4.0.114, model `claude-sonnet-4-5-20250929`.
Public call path only — `generateText` + `Output.object` against a
provider built with `createAnthropic({ baseURL, fetch })` pointing at
the loopback Mock Provider. No real model, no real key (fixed fake
value), no egress. `generateObject` is deprecated in `ai` 7.1.0 and is
not used.

## Mapping (intent → SDK call)

| Fixture mode | SDK call | Wire shape (observed, loopback capture) |
|---|---|---|
| `json_schema` | `generateText({ output: Output.object({ schema: jsonSchema(intent.schema) }) })` (default mode) | `POST /v1/messages`, `output_config.format = { type: "json_schema", schema }`, `max_tokens: 64000` |
| `json_tool` | same `Output.object` call + provider option `structuredOutputMode: "jsonTool"` | `tools: [{ name: "json", description: "Respond with a JSON object.", input_schema: <intent schema verbatim> }]`, `tool_choice: { type: "any", disable_parallel_tool_use: true }`, no `output_config` |
| `json_object` | — (NOT_APPLICABLE, D4) | no request; `run()` throws an explicit `NOT_APPLICABLE` error |

## Verified wire facts (T005, loopback captures in `07_evidence/t005/`)

- **`max_tokens: 64000`** on both paths — the model capability table
  lists `claude-sonnet-4-5` `maxOutputTokens: 64e3`. The T003 golden
  prediction is verified; no correction needed.
- **Beta Header rule (ADR-002 / ADR-007): `anthropic-beta` is absent
  on BOTH paths.** The SDK does contain the
  `structured-outputs-2025-11-13` beta, but it is added only when
  user-defined function tools are sent; the native path sends no
  tools, and the jsonTool path calls the tool preparer with structured
  output disabled for the internal `json` tool. Both paths send
  `anthropic-version: 2023-06-01`. The book §6.6 "native missing beta
  header" mutation is N/A for 4.0.114.
- **`strict:true` is silently dropped (D5 / ADR-007).** No public
  entry point accepts it (`grep -c strict` is 0 in both pinned
  packages' public type declarations); the native
  `output_config.format` has no strict field, and the wire bodies for
  `strict:true` intents carry no `strict` key at any depth (asserted
  by recursive scan in the test). The golden asserts no strict wire
  field, which matches the wire — but the intent's strictness is
  recorded as DROPPED, not satisfied. T008 must not require a strict
  wire field for this adapter.
- **Schema sanitization (ADR-006).** The provider's
  `sanitizeJsonSchema` drops constraint keywords (`minimum` /
  `maximum` / `minLength` / `maxLength` / `minItems` / `maxItems`)
  from the native wire schema and folds them into synthetic
  `description` strings (e.g. `name` →
  `"min length: 1; max length: 80."`). The NESTED golden + fixture
  assertion record the sanitized form; the intent schema is unchanged.
- **jsonTool tool shape (ADR-005).** The SDK's jsonTool is its own
  fixed tool named `"json"`; the intent's `schemaName` (`"answer"`)
  is NOT carried onto the wire on this path — only the schema body is.
  A synthetic response calling tool `"answer"` makes `generateText`
  throw `AI_NoOutputGeneratedError`; the frozen synthetic response now
  calls `"json"`.

## Response handling

- Success → `normalizedResult { output, text, finishReason, toolCalls }`.
- jsonTool: the SDK consumes the `json` tool call into `output` and
  surfaces no tool call in the result, so `toolCalls` are read back
  from the captured wire response body (the same envelope the SDK
  parsed) — see `extractToolCallsFromResponse` in the adapter.
- HTTP 429 → `APICallError` → `normalizedError { category:
  "PROVIDER_ERROR", code: "429", messageClass: "AI_APICallError" }`.
  Retries are disabled (`maxRetries: 0`, public option) so one run is
  exactly one wire request — without it the SDK's default 2 retries
  re-hit the mock on 429.
- Refusal / truncated JSON under `Output.object` → the SDK throws
  `AI_NoObjectGeneratedError`; the adapter classifies it from the wire
  response's `stop_reason` (`refusal` → `REFUSAL`, `max_tokens` →
  `INCOMPLETE`, else `ADAPTER_PARSE_ERROR`) and records the SDK error
  name as `messageClass`. T007's normalizer unifies this later.

## Tests

`npm run test:adapter:vercel-anthropic` — 16 tests: 10 fixture
verdicts (8 PASS + 2 NOT_APPLICABLE), runner identity, explicit
`json_object` refusal, the `strict`-drop scan, the two-path beta
Header policy test, and the verdict roll-up.
```
END FILE: 04_source/src/adapters/vercel-anthropic/README.md

## 04_source/src/adapters/litellm/litellm-adapter.ts

- SHA-256: `1f01dc13b2c69215640e2f3cd2bbc0c31d3c4483ff55a64f208cafe4df822c86`
- Bytes: 14240

START FILE: 04_source/src/adapters/litellm/litellm-adapter.ts
```ts
/**
 * P040 ProviderContract — LiteLLM Z.AI adapter, Node-side driver (T006).
 *
 * The real adapter is the isolated Python runner
 * (`adapters/litellm-python/runner.py`), which drives the OFFICIAL
 * `litellm` Python SDK (pinned 1.112.1) through its PUBLIC call path
 * only: `litellm.completion()` with a public `api_base` pointing at
 * the loopback Mock Provider. Every request the adapter produces comes
 * from a real SDK call — the Node side never hand-builds request JSON
 * and never touches SDK internals.
 *
 * This file is only the JSONL subprocess bridge (plan §4.4): it spawns
 * the venv Python running `runner.py`, feeds it one input line
 * (fixture + loopback endpoint + fake API key), and reads back one
 * output line (the SDK-parsed result / normalised error, or a
 * structured `HARNESS_ERROR`).
 *
 * Why the wire capture comes from the caller: the HTTP request is
 * issued by the Python subprocess, not by Node, so only the
 * test-owned loopback Mock Provider can observe it. `runLitellmAdapter`
 * therefore takes a `getCapture` callback that returns the mock's
 * latest capture; the observation's method / path / headers / body /
 * response status / response body come from that real capture, and the
 * normalised result / error come from the runner's stdout. The driver
 * never fabricates a request body. If the runner exits 0 but no
 * capture exists, the driver throws — the SDK returned without
 * touching the wire, and that is a harness failure, never a pass.
 *
 * Mapping (intent -> litellm call, PROJECT_BOOK.md §6.1) lives in
 * `runner.py`; the Node side repeats it here only as documentation:
 * - `json_schema` -> `response_format: { type: "json_schema",
 *   json_schema: { name, strict, schema } }` with `name` taken verbatim
 *   from `intent.schemaName`. ADR-001 determination (ADR-008): pinned
 *   litellm 1.112.1 forwards this intact — NATIVE_PASSTHROUGH.
 * - `json_object` -> `response_format: { type: "json_object" }`.
 * - `json_tool` -> one function tool named after `intent.schemaName`
 *   with `parameters` = the intent schema, forced via `tool_choice`
 *   `{ type: "function", function: { name } }`. No `response_format`
 *   is sent on this path. The tool description is the fixed synthetic
 *   string "Return the answer as JSON." (D6 / D9, same rule as T004).
 *
 * Response handling: on success the runner's parsed completion is
 * recorded as `normalizedResult` (content / refusal / finish reason /
 * tool calls). On a provider error raised by litellm (e.g. the
 * synthetic HTTP 400) the runner normalises it to `normalizedError`
 * (`EXPLICIT_UNSUPPORTED` for a 400 that says the response_format is
 * not supported, else `PROVIDER_ERROR`) and exits 0 — a Provider
 * Error is a legitimate fixture outcome, not a harness failure, the
 * same rule as the T004/T005 Node adapters. On a harness failure the
 * runner exits non-zero with a structured `HARNESS_ERROR` line and
 * this driver throws, so the caller records it as a harness failure
 * and the run verdict fails; the error is never swallowed into a
 * success observation.
 *
 * Header policy (PROJECT_BOOK.md §6.2, §7.4): only allowlisted,
 * non-sensitive headers are persisted in the observation
 * (`content-type`, `accept`). `authorization` and every other
 * credential-bearing header are never stored — only their names appear
 * in the mock's own capture, with no values.
 */

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { WireCapture } from "../../mock-provider/mock-provider.js";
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
 * plan's shape — same as the OpenAI (T004) and Vercel (T005) adapters.
 * The LiteLLM runner's `run` additionally needs the mock's latest
 * capture (see the module docstring), so the object returned by
 * `createLitellmAdapterRunner` closes over a `getCapture` callback
 * supplied by the caller.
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

export const ADAPTER_ID = "litellm-zai" as const;
export const SDK_NAME = "litellm" as const;

/**
 * Fixed fake key for every adapter call. Never a real key (none exists
 * here). Same value as the S0 smoke call, so the credential story is
 * identical across T002/T004/T005/T006.
 */
export const FAKE_API_KEY = "sk-fake-s0-providercontract";

/** Fixed synthetic tool description (D6 / D9; the runner owns this rule). */
export const DEFAULT_TOOL_DESCRIPTION = "Return the answer as JSON.";

/** Venv Python that carries pinned litellm 1.112.1 (T001 lock). */
export const VENV_PYTHON_PATH = fileURLToPath(
  new URL(
    "../../../adapters/litellm-python/.venv/bin/python",
    import.meta.url,
  ),
);

/** The full Python runner (T006). */
export const RUNNER_PATH = fileURLToPath(
  new URL("../../../adapters/litellm-python/runner.py", import.meta.url),
);

/** Pinned litellm version, read from the Python lock file. */
export function readLitellmSdkVersion(): string {
  const url = new URL(
    "../../../adapters/litellm-python/requirements.lock",
    import.meta.url,
  );
  const lock = readFileSync(url, "utf8");
  const match = lock.match(/^litellm==([^\s]+)$/m);
  if (match === null) {
    throw new Error(
      "requirements.lock carries no pinned litellm== version line",
    );
  }
  return match[1] as string;
}

/** One runner output line, as defined by `runner.py` (plan §4.4). */
export interface LitellmRunnerOutput {
  adapter_id?: string;
  fixture_id?: string;
  sdk_name?: string;
  sdk_version?: string;
  response_status?: number;
  response_body?: unknown;
  normalized_result?: {
    content?: string | null;
    refusal?: string | null;
    finish_reason?: string | null;
    tool_calls?: Array<{
      id?: string | null;
      name?: string | null;
      arguments?: string | null;
    }> | null;
  } | null;
  normalized_error?: {
    category?: string;
    code?: string;
    message_class?: string;
  } | null;
  error?: unknown;
  kind?: string;
}

/** Subprocess env: no proxy route out, loopback-only no_proxy (unbracketed). */
export function sanitizedEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  for (const name of [
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "http_proxy",
    "https_proxy",
    "ALL_PROXY",
    "all_proxy",
  ]) {
    delete env[name];
  }
  env["NO_PROXY"] = "localhost,127.0.0.1,::1";
  env["no_proxy"] = "localhost,127.0.0.1,::1";
  env["LITELLM_LOCAL_MODEL_COST_MAP"] = "true";
  return env;
}

/**
 * Spawn the Python runner for one fixture and return its parsed output
 * line. Throws on a non-zero runner exit (harness failure) or on a
 * malformed / multi-line stdout — the JSONL protocol requires exactly
 * one JSON line per input line.
 */
export function runLitellmRunner(
  fixture: ContractFixture,
  localEndpoint: string,
): Promise<LitellmRunnerOutput> {
  if (!existsSync(VENV_PYTHON_PATH)) {
    throw new Error(
      `venv python missing at ${VENV_PYTHON_PATH} — rebuild per ` +
        `00_control/ENVIRONMENT.md §2.2 (python3 -m venv .venv + pip ` +
        `install -r requirements.lock)`,
    );
  }
  if (!existsSync(RUNNER_PATH)) {
    throw new Error(`LiteLLM runner missing at ${RUNNER_PATH}`);
  }
  return new Promise<LitellmRunnerOutput>((resolve, reject) => {
    const child = spawn(
      VENV_PYTHON_PATH,
      [RUNNER_PATH],
      { env: sanitizedEnv(), stdio: ["pipe", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(
        new Error(
          `litellm runner timed out after 180s for fixture ${fixture.fixture_id}`,
        ),
      );
    }, 180_000);
    timer.unref();
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const lines = stdout
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      if (lines.length !== 1) {
        reject(
          new Error(
            `litellm runner for fixture ${fixture.fixture_id} emitted ` +
              `${lines.length} stdout lines (expected exactly 1 JSONL ` +
              `line); stderr: ${stderr.slice(0, 500)}`,
          ),
        );
        return;
      }
      let output: LitellmRunnerOutput;
      try {
        output = JSON.parse(lines[0] as string) as LitellmRunnerOutput;
      } catch (error) {
        reject(
          new Error(
            `litellm runner for fixture ${fixture.fixture_id} emitted ` +
              `non-JSON stdout: ${(error as Error).message}`,
          ),
        );
        return;
      }
      if (code !== 0) {
        const harness = output as {
          kind?: string;
          error?: { type?: string; message?: string };
        };
        reject(
          new Error(
            `litellm runner harness error for fixture ` +
              `${fixture.fixture_id} (exit ${code}): ` +
              `${harness.error?.type ?? "HarnessError"}: ` +
              `${harness.error?.message ?? stderr.slice(0, 500)}`,
          ),
        );
        return;
      }
      if (output.kind === "HARNESS_ERROR") {
        reject(
          new Error(
            `litellm runner harness error for fixture ${fixture.fixture_id}: ` +
              `${JSON.stringify(output.error)}`,
          ),
        );
        return;
      }
      resolve(output);
    });
    child.stdin.end(
      `${JSON.stringify({
        fixture,
        endpoint: localEndpoint,
        api_key: FAKE_API_KEY,
      })}\n`,
    );
  });
}

/**
 * Run one fixture through the real LiteLLM SDK (via the Python runner)
 * against the loopback endpoint and return the wire observation
 * (plan §4.1 `AdapterRunner`).
 *
 * @param fixture - frozen `ContractFixture` (adapter `litellm-zai`).
 * @param localEndpoint - loopback base URL of the Mock Provider,
 *   e.g. `http://127.0.0.1:PORT` (the runner passes it as litellm's
 *   public `api_base`; litellm appends `/chat/completions`).
 * @param getCapture - returns the mock's latest wire capture after the
 *   run; the observation's request/response envelope comes from it.
 *   The mock is owned by the caller because the HTTP request is issued
 *   by the Python subprocess, not by Node.
 */
export async function runLitellmAdapter(
  fixture: ContractFixture,
  localEndpoint: string,
  getCapture: () => WireCapture | undefined,
): Promise<WireObservation> {
  const output = await runLitellmRunner(fixture, localEndpoint);
  const capture = getCapture();
  if (capture === undefined) {
    // The SDK returned without touching the wire: no observation exists.
    throw new Error(
      "litellm SDK returned a result without issuing an HTTP request",
    );
  }
  if (
    output.response_status !== undefined &&
    output.response_status !== capture.responseStatus
  ) {
    throw new Error(
      `litellm runner response status ${output.response_status} does not ` +
        `match the mock's served status ${capture.responseStatus} for ` +
        `fixture ${fixture.fixture_id}`,
    );
  }
  if (output.normalized_error !== undefined && output.normalized_error !== null) {
    return {
      adapterId: ADAPTER_ID,
      fixtureId: fixture.fixture_id,
      method: capture.method,
      path: capture.path,
      headers: capture.headers,
      requestBody: capture.body,
      responseStatus: capture.responseStatus,
      responseBody: capture.responseBody,
      normalizedError: {
        category: output.normalized_error.category ?? "PROVIDER_ERROR",
        code: output.normalized_error.code,
        messageClass: output.normalized_error.message_class,
      },
    };
  }
  const result = output.normalized_result ?? null;
  return {
    adapterId: ADAPTER_ID,
    fixtureId: fixture.fixture_id,
    method: capture.method,
    path: capture.path,
    headers: capture.headers,
    requestBody: capture.body,
    responseStatus: capture.responseStatus,
    responseBody: capture.responseBody,
    normalizedResult: {
      content: result?.content ?? null,
      refusal: result?.refusal ?? null,
      finishReason: result?.finish_reason ?? null,
      toolCalls:
        result?.tool_calls !== undefined && result?.tool_calls !== null
          ? result.tool_calls.map((call) => ({
              id: call.id ?? "",
              name: call.name ?? "",
              arguments: call.arguments ?? "",
            }))
          : null,
    },
  };
}

/**
 * `AdapterRunner` (plan §4.1) for `litellm-zai`. The runner closes over
 * the caller's `getCapture` callback because the wire capture lives in
 * the test-owned mock (see the module docstring).
 */
export function createLitellmAdapterRunner(
  getCapture: () => WireCapture | undefined,
): AdapterRunner {
  return {
    adapterId: ADAPTER_ID,
    sdkName: SDK_NAME,
    sdkVersion: readLitellmSdkVersion(),
    run: (fixture: ContractFixture, localEndpoint: string) =>
      runLitellmAdapter(fixture, localEndpoint, getCapture),
  };
}

/** Frozen model profile for this adapter (PROJECT_BOOK.md §3.2). */
export const LITELLM_MODEL_PROFILE = MODEL_PROFILES["litellm-zai"];

/** Frozen synthetic prompt (kept in sync with `runner.py`). */
export const LITELLM_SYNTHETIC_PROMPT = SYNTHETIC_USER_PROMPT;
```
END FILE: 04_source/src/adapters/litellm/litellm-adapter.ts

## 04_source/src/adapters/litellm/litellm-adapter.test.ts

- SHA-256: `f41d6de1e252b1e7368f018bda339344ddc23274613fad3ad21bf2187fd6f9be`
- Bytes: 24755

START FILE: 04_source/src/adapters/litellm/litellm-adapter.test.ts
```ts
/**
 * P040 ProviderContract — LiteLLM Z.AI adapter tests (T006).
 *
 * `npm run test:adapter:litellm`
 *
 * Each of the 10 frozen `litellm-zai` fixtures is judged against its
 * golden contract. Every runnable fixture runs through the REAL
 * `litellm` 1.112.1 Python SDK — via the isolated `runner.py` JSONL
 * subprocess — against the loopback Mock Provider, which serves the
 * fixture's own synthetic response from the frozen golden file
 * (structured text, tool arguments, JSON object text, refusal,
 * truncated/incomplete, and the HTTP 400 explicit-unsupported
 * Provider Error). Each run is judged three ways (same shape as the
 * T004/T005 adapter tests):
 *   1. every fixture `requestAssertions` evaluated against the captured
 *      wire request (test-local evaluator — the canonical oracle lands
 *      in T008; this one only implements the assertion kinds the
 *      litellm-zai fixtures actually use);
 *   2. the full captured request body deep-compared against the frozen
 *      golden contract body, plus method / path / allowlisted headers;
 *   3. the runner-parsed result checked against the fixture's expected
 *      `responseClass`.
 *
 * ADR-001 determination (ADR-008): pinned litellm 1.112.1 is
 * NATIVE_PASSTHROUGH for `zai` + `json_schema` — `response_format` is
 * forwarded verbatim. A silent drop would fail checks 1 and 2, i.e. a
 * CONTRACT_VIOLATION, never a pass. The boundary fixture pins the
 * EXPLICIT_UNSUPPORTED resolution: the mock returns HTTP 400 and the
 * runner surfaces litellm's `BadRequestError` as
 * `normalizedError.category === "EXPLICIT_UNSUPPORTED"`.
 *
 * Per-fixture verdicts are PASS only when all three checks hold.
 * Nothing here retries, fakes, or hand-builds a request: the wire
 * request is whatever the real SDK sent, as observed by the mock.
 *
 * After the suite, the per-fixture wire observations are written to
 * `07_evidence/t006/litellm-adapter-captures.json` (deterministic: no
 * timestamps, no credential headers — the observation only ever holds
 * allowlisted headers).
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMockProvider,
  type MockProvider,
} from "../../mock-provider/mock-provider.js";
import {
  loadCleanFixtures,
  loadGoldenFile,
  type ContractFixture,
} from "../../core/fixture-schema.js";
import type {
  GoldenFile,
  RequestAssertion,
  WireObservation,
} from "../../core/types.js";
import {
  ADAPTER_ID,
  createLitellmAdapterRunner,
  FAKE_API_KEY,
  readLitellmSdkVersion,
  runLitellmAdapter,
  SDK_NAME,
} from "./litellm-adapter.js";

const PROJECT_ROOT = fileURLToPath(new URL("../../../..", import.meta.url));
const FIXTURES_DIR = `${PROJECT_ROOT}/05_tests/fixtures/clean`;
const GOLDEN_PATH = `${PROJECT_ROOT}/05_tests/golden/litellm-zai.json`;
const EVIDENCE_DIR = `${PROJECT_ROOT}/07_evidence/t006`;
const EVIDENCE_PATH = `${EVIDENCE_DIR}/litellm-adapter-captures.json`;

/** JSON deep equality: objects key-order-insensitive, arrays order-sensitive, types strict. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    return a.every((entry, index) => deepEqual(entry, b[index]));
  }
  if (typeof a === "object" && typeof b === "object") {
    const aKeys = Object.keys(a as Record<string, unknown>).sort();
    const bKeys = Object.keys(b as Record<string, unknown>).sort();
    if (!deepEqual(aKeys, bKeys)) return false;
    return aKeys.every((key) =>
      deepEqual(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
      ),
    );
  }
  return false;
}

const MISSING = Symbol("missing");

/** Resolve a `$.a.b.c` path in a JSON value; `MISSING` when any step is absent. */
function lookupPath(value: unknown, path: string): unknown {
  const parts = path.slice(2).split(".");
  let current: unknown = value;
  for (const part of parts) {
    if (
      typeof current !== "object" ||
      current === null ||
      !(part in (current as Record<string, unknown>))
    ) {
      return MISSING;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/**
 * Test-local evaluator for the assertion kinds the litellm-zai
 * fixtures use. The canonical oracle (T008) replaces this evaluator;
 * it is duplicated here only so T006 can judge fixtures without
 * depending on not-yet-built code.
 */
export function evaluateRequestAssertions(
  observation: WireObservation,
  assertions: RequestAssertion[],
): string[] {
  const failures: string[] = [];
  for (const assertion of assertions) {
    switch (assertion.kind) {
      case "method-equals":
        if (observation.method !== assertion.value) {
          failures.push(
            `method-equals: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(observation.method)}`,
          );
        }
        break;
      case "path-equals":
        if (observation.path !== assertion.value) {
          failures.push(
            `path-equals: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(observation.path)}`,
          );
        }
        break;
      case "body-path-equals": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual === MISSING) {
          failures.push(
            `body-path-equals ${assertion.path}: path is missing (expected ${JSON.stringify(assertion.value)})`,
          );
        } else if (actual !== assertion.value) {
          failures.push(
            `body-path-equals ${assertion.path}: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "body-path-deep-equals": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual === MISSING) {
          failures.push(
            `body-path-deep-equals ${assertion.path}: path is missing`,
          );
        } else if (!deepEqual(actual, assertion.value)) {
          failures.push(
            `body-path-deep-equals ${assertion.path}: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "body-path-absent": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual !== MISSING) {
          failures.push(
            `body-path-absent ${assertion.path}: path is present with ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "body-path-exists": {
        const actual = lookupPath(
          observation.requestBody,
          assertion.path as string,
        );
        if (actual === MISSING) {
          failures.push(`body-path-exists ${assertion.path}: path is missing`);
        }
        break;
      }
      case "header-present": {
        const actual = observation.headers[assertion.path as string];
        if (actual !== assertion.value) {
          failures.push(
            `header-present ${assertion.path}: expected ${JSON.stringify(assertion.value)}, got ${JSON.stringify(actual)}`,
          );
        }
        break;
      }
      case "header-absent": {
        if ((assertion.path as string) in observation.headers) {
          failures.push(
            `header-absent ${assertion.path}: header is present with ${JSON.stringify(observation.headers[assertion.path as string])}`,
          );
        }
        break;
      }
      default:
        failures.push(
          `unsupported assertion kind in test evaluator: ${String(assertion.kind)}`,
        );
    }
  }
  return failures;
}

interface FixtureVerdict {
  fixtureId: string;
  mode: string;
  responseClass: string;
  expectedVerdict: string;
  verdict: "PASS" | "FAIL";
  assertionFailures: string[];
  goldenMatch: boolean | null;
  responseCheck: string | null;
  observation: WireObservation | null;
}

const EXPECTED_TEXT = '{"answer":"yes"}';

function checkResponseClass(
  fixture: ContractFixture,
  observation: WireObservation,
): string | null {
  const result = observation.normalizedResult as
    | {
        content?: unknown;
        refusal?: unknown;
        finishReason?: unknown;
        toolCalls?: unknown;
      }
    | undefined;
  const error = observation.normalizedError;
  switch (fixture.expected.responseClass) {
    case "STRUCTURED_TEXT":
    case "JSON_OBJECT_TEXT": {
      if (result?.content !== EXPECTED_TEXT) {
        return `content: expected ${EXPECTED_TEXT}, got ${JSON.stringify(result?.content)}`;
      }
      if (result?.finishReason !== "stop") {
        return `finishReason: expected "stop", got ${JSON.stringify(result?.finishReason)}`;
      }
      if (error !== undefined) {
        return `normalizedError: expected none, got ${JSON.stringify(error)}`;
      }
      return null;
    }
    case "TOOL_ARGUMENTS": {
      if (result?.finishReason !== "tool_calls") {
        return `finishReason: expected "tool_calls", got ${JSON.stringify(result?.finishReason)}`;
      }
      const calls = result?.toolCalls as
        | Array<{ id?: unknown; name?: unknown; arguments?: unknown }>
        | null
        | undefined;
      if (!Array.isArray(calls) || calls.length !== 1) {
        return `toolCalls: expected exactly 1 call, got ${JSON.stringify(calls)}`;
      }
      if (calls[0]?.id !== "call_synth_01") {
        return `toolCalls[0].id: expected "call_synth_01", got ${JSON.stringify(calls[0]?.id)}`;
      }
      if (calls[0]?.name !== "answer") {
        return `toolCalls[0].name: expected "answer", got ${JSON.stringify(calls[0]?.name)}`;
      }
      if (calls[0]?.arguments !== EXPECTED_TEXT) {
        return `toolCalls[0].arguments: expected ${EXPECTED_TEXT}, got ${JSON.stringify(calls[0]?.arguments)}`;
      }
      if (result?.content !== null) {
        return `content: expected null, got ${JSON.stringify(result?.content)}`;
      }
      return null;
    }
    case "REFUSAL": {
      // Unlike the Vercel adapter (which throws), litellm returns the
      // refusal as a normal completion: content null, refusal set.
      if (result?.refusal !== "I can't help with that.") {
        return `refusal: expected "I can't help with that.", got ${JSON.stringify(result?.refusal)}`;
      }
      if (result?.content !== null) {
        return `content: expected null, got ${JSON.stringify(result?.content)}`;
      }
      if (result?.finishReason !== "stop") {
        return `finishReason: expected "stop", got ${JSON.stringify(result?.finishReason)}`;
      }
      if (error !== undefined) {
        return `normalizedError: expected none, got ${JSON.stringify(error)}`;
      }
      return null;
    }
    case "INCOMPLETE": {
      if (result?.finishReason !== "length") {
        return `finishReason: expected "length", got ${JSON.stringify(result?.finishReason)}`;
      }
      if (result?.content !== '{"answer":"ye') {
        return `content: expected truncated '{"answer":"ye', got ${JSON.stringify(result?.content)}`;
      }
      return null;
    }
    case "EXPLICIT_UNSUPPORTED": {
      if (observation.responseStatus !== 400) {
        return `responseStatus: expected 400, got ${observation.responseStatus}`;
      }
      if (error?.category !== "EXPLICIT_UNSUPPORTED") {
        return `normalizedError.category: expected "EXPLICIT_UNSUPPORTED", got ${JSON.stringify(error?.category)}`;
      }
      if (error?.code !== "400") {
        return `normalizedError.code: expected "400", got ${JSON.stringify(error?.code)}`;
      }
      if (error?.messageClass !== "BadRequestError") {
        return `normalizedError.messageClass: expected "BadRequestError", got ${JSON.stringify(error?.messageClass)}`;
      }
      if (result !== undefined) {
        return `normalizedResult: expected none, got ${JSON.stringify(result)}`;
      }
      return null;
    }
    default:
      return `response class ${fixture.expected.responseClass} has no T006 check`;
  }
}

describe("litellm-zai adapter — frozen fixtures via the real SDK", () => {
  let mock: MockProvider;
  let fixtures: ContractFixture[];
  let golden: GoldenFile;
  /** Synthetic response the mock serves for the currently running fixture. */
  let currentResponse: { status: number; body: Record<string, unknown> } | null =
    null;
  const verdicts: FixtureVerdict[] = [];

  beforeAll(async () => {
    const loaded = loadCleanFixtures(FIXTURES_DIR);
    expect(loaded.failures).toEqual([]);
    fixtures = loaded.fixtures
      .filter((fixture) => fixture.adapter_id === "litellm-zai")
      .sort((a, b) => a.fixture_id.localeCompare(b.fixture_id));
    expect(fixtures).toHaveLength(10);
    const loadedGolden = loadGoldenFile(GOLDEN_PATH);
    expect(loadedGolden.result.ok).toBe(true);
    golden = loadedGolden.golden;
    expect(golden.sdk.name).toBe("litellm");
    expect(golden.sdk.version).toBe(readLitellmSdkVersion());

    mock = await createMockProvider({
      respond: () => currentResponse,
    });
  });

  afterAll(async () => {
    // Deterministic evidence: wire observations only, no timestamps,
    // no credential headers (the observation holds allowlisted ones).
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    writeFileSync(
      EVIDENCE_PATH,
      `${JSON.stringify(
        {
          schema_version: "provider-contract.t006-captures/v1",
          adapter_id: ADAPTER_ID,
          sdk: {
            name: SDK_NAME,
            version: readLitellmSdkVersion(),
          },
          model_profile: "zai/glm-5.3",
          adr001_resolution: "NATIVE_PASSTHROUGH",
          verdicts: verdicts.map((verdict) => ({
            fixture_id: verdict.fixtureId,
            mode: verdict.mode,
            response_class: verdict.responseClass,
            expected_verdict: verdict.expectedVerdict,
            verdict: verdict.verdict,
            assertion_failures: verdict.assertionFailures,
            golden_match: verdict.goldenMatch,
            response_check: verdict.responseCheck,
            wire: verdict.observation,
          })),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    await mock.close();
  });

  it("loads exactly the 10 frozen litellm-zai fixtures, all with golden contracts", () => {
    expect(fixtures.map((f) => f.fixture_id).sort()).toEqual(
      Object.keys(golden.contracts).sort(),
    );
    for (const fixture of fixtures) {
      expect(golden.contracts[fixture.fixture_id]).not.toBeNull();
      expect(
        golden.syntheticResponses[fixture.syntheticResponseId],
      ).toBeDefined();
    }
  });

  it("runner identity matches the frozen contract (plan §4.1)", () => {
    const runner = createLitellmAdapterRunner(
      () => mock.requests[mock.requests.length - 1],
    );
    expect(runner.adapterId).toBe("litellm-zai");
    expect(runner.sdkName).toBe("litellm");
    expect(runner.sdkVersion).toBe("1.112.1");
    expect(runner.sdkVersion).toBe(golden.sdk.version);
    expect(readLitellmSdkVersion()).toBe("1.112.1");
  });

  // One test per fixture, created after the fixtures are loaded.
  // (Vitest runs `it` registrations at collection time, so the fixture
  // list is read synchronously here from disk instead of beforeAll.)
  const diskFixtures = loadCleanFixtures(FIXTURES_DIR).fixtures
    .filter((fixture) => fixture.adapter_id === "litellm-zai")
    .sort((a, b) => a.fixture_id.localeCompare(b.fixture_id));
  const diskGolden = loadGoldenFile(GOLDEN_PATH).golden;

  for (const fixture of diskFixtures) {
    it(
      `fixture ${fixture.fixture_id} (${fixture.mode} / ${fixture.expected.responseClass})`,
      { timeout: 180_000 },
      async () => {
        const contract = diskGolden.contracts[fixture.fixture_id];
        if (contract === undefined || contract === null) {
          throw new Error(
            `missing golden contract for ${fixture.fixture_id}`,
          );
        }
        const synthetic =
          diskGolden.syntheticResponses[fixture.syntheticResponseId];
        if (synthetic === undefined) {
          throw new Error(
            `missing synthetic response ${fixture.syntheticResponseId}`,
          );
        }

        const requestsBefore = mock.requests.length;
        currentResponse = {
          status: synthetic.status,
          body: synthetic.body,
        };
        const observation = await runLitellmAdapter(
          fixture,
          mock.baseUrl,
          () => mock.requests[mock.requests.length - 1],
        );
        currentResponse = null;

        // Exactly one loopback request per run (retries disabled).
        expect(mock.requests.length - requestsBefore).toBe(1);
        const captured = mock.requests[mock.requests.length - 1];
        expect(captured).toBeDefined();
        expect(captured?.method).toBe(observation.method);
        expect(captured?.path).toBe(observation.path);
        expect(deepEqual(captured?.body, observation.requestBody)).toBe(true);
        // The mock only listens on 127.0.0.1, so a captured request is a
        // loopback request by construction; the adapter never saw any
        // other host.
        expect(mock.baseUrl.startsWith("http://127.0.0.1:")).toBe(true);
        // No credential may leak into the observation or the capture.
        expect(JSON.stringify(observation)).not.toContain(FAKE_API_KEY);
        expect(JSON.stringify(captured?.body)).not.toContain(FAKE_API_KEY);

        // 1. Fixture request assertions against the captured wire request.
        const assertionFailures = evaluateRequestAssertions(
          observation,
          fixture.expected.requestAssertions,
        );

        // 2. Full golden contract: method / path / allowlisted headers /
        //    whole request body (key order ignored, array order kept).
        let goldenMatch = true;
        const goldenFailures: string[] = [];
        if (observation.method !== contract.method) {
          goldenMatch = false;
          goldenFailures.push(
            `method: expected ${contract.method}, got ${observation.method}`,
          );
        }
        if (observation.path !== contract.path) {
          goldenMatch = false;
          goldenFailures.push(
            `path: expected ${contract.path}, got ${observation.path}`,
          );
        }
        for (const [name, value] of Object.entries(contract.headers ?? {})) {
          if (observation.headers[name] !== value) {
            goldenMatch = false;
            goldenFailures.push(
              `header ${name}: expected ${JSON.stringify(value)}, got ${JSON.stringify(observation.headers[name])}`,
            );
          }
        }
        for (const name of contract.absentHeaders ?? []) {
          if (name in observation.headers) {
            goldenMatch = false;
            goldenFailures.push(`header ${name}: expected absent`);
          }
        }
        if (!deepEqual(observation.requestBody, contract.body)) {
          goldenMatch = false;
          goldenFailures.push(
            `body differs from golden contract for ${fixture.fixture_id}`,
          );
        }

        // 3. SDK-parsed response against the expected response class.
        const responseCheck = checkResponseClass(fixture, observation);

        // The mock's served response must be the one the observation saw.
        if (fixture.expected.responseClass === "EXPLICIT_UNSUPPORTED") {
          expect(deepEqual(observation.responseBody, synthetic.body)).toBe(
            true,
          );
        } else {
          expect(observation.responseStatus).toBe(200);
        }

        const verdict: FixtureVerdict = {
          fixtureId: fixture.fixture_id,
          mode: fixture.mode,
          responseClass: fixture.expected.responseClass,
          expectedVerdict: fixture.expected.expectedVerdict,
          verdict:
            assertionFailures.length === 0 &&
            goldenMatch &&
            responseCheck === null
              ? "PASS"
              : "FAIL",
          assertionFailures: [...assertionFailures, ...goldenFailures],
          goldenMatch,
          responseCheck,
          observation,
        };
        verdicts.push(verdict);

        expect(
          verdict.assertionFailures,
          `fixture ${fixture.fixture_id} failures`,
        ).toEqual([]);
        expect(verdict.goldenMatch).toBe(true);
        expect(verdict.responseCheck).toBeNull();
        expect(verdict.verdict).toBe("PASS");
        expect(fixture.expected.expectedVerdict).toBe("PASS");
      },
    );
  }

  it(
    "json_schema is NOT silently dropped (ADR-001 / ADR-008)",
    { timeout: 180_000 },
    async () => {
      // BASIC-01 carries a json_schema intent; the pinned litellm
      // forwards response_format verbatim (NATIVE_PASSTHROUGH). A
      // silent drop (the LiteLLM #37720 failure class) would show up
      // here as a missing response_format key — the test fails loudly
      // instead of passing a dropped parameter.
      const fixture = diskFixtures.find(
        (f) => f.fixture_id === "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
      );
      expect(fixture).toBeDefined();
      expect(fixture?.intent.strict).toBe(true);
      const synthetic =
        diskGolden.syntheticResponses[
          (fixture as ContractFixture).syntheticResponseId
        ];
      if (synthetic === undefined) {
        throw new Error(
          `missing synthetic response for ${fixture?.fixture_id}`,
        );
      }
      const requestsBefore = mock.requests.length;
      currentResponse = { status: synthetic.status, body: synthetic.body };
      const observation = await runLitellmAdapter(
        fixture as ContractFixture,
        mock.baseUrl,
        () => mock.requests[mock.requests.length - 1],
      );
      currentResponse = null;
      expect(mock.requests.length - requestsBefore).toBe(1);
      const body = observation.requestBody as Record<string, unknown>;
      expect(body["response_format"]).toBeDefined();
      expect(
        (body["response_format"] as Record<string, unknown>)["type"],
      ).toBe("json_schema");
      expect(
        (
          (body["response_format"] as Record<string, unknown>)[
            "json_schema"
          ] as Record<string, unknown>
        )["name"],
      ).toBe("answer");
      expect(
        (
          (body["response_format"] as Record<string, unknown>)[
            "json_schema"
          ] as Record<string, unknown>
        )["strict"],
      ).toBe(true);
    },
  );

  it(
    "strict:false is forwarded verbatim (not dropped, not flipped)",
    { timeout: 180_000 },
    async () => {
      const fixture = diskFixtures.find(
        (f) => f.fixture_id === "LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01",
      ) as ContractFixture;
      const synthetic =
        diskGolden.syntheticResponses[fixture.syntheticResponseId];
      if (synthetic === undefined) {
        throw new Error("missing synthetic response for strict-false fixture");
      }
      currentResponse = { status: synthetic.status, body: synthetic.body };
      const observation = await runLitellmAdapter(
        fixture,
        mock.baseUrl,
        () => mock.requests[mock.requests.length - 1],
      );
      currentResponse = null;
      const body = observation.requestBody as Record<string, unknown>;
      expect(
        (
          (body["response_format"] as Record<string, unknown>)[
            "json_schema"
          ] as Record<string, unknown>
        )["strict"],
      ).toBe(false);
    },
  );

  it(
    "unreachable endpoint surfaces as a harness error, never as success",
    { timeout: 180_000 },
    async () => {
      const fixture = diskFixtures.find(
        (f) => f.fixture_id === "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
      ) as ContractFixture;
      const before = mock.requests.length;
      await expect(
        runLitellmAdapter(fixture, "http://127.0.0.1:1", () => undefined),
      ).rejects.toThrow(/harness error/i);
      // No request reached the mock (the endpoint was dead).
      expect(mock.requests.length).toBe(before);
    },
  );

  it("verdict roll-up: 10 PASS (evidence file check)", () => {
    expect(verdicts).toHaveLength(10);
    expect(verdicts.filter((v) => v.verdict === "PASS")).toHaveLength(10);
    expect(verdicts.every((v) => v.verdict !== "FAIL")).toBe(true);
  });
});
```
END FILE: 04_source/src/adapters/litellm/litellm-adapter.test.ts

## 04_source/src/adapters/litellm/README.md

- SHA-256: `c5f126231d6d77dab1c5e26ae0b296ba12cec4d8cc7d7e2839faf8a80a9c7f5d`
- Bytes: 3555

START FILE: 04_source/src/adapters/litellm/README.md
```markdown
# LiteLLM Z.AI adapter (T006)

Node-side driver for the isolated Python runner
(`adapters/litellm-python/runner.py`), which drives the real `litellm`
1.112.1 `completion()` public API via public `api_base` against the
loopback Mock Provider.

## Mapping (intent -> litellm call)

| Mode | Wire shape |
|---|---|
| `json_schema` | `response_format: {type: "json_schema", json_schema: {name, strict, schema}}`, name verbatim from `intent.schemaName` |
| `json_object` | `response_format: {type: "json_object"}` |
| `json_tool` | one function tool named after `intent.schemaName` (`parameters` = intent schema, description `"Return the answer as JSON."`), forced via `tool_choice: {type: "function", function: {name}}`; no `response_format` |

## Determined answers

- **ADR-001 / ADR-008 — NATIVE_PASSTHROUGH.** Pinned litellm 1.112.1
  forwards `response_format: json_schema` verbatim for `zai/glm-5.3`
  (name, strict, schema all intact; `strict:true` and `strict:false`
  both forward). No tool fallback, no local rejection, no silent drop.
  The HTTP 400 explicit-unsupported outcome is a *provider* error:
  the mock returns 400 with `code: "unsupported_response_format"`
  and litellm raises `BadRequestError` (`ZaiException`, status 400),
  which the runner normalises to `EXPLICIT_UNSUPPORTED`.
- **ADR-009 — NESTED oracle name.** The frozen oracle said
  `response_format.json_schema.name` `"answer"` while the intent
  declares `schemaName: "contact_summary"` (copied from BASIC-01,
  same class as ADR-004). Litellm forwards the name verbatim, so the
  fixture assertion and golden contract body were corrected to
  `"contact_summary"` via ADR.
- **Refusal / incomplete are normal completions** for litellm (unlike
  the Vercel adapter, which throws): refusal arrives as
  `content: null, refusal: "I can't help with that."`,
  `finish_reason: "stop"`; truncation as `finish_reason: "length"`
  with truncated content. Both are recorded in `normalizedResult`,
  not as errors.
- **Transport failures are harness errors, not provider errors.**
  Litellm synthesises a fake `<Response [500]>` (request URL
  `https://api.openai.com/v1`, empty body) for connection failures,
  so the runner recognises a provider outcome only when the attached
  response's request URL starts with the loopback endpoint; anything
  else exits non-zero as `HARNESS_ERROR`.
- **Stdout discipline.** Litellm prints a "Give Feedback / Get Help"
  banner to stdout when a call raises. The runner redirects its own
  stdout to a throwaway buffer for the duration of the
  `litellm.completion()` call so stdout carries exactly one JSONL
  line per input line. This touches no litellm code.
- **`num_retries=0`** (public `litellm.completion` parameter) so one
  fixture run is exactly one wire request.

## Files

- `litellm-adapter.ts` — Node driver: spawns the venv Python runner
  (JSONL), merges the mock's real wire capture with the runner's
  parsed result into a `WireObservation`.
- `litellm-adapter.test.ts` — `npm run test:adapter:litellm` (16
  tests: 10 fixture verdicts + identity + ADR-001 drop check +
  strict:false check + harness-error check + roll-up).
- `adapters/litellm-python/runner.py` — the Python runner (plan §4.4).
- `adapters/litellm-python/tests/test_runner.py` — Python tests
  (17 tests: 10 fixture verdicts + ADR-001 + json_tool shape +
  4 harness-error tests + roll-up).
- `07_evidence/t006/` — `litellm-adapter-captures.json` (Node
  observations), `litellm-runner-captures.json` (Python observations),
  `T006_REPORT.md`.
```
END FILE: 04_source/src/adapters/litellm/README.md

## 04_source/adapters/litellm-python/runner.py

- SHA-256: `76d9b269592fa78588b5699da661a592d9d09653e4ad42c1015c7f63e2b9bdb6`
- Bytes: 20982

START FILE: 04_source/adapters/litellm-python/runner.py
```python
"""P040 ProviderContract — LiteLLM Python runner (T006).

Drives the REAL ``litellm.completion()`` public API (pinned litellm
1.112.1, Python 3.12.3) via the public ``api_base`` pointing at the local
Mock Provider on 127.0.0.1. No private monkeypatch, no unpublished
internal LiteLLM API, no real model, no real key (only the fixed fake key
from the input line), loopback only.

JSONL protocol (IMPLEMENTATION_PLAN.md §4.4): one input line on stdin,
one output line on stdout.

Input line::

    {
      "fixture": { ...ContractFixture... },   // adapter "litellm-zai"
      "endpoint": "http://127.0.0.1:PORT",   // loopback Mock Provider
      "api_key": "sk-fake-..."               // fake key only, never echoed
    }

Output line — success or provider outcome (exit 0)::

    {
      "adapter_id": "litellm-zai",
      "fixture_id": "LITELLM-ZAI-...",
      "sdk_name": "litellm",
      "sdk_version": "1.112.1",
      "response_status": 200,               // HTTP status when the SDK
                                             // exposes one (400 on a
                                             // provider error raised
                                             // by litellm); OMITTED on
                                             // the success path — the
                                             // SDK success response
                                             // carries no status (T013/
                                             // F-12: probed, none
                                             // exposed), so the runner
                                             // never fabricates 200 and
                                             // the Node driver takes the
                                             // status from its mock
                                             // capture instead
      "response_body": { ... },             // SDK-parsed response
                                             // envelope (or the error
                                             // envelope on failure)
      "normalized_result": {
        "content": ..., "refusal": ...,
        "finish_reason": ..., "tool_calls": [...] | null
      } | null,
      "normalized_error": null | {
        "category": "EXPLICIT_UNSUPPORTED" | "PROVIDER_ERROR",
        "code": "400",                       // HTTP status as a string
        "message_class": "BadRequestError"   // litellm exception name
      },
      "error": null
    }

Output line — harness failure (exit 1)::

    {
      "kind": "HARNESS_ERROR",
      "adapter_id": "litellm-zai",
      "fixture_id": "..." | null,
      "error": {"type": "...", "message": "..."}
    }

Exit-code contract: a *provider* outcome — including the synthetic HTTP
400 that pins the EXPLICIT_UNSUPPORTED resolution — is a fixture outcome,
not a harness failure, so it exits 0 with ``normalized_error`` set (the
same rule as the T004/T005 Node adapters, which return an observation
with ``normalizedError`` instead of throwing on an SDK API error). A
provider outcome is recognised only by a real HTTP response from the
loopback mock (the attached response's request URL starts with the
endpoint); litellm synthesises a fake 500 response for transport
failures, so status alone is not enough — see ``_run_one``. A
*harness* failure — bad input JSON, a non-loopback endpoint, an
unreachable endpoint, a transport failure — emits a structured
``HARNESS_ERROR`` line and exits non-zero; the error is never swallowed
into a success observation.

Mapping (intent -> litellm call, PROJECT_BOOK.md §6.1):
- ``json_schema`` -> ``response_format: {type: "json_schema",
  json_schema: {name, strict, schema}}`` with ``name`` taken verbatim
  from ``intent.schemaName``. ADR-001 determination (T006 probe,
  loopback capture): pinned litellm 1.112.1 forwards this intact —
  NATIVE_PASSTHROUGH. No drop, no tool fallback, no local rejection.
- ``json_object`` -> ``response_format: {type: "json_object"}``.
- ``json_tool`` -> one function tool named after ``intent.schemaName``
  with ``parameters`` = the intent schema, forced via ``tool_choice``
  ``{type: "function", function: {name}}``. No ``response_format`` is
  sent on this path. The frozen fixture intent carries no ``description``
  field, so the tool description is the fixed synthetic string
  "Return the answer as JSON." (the golden contract predicts exactly
  this string; see DECISIONS.md D6 / D9 — the same rule as T004).

``num_retries=0`` (a public ``litellm.completion`` parameter) so one
fixture run produces exactly one wire request: the golden contract
models one request per fixture, and a retried Provider Error would
otherwise multiply the capture. This is call configuration, not a
monkeypatch.

Stdout discipline: litellm prints a "Give Feedback / Get Help" banner
to stdout when a call raises (observed on the HTTP 400 path). The JSONL
protocol requires stdout to carry exactly one JSON line per input line,
so the ``litellm.completion()`` call runs with the runner's own stdout
redirected to a throwaway buffer for the duration of the call (see
``_run_one``); the buffer is discarded and only the protocol JSON line
is ever printed. This touches no litellm code.

Environment handling (plain configuration, set BEFORE importing litellm):
- ``LITELLM_LOCAL_MODEL_COST_MAP=true`` so litellm never attempts its
  remote model-cost-map fetch (T001 finding — otherwise runtime egress);
- proxy variables are removed and ``NO_PROXY``/``no_proxy`` are set to
  loopback-only WITHOUT brackets: httpx 0.29.0 cannot parse bracketed IPv6
  entries such as ``[::1]`` in this VM's ``no_proxy`` and fails every
  ``httpx.Client()`` construction with ``Invalid port: ':1]'``. The
  runner therefore has no egress route at all.
"""

from __future__ import annotations

import json
import os
import sys

# --- environment sanitisation: MUST run before `import litellm` -----------
os.environ["LITELLM_LOCAL_MODEL_COST_MAP"] = "true"
for _var in (
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "http_proxy",
    "https_proxy",
    "ALL_PROXY",
    "all_proxy",
):
    os.environ.pop(_var, None)
os.environ["NO_PROXY"] = "localhost,127.0.0.1,::1"
os.environ["no_proxy"] = "localhost,127.0.0.1,::1"

import contextlib
import importlib.metadata  # noqa: E402
import io  # noqa: E402

ADAPTER_ID = "litellm-zai"
SDK_NAME = "litellm"

# Frozen synthetic prompt (PROJECT_BOOK.md §6.2 / core types.ts):
# every adapter run uses exactly this prompt for fixture calls.
SYNTHETIC_USER_PROMPT = "Answer with JSON."

# Fixed synthetic tool description (D6 / D9): the frozen fixture intent
# carries no `description` field, so every `json_tool` call uses this
# string — exactly the value the frozen golden contract predicts.
DEFAULT_TOOL_DESCRIPTION = "Return the answer as JSON."

from urllib.parse import urlparse

_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "localhost"})


def litellm_version() -> str:
    # litellm.__version__ does not exist in 1.112.1 (T001 finding).
    return importlib.metadata.version("litellm")


def _is_loopback(endpoint: str) -> bool:
    """True iff the endpoint's host is exactly a loopback host.

    T013/F-07: the old check was a substring match (``any(marker in
    endpoint ...)``), so ``http://127.0.0.1.evil.com`` passed as
    loopback. Parse the URL and compare the hostname exactly against
    the loopback set (the same shape ``verify-s0.ts`` ``isLoopbackUrl``
    already uses on the Node side).
    """
    try:
        host = urlparse(endpoint).hostname
    except ValueError:
        return False
    return host is not None and host.lower() in _LOOPBACK_HOSTS


def _sdk_response_status(response: object) -> int | None:
    """Best-effort read of the real HTTP status from an SDK response.

    T013/F-12: pinned litellm 1.112.1's success ``ModelResponse``
    exposes no HTTP status — no ``status_code`` attribute, no
    ``response`` attribute, and ``model_dump()`` / ``_hidden_params``
    carry no status (verified by a live probe against a mock serving
    HTTP 201, 2026-12-04: the probe's 201 was invisible to the SDK
    object). The runner therefore reports a status only when the SDK
    actually gives one (a future litellm may expose ``status_code``);
    otherwise it reports none and the Node driver takes the status
    from its own mock capture (which it already cross-checks when a
    status IS present). A fabricated 200 is never emitted.
    """
    status = getattr(response, "status_code", None)
    if isinstance(status, int):
        return status
    try:
        dumped = response.model_dump()  # type: ignore[attr-defined]
    except Exception:  # noqa: BLE001 - fall through to hidden params
        dumped = None
    if isinstance(dumped, dict):
        status = dumped.get("status_code", dumped.get("status"))
        if isinstance(status, int):
            return status
    hidden = getattr(response, "_hidden_params", None)
    if isinstance(hidden, dict):
        raw = hidden.get("response") or hidden.get("raw_response")
        raw_status = getattr(raw, "status_code", None)
        if isinstance(raw_status, int):
            return raw_status
    return None


def _has_real_http_response(exc: BaseException, endpoint: str) -> bool:
    """True iff the exception carries a real HTTP response from our mock.

    litellm synthesises a fake ``<Response [500]>`` for transport
    failures (request URL ``https://api.openai.com/v1``, empty body);
    a genuine provider response was requested at ``endpoint``.
    """
    raw_response = getattr(exc, "response", None)
    if raw_response is None:
        return False
    request = getattr(raw_response, "request", None)
    url = getattr(request, "url", None)
    if url is None:
        return False
    return str(url).startswith(endpoint)


def _harness_error(fixture_id: str | None, exc: BaseException) -> dict:
    return {
        "kind": "HARNESS_ERROR",
        "adapter_id": ADAPTER_ID,
        "fixture_id": fixture_id,
        "error": {
            "type": type(exc).__name__,
            "message": str(exc)[:500],
        },
    }


def _emit(payload: dict) -> None:
    # The fake API key must never appear on stdout.
    print(json.dumps(payload), flush=True)


def _validate_request(request: dict) -> tuple[dict, str, str]:
    """Validate one input line; return (fixture, endpoint, api_key).

    Raises ValueError on anything malformed. No litellm import and no
    network activity happens before this passes.
    """
    if not isinstance(request, dict):
        raise ValueError("input line must be a JSON object")
    fixture = request.get("fixture")
    if not isinstance(fixture, dict):
        raise ValueError("input line must carry a 'fixture' object")
    if fixture.get("adapter_id") != ADAPTER_ID:
        raise ValueError(
            f"fixture adapter_id must be {ADAPTER_ID!r} "
            f"(got {fixture.get('adapter_id')!r})"
        )
    if fixture.get("mode") not in ("json_schema", "json_object", "json_tool"):
        raise ValueError(
            f"fixture mode must be json_schema | json_object | json_tool "
            f"(got {fixture.get('mode')!r})"
        )
    if not isinstance(fixture.get("model_profile"), str) or not fixture["model_profile"]:
        raise ValueError("fixture must carry a non-empty 'model_profile'")
    endpoint = request.get("endpoint")
    if not isinstance(endpoint, str) or not endpoint:
        raise ValueError("input line must carry a non-empty 'endpoint'")
    if not _is_loopback(endpoint):
        raise ValueError(f"refusing non-loopback endpoint: {endpoint!r}")
    api_key = request.get("api_key")
    if not isinstance(api_key, str) or not api_key:
        raise ValueError("input line must carry a non-empty 'api_key'")
    return fixture, endpoint, api_key


def _build_kwargs(fixture: dict) -> dict:
    """Intent -> litellm.completion() kwargs (no transport, no secrets)."""
    intent = fixture.get("intent") or {}
    mode = fixture["mode"]
    schema_name = intent.get("schemaName") or "answer"
    if mode == "json_schema":
        if intent.get("schema") is None:
            raise ValueError(
                f"fixture {fixture.get('fixture_id')}: json_schema mode "
                "requires intent.schema"
            )
        return {
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": schema_name,
                    "strict": intent.get("strict"),
                    "schema": intent["schema"],
                },
            },
        }
    if mode == "json_object":
        return {"response_format": {"type": "json_object"}}
    # json_tool: forced function call carrying the intent schema.
    if intent.get("schema") is None:
        raise ValueError(
            f"fixture {fixture.get('fixture_id')}: json_tool mode "
            "requires intent.schema"
        )
    return {
        "tools": [
            {
                "type": "function",
                "function": {
                    "name": schema_name,
                    "description": DEFAULT_TOOL_DESCRIPTION,
                    "parameters": intent["schema"],
                },
            }
        ],
        "tool_choice": {
            "type": "function",
            "function": {"name": schema_name},
        },
    }


def _normalise_tool_calls(message: object) -> list[dict] | None:
    calls = getattr(message, "tool_calls", None)
    if not calls:
        return None
    normalised: list[dict] = []
    for call in calls:
        function = getattr(call, "function", None)
        normalised.append(
            {
                "id": getattr(call, "id", None),
                "name": getattr(function, "name", None),
                "arguments": getattr(function, "arguments", None),
            }
        )
    return normalised


def _run_one(request: dict) -> tuple[dict, int]:
    """Run one validated input line. Returns (output payload, exit code).

    Exit 0 covers success AND provider outcomes (normalised into the
    observation). Exit 1 covers harness failures only.
    """
    fixture, endpoint, api_key = _validate_request(request)
    fixture_id = str(fixture.get("fixture_id") or "")
    kwargs = _build_kwargs(fixture)

    import litellm  # noqa: E402  (lazy: only after input validation)

    try:
        # litellm prints a "Give Feedback / Get Help" banner to *stdout*
        # when a call raises (observed on the 400 path). The JSONL
        # protocol requires stdout to carry exactly one JSON line per
        # input line, so the SDK call runs with our own process stdout
        # redirected to a buffer for the duration of the call; the
        # buffer is discarded and our JSON line is printed afterwards.
        # This redirects our own stdout around the call — it does not
        # patch, wrap or modify any litellm code or function.
        with contextlib.redirect_stdout(io.StringIO()):
            response = litellm.completion(
                model=str(fixture["model_profile"]),
                messages=[{"role": "user", "content": SYNTHETIC_USER_PROMPT}],
                api_base=endpoint,
                api_key=api_key,
                num_retries=0,
                **kwargs,
            )
    except Exception as exc:  # noqa: BLE001 - runner must classify, not crash
        # A litellm exception carrying an HTTP status is a *provider*
        # outcome ONLY when it carries a real HTTP response from our
        # loopback mock: litellm synthesises a fake
        # ``<Response [500]>`` (request URL
        # ``https://api.openai.com/v1``, empty body) for transport
        # failures such as connection refused, and that fake response
        # also carries ``status_code`` 500 — so status alone cannot
        # discriminate. The discriminator is the attached response's
        # request URL: a real mock response was requested at our
        # endpoint, a synthesised one was not. A transport failure
        # (connection refused, timeout, client-side validation) is a
        # harness failure: structured HARNESS_ERROR + non-zero exit.
        # The EXPLICIT_UNSUPPORTED resolution is a 400 whose message /
        # code says the response_format is not supported (LiteLLM
        # #37720 class); any other real HTTP error is a generic
        # PROVIDER_ERROR.
        status = getattr(exc, "status_code", None)
        if isinstance(status, int) and _has_real_http_response(exc, endpoint):
            message = str(exc)
            code = getattr(exc, "code", None)
            if status == 400 and (
                "not supported" in message.lower()
                or code == "unsupported_response_format"
            ):
                category = "EXPLICIT_UNSUPPORTED"
            else:
                category = "PROVIDER_ERROR"
            response_body: object = {"error": getattr(exc, "body", None)}
            raw_response = getattr(exc, "response", None)
            try:
                parsed = raw_response.json() if raw_response is not None else None
            except Exception:  # noqa: BLE001 - fall back to the body
                parsed = None
            if isinstance(parsed, dict):
                response_body = parsed
            return (
                {
                    "adapter_id": ADAPTER_ID,
                    "fixture_id": fixture_id,
                    "sdk_name": SDK_NAME,
                    "sdk_version": litellm_version(),
                    "response_status": status,
                    "response_body": response_body,
                    "normalized_result": None,
                    "normalized_error": {
                        "category": category,
                        "code": str(status),
                        "message_class": type(exc).__name__,
                    },
                    "error": None,
                },
                0,
            )
        return (_harness_error(fixture_id, exc), 1)

    choice = response.choices[0]
    message = choice.message
    try:
        response_body = response.model_dump()
    except Exception:  # noqa: BLE001 - attribute access is the fallback
        response_body = {
            "id": getattr(response, "id", None),
            "object": getattr(response, "object", None),
            "model": getattr(response, "model", None),
            "choices": [
                {
                    "message": {
                        "role": getattr(message, "role", None),
                        "content": getattr(message, "content", None),
                    },
                    "finish_reason": getattr(choice, "finish_reason", None),
                }
            ],
        }
    # T013/F-12: the SDK success response carries no HTTP status
    # (see _sdk_response_status — probed: none exposed), so the
    # runner reports one only when the SDK actually gives it. When
    # absent the key is omitted entirely (not fabricated as 200): the
    # Node driver takes the status from its own mock capture and
    # cross-checks a present value against it.
    success_payload: dict = {
        "adapter_id": ADAPTER_ID,
        "fixture_id": fixture_id,
        "sdk_name": SDK_NAME,
        "sdk_version": litellm_version(),
        "response_body": response_body,
        "normalized_result": {
            "content": getattr(message, "content", None),
            "refusal": getattr(message, "refusal", None),
            "finish_reason": getattr(choice, "finish_reason", None),
            "tool_calls": _normalise_tool_calls(message),
        },
        "normalized_error": None,
        "error": None,
    }
    sdk_status = _sdk_response_status(response)
    if sdk_status is not None:
        success_payload["response_status"] = sdk_status
    return (
        success_payload,
        0,
    )


def main() -> int:
    lines = sys.stdin.read().splitlines()
    if not lines or all(not line.strip() for line in lines):
        _emit(_harness_error(None, ValueError("empty stdin")))
        return 1
    exit_code = 0
    for line in lines:
        if not line.strip():
            continue
        try:
            request = json.loads(line)
        except json.JSONDecodeError as exc:
            _emit(_harness_error(None, ValueError(f"invalid JSON input: {exc}")))
            exit_code = 1
            continue
        fixture_id = None
        if isinstance(request, dict) and isinstance(request.get("fixture"), dict):
            fixture_id = request["fixture"].get("fixture_id")
        try:
            payload, code = _run_one(request)
        except Exception as exc:  # noqa: BLE001 - runner must report, not crash
            payload, code = _harness_error(
                fixture_id if isinstance(fixture_id, str) else None, exc
            ), 1
        _emit(payload)
        if code != 0:
            exit_code = 1
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
```
END FILE: 04_source/adapters/litellm-python/runner.py

## 04_source/adapters/litellm-python/s0_runner.py

- SHA-256: `40528323165e1e7b1a8d58951378ccf05c2e175677f06889450d8b2f9fd57efc`
- Bytes: 4411

START FILE: 04_source/adapters/litellm-python/s0_runner.py
```python
"""P040 ProviderContract — LiteLLM S0 smoke runner (T002).

Minimal S0-only runner. The full LiteLLM adapter runner is T006's
``runner.py`` (complete since T006); this file proves the public
``api_base`` transport works and is kept separate so T006 owns
``runner.py`` outright.

Protocol (plan §4.4, S0 subset): read ONE JSON line on stdin
``{endpoint, model, api_key, response_format, messages}``, call the real
``litellm.completion()`` public API with ``api_base`` pointed at the local
Mock Provider, and print ONE JSON observation line on stdout.

Hard rules (PROJECT_BOOK.md §6.2, §12):
- loopback only (127.0.0.1 / ::1); never a real provider, never a real key
  (only the fixed fake key from the input);
- no private monkeypatch, no unpublished internal LiteLLM API;
- non-zero exit on harness failure — never swallow an error as success.

Environment handling (plain configuration, set BEFORE importing litellm):
- ``LITELLM_LOCAL_MODEL_COST_MAP=true`` so litellm never attempts its
  remote model-cost-map fetch (T001 finding — otherwise runtime egress);
- proxy variables are removed and ``NO_PROXY``/``no_proxy`` are set to
  loopback-only WITHOUT brackets: httpx 0.29.0 cannot parse bracketed IPv6
  entries such as ``[::1]`` in this VM's ``no_proxy`` and fails every
  ``httpx.Client()`` construction with ``Invalid port: ':1]'``. The
  runner therefore has no egress route at all.
"""

from __future__ import annotations

import json
import os
import sys

# --- environment sanitisation: MUST run before `import litellm` -----------
os.environ["LITELLM_LOCAL_MODEL_COST_MAP"] = "true"
for _var in (
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "http_proxy",
    "https_proxy",
    "ALL_PROXY",
    "all_proxy",
):
    os.environ.pop(_var, None)
os.environ["NO_PROXY"] = "localhost,127.0.0.1,::1"
os.environ["no_proxy"] = "localhost,127.0.0.1,::1"

import importlib.metadata  # noqa: E402

import litellm  # noqa: E402
from urllib.parse import urlparse  # noqa: E402

_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "localhost"})


def litellm_version() -> str:
    # litellm.__version__ does not exist in 1.112.1 (T001 finding).
    return importlib.metadata.version("litellm")


def run(request: dict) -> dict:
    endpoint = str(request["endpoint"])
    # T013/F-07: exact hostname match, not a substring check —
    # "127.0.0.1" in endpoint would also accept 127.0.0.1.evil.com.
    host = urlparse(endpoint).hostname
    if host is None or host.lower() not in _LOOPBACK_HOSTS:
        raise ValueError(f"refusing non-loopback endpoint: {endpoint!r}")
    response = litellm.completion(
        model=str(request["model"]),
        messages=request["messages"],
        api_base=endpoint,
        api_key=str(request["api_key"]),
        response_format=request.get("response_format"),
    )
    choice = response.choices[0]
    return {
        "adapter_id": "litellm-zai",
        "sdk_name": "litellm",
        "sdk_version": litellm_version(),
        "model": str(request["model"]),
        "parsed_content": choice.message.content,
        "finish_reason": choice.finish_reason,
        "error": None,
    }


def main() -> int:
    line = sys.stdin.readline()
    if not line.strip():
        print(
            json.dumps({"error": {"type": "HarnessError", "message": "empty stdin"}}),
            flush=True,
        )
        return 1
    try:
        request = json.loads(line)
    except json.JSONDecodeError as exc:
        print(
            json.dumps(
                {"error": {"type": "HarnessError", "message": f"invalid JSON input: {exc}"}}
            ),
            flush=True,
        )
        return 1
    try:
        observation = run(request)
    except Exception as exc:  # noqa: BLE001 - runner must report, not crash
        print(
            json.dumps(
                {
                    "adapter_id": "litellm-zai",
                    "sdk_name": "litellm",
                    "sdk_version": litellm_version(),
                    "model": str(request.get("model", "")),
                    "parsed_content": None,
                    "finish_reason": None,
                    "error": {"type": type(exc).__name__, "message": str(exc)[:500]},
                }
            ),
            flush=True,
        )
        return 1
    print(json.dumps(observation), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```
END FILE: 04_source/adapters/litellm-python/s0_runner.py

## 04_source/adapters/litellm-python/README.md

- SHA-256: `37661f950bddec60d3f244478f320bdcfd01460722e55cdc49e799b4316758ca`
- Bytes: 336

START FILE: 04_source/adapters/litellm-python/README.md
```markdown
# LiteLLM Python runner — P040 ProviderContract

Isolated Python runner for the `litellm-zai` adapter. Implemented in T006;
T001 only pins the LiteLLM version and the lock file.

```bash
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.lock
python runner.py   # T006: reads JSONL fixtures on stdin
```
```
END FILE: 04_source/adapters/litellm-python/README.md

## 04_source/adapters/litellm-python/pyproject.toml

- SHA-256: `1604953440eae1ab31de7672866c6438a52d64fcd2d9cb0e252f7cc1e84354bd`
- Bytes: 428

START FILE: 04_source/adapters/litellm-python/pyproject.toml
```toml
[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "provider-contract-litellm-runner"
version = "0.1.0"
description = "P040 ProviderContract — isolated LiteLLM Python runner (Z.AI adapter). Loopback-only; no real model, no real key."
license = { text = "MIT" }
requires-python = ">=3.12"
dependencies = [
    "litellm==1.112.1",
]

[tool.setuptools]
py-modules = ["runner"]
```
END FILE: 04_source/adapters/litellm-python/pyproject.toml

## 04_source/adapters/litellm-python/requirements.lock

- SHA-256: `5f345e05ca125d9fda4189a3cfc11f7ce70d75f0c0f95c179cb4ab6af8f8803b`
- Bytes: 1063

START FILE: 04_source/adapters/litellm-python/requirements.lock
```
aiohappyeyeballs==2.7.1
aiohttp==3.14.5
aiosignal==1.4.0
annotated-types==0.8.0
anyio==4.16.0
attrs==26.1.0
boto3==1.44.18
botocore==1.44.18
certifi==2026.11.20
charset-normalizer==3.5.3
click==8.5.1
fastuuid==0.14.0
filelock==4.3.2
frozenlist==1.8.0
fsspec==2026.9.0
h11==0.16.0
h2==4.4.1
hf-xet==1.8.0
hpack==4.2.0
httpcore==1.0.9
httpcore2==2.17.1
httpx==0.29.0
httpx2==2.17.1
huggingface_hub==2.5.0
hyperframe==6.1.0
idna==3.21
importlib_metadata==8.9.0
Jinja2==3.1.6
jiter==0.19.0
jmespath==1.1.0
jsonschema==4.26.0
jsonschema-specifications==2025.9.1
litellm==1.112.1
MarkupSafe==3.0.4
multidict==7.2.1
openai==3.63.0
packaging==26.4
propcache==0.5.4
pydantic==2.14.4
pydantic-settings==2.16.4
pydantic_core==2.50.5
python-dateutil==2.9.0.post0
python-dotenv==1.2.4
PyYAML==6.0.4
referencing==0.37.0
regex==2026.12.2
requests==2.34.2
rpds-py==2026.9.1
s3transfer==0.19.3
six==1.17.0
sniffio==1.3.1
tiktoken==0.14.0
tokenizers==0.23.3
tqdm==4.70.1
truststore==0.10.5
typing-inspection==0.4.5
typing_extensions==4.16.0
urllib3==2.8.0
yarl==1.25.1
zipp==4.1.2
```
END FILE: 04_source/adapters/litellm-python/requirements.lock

## 04_source/adapters/litellm-python/tests/test_runner.py

- SHA-256: `46f9ba5f692f6dd927cd330e18405e67f9f91fd57bb6641896b6381c06bbdd0d`
- Bytes: 26104

START FILE: 04_source/adapters/litellm-python/tests/test_runner.py
```python
"""P040 ProviderContract — LiteLLM adapter tests (T006).

``python3 -m pytest adapters/litellm-python/tests -q`` (run from 04_source/).

Each of the 10 frozen ``litellm-zai`` fixtures runs through the REAL
``litellm.completion()`` public API (pinned 1.112.1) via the full
``runner.py`` JSONL protocol, against a loopback-only Mock Provider that
serves the fixture's own synthetic response from the frozen golden file.
The tests run under the HOST ``python3`` (which has pytest but no
litellm) and drive the venv's Python (which has litellm 1.112.1) only as
a subprocess running ``runner.py``. No test in this module imports
litellm.

Each runnable run is judged three ways (same shape as the T004/T005
Node adapter tests):
  1. every fixture ``requestAssertions`` evaluated against the captured
     wire request (test-local evaluator — the canonical oracle lands in
     T008; this one only implements the assertion kinds the
     litellm-zai fixtures actually use);
  2. the full captured request body deep-compared against the frozen
     golden contract body, plus method / path / allowlisted headers;
  3. the runner's SDK-parsed result checked against the fixture's
     expected ``responseClass`` (structured text, tool arguments, JSON
     object text, refusal, incomplete, explicit-unsupported 400).

ADR-001 determination (see 00_control/DECISIONS.md ADR-008): pinned
litellm 1.112.1 is NATIVE_PASSTHROUGH for ``zai`` + ``json_schema`` —
``response_format`` is forwarded verbatim. A silent drop would fail
check 1 (``$.response_format.type`` missing) and check 2, i.e. a
CONTRACT_VIOLATION, never a pass. The boundary fixture pins the
EXPLICIT_UNSUPPORTED resolution: the mock returns HTTP 400 and the
runner must surface litellm's ``BadRequestError`` as
``normalized_error.category == "EXPLICIT_UNSUPPORTED"`` with code
``"400"``.

Fake key only: ``sk-fake-s0-providercontract``. No real model, no real key.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ADAPTER_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = ADAPTER_DIR.parents[2]
FIXTURES_DIR = PROJECT_ROOT / "05_tests" / "fixtures" / "clean"
GOLDEN_PATH = PROJECT_ROOT / "05_tests" / "golden" / "litellm-zai.json"
EVIDENCE_DIR = PROJECT_ROOT / "07_evidence" / "t006"
EVIDENCE_PATH = EVIDENCE_DIR / "litellm-runner-captures.json"
VENV_PYTHON = ADAPTER_DIR / ".venv" / "bin" / "python"
RUNNER = ADAPTER_DIR / "runner.py"

FAKE_API_KEY = "sk-fake-s0-providercontract"
MODEL = "zai/glm-5.3"
EXPECTED_TEXT = '{"answer":"yes"}'

# --- fixture / golden loading ---------------------------------------------

with open(GOLDEN_PATH, encoding="utf-8") as _f:
    GOLDEN = json.load(_f)

FIXTURES = []
for _path in sorted(FIXTURES_DIR.glob("litellm-zai-*.json")):
    with open(_path, encoding="utf-8") as _f:
        _fixture = json.load(_f)
    assert _fixture["adapter_id"] == "litellm-zai"
    FIXTURES.append(_fixture)
FIXTURES.sort(key=lambda f: f["fixture_id"])
assert len(FIXTURES) == 10, f"expected 10 litellm-zai fixtures, got {len(FIXTURES)}"

VERDICTS: list[dict] = []


# --- helpers ---------------------------------------------------------------

def sanitized_env() -> dict:
    """Runner env: no proxy route out, loopback-only no_proxy (unbracketed).

    Mirrors runner.py's own sanitisation. The VM's no_proxy contains
    bracketed IPv6 entries (``[::1]``) that httpx 0.29.0 cannot parse
    (``Invalid port: ':1]'`` on every Client() construction), so the
    subprocess must not inherit it.
    """
    env = dict(os.environ)
    for var in (
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "http_proxy",
        "https_proxy",
        "ALL_PROXY",
        "all_proxy",
    ):
        env.pop(var, None)
    env["NO_PROXY"] = "localhost,127.0.0.1,::1"
    env["no_proxy"] = "localhost,127.0.0.1,::1"
    env["LITELLM_LOCAL_MODEL_COST_MAP"] = "true"
    return env


def deep_equal(a, b) -> bool:
    if a is b:
        return True
    if type(a) is not type(b):
        # JSON booleans are Python bools; ints/floats stay distinct only
        # where the golden distinguishes them (it does not mix 1/"1").
        # int vs float (1 vs 1.0) is not a case in these fixtures.
        return False
    if isinstance(a, dict):
        if set(a) != set(b):
            return False
        return all(deep_equal(a[k], b[k]) for k in a)
    if isinstance(a, list):
        return len(a) == len(b) and all(
            deep_equal(x, y) for x, y in zip(a, b)
        )
    return a == b


_MISSING = object()


def lookup_path(value, path: str):
    current = value
    for part in path[2:].split("."):
        if not isinstance(current, dict) or part not in current:
            return _MISSING
        current = current[part]
    return current


def evaluate_request_assertions(observation: dict, assertions: list) -> list[str]:
    """Test-local evaluator (canonical oracle lands in T008)."""
    failures: list[str] = []
    for assertion in assertions:
        kind = assertion["kind"]
        if kind == "method-equals":
            if observation["method"] != assertion["value"]:
                failures.append(
                    f"method-equals: expected {assertion['value']!r}, "
                    f"got {observation['method']!r}"
                )
        elif kind == "path-equals":
            if observation["path"] != assertion["value"]:
                failures.append(
                    f"path-equals: expected {assertion['value']!r}, "
                    f"got {observation['path']!r}"
                )
        elif kind == "body-path-equals":
            actual = lookup_path(observation["request_body"], assertion["path"])
            if actual is _MISSING:
                failures.append(
                    f"body-path-equals {assertion['path']}: path is missing "
                    f"(expected {assertion['value']!r})"
                )
            elif actual != assertion["value"] or type(actual) is not type(
                assertion["value"]
            ):
                failures.append(
                    f"body-path-equals {assertion['path']}: expected "
                    f"{assertion['value']!r}, got {actual!r}"
                )
        elif kind == "body-path-deep-equals":
            actual = lookup_path(observation["request_body"], assertion["path"])
            if actual is _MISSING:
                failures.append(
                    f"body-path-deep-equals {assertion['path']}: path is missing"
                )
            elif not deep_equal(actual, assertion["value"]):
                failures.append(
                    f"body-path-deep-equals {assertion['path']}: expected "
                    f"{assertion['value']!r}, got {actual!r}"
                )
        elif kind == "body-path-absent":
            actual = lookup_path(observation["request_body"], assertion["path"])
            if actual is not _MISSING:
                failures.append(
                    f"body-path-absent {assertion['path']}: path is present "
                    f"with {actual!r}"
                )
        elif kind == "body-path-exists":
            actual = lookup_path(observation["request_body"], assertion["path"])
            if actual is _MISSING:
                failures.append(
                    f"body-path-exists {assertion['path']}: path is missing"
                )
        elif kind == "header-present":
            actual = observation["headers"].get(assertion["path"])
            if actual != assertion["value"]:
                failures.append(
                    f"header-present {assertion['path']}: expected "
                    f"{assertion['value']!r}, got {actual!r}"
                )
        elif kind == "header-absent":
            if assertion["path"] in observation["headers"]:
                failures.append(
                    f"header-absent {assertion['path']}: header is present"
                )
        else:
            failures.append(f"unsupported assertion kind: {kind}")
    return failures


def check_response_class(fixture: dict, output: dict) -> str | None:
    """Return None when the runner output matches the expected class."""
    result = output.get("normalized_result") or {}
    error = output.get("normalized_error")
    response_class = fixture["expected"]["responseClass"]
    if response_class in ("STRUCTURED_TEXT", "JSON_OBJECT_TEXT"):
        if result.get("content") != EXPECTED_TEXT:
            return f"content: expected {EXPECTED_TEXT!r}, got {result.get('content')!r}"
        if result.get("finish_reason") != "stop":
            return (
                "finish_reason: expected 'stop', "
                f"got {result.get('finish_reason')!r}"
            )
        if error is not None:
            return f"normalized_error: expected None, got {error!r}"
        return None
    if response_class == "TOOL_ARGUMENTS":
        if result.get("finish_reason") != "tool_calls":
            return (
                "finish_reason: expected 'tool_calls', "
                f"got {result.get('finish_reason')!r}"
            )
        expected_calls = [
            {
                "id": "call_synth_01",
                "name": "answer",
                "arguments": EXPECTED_TEXT,
            }
        ]
        if not deep_equal(result.get("tool_calls"), expected_calls):
            return (
                f"tool_calls: expected {expected_calls!r}, "
                f"got {result.get('tool_calls')!r}"
            )
        if result.get("content") is not None:
            return f"content: expected None, got {result.get('content')!r}"
        return None
    if response_class == "REFUSAL":
        if result.get("refusal") != "I can't help with that.":
            return (
                "refusal: expected \"I can't help with that.\", "
                f"got {result.get('refusal')!r}"
            )
        if result.get("content") is not None:
            return f"content: expected None, got {result.get('content')!r}"
        if error is not None:
            return f"normalized_error: expected None, got {error!r}"
        return None
    if response_class == "INCOMPLETE":
        if result.get("finish_reason") != "length":
            return (
                "finish_reason: expected 'length', "
                f"got {result.get('finish_reason')!r}"
            )
        if result.get("content") != '{"answer":"ye':
            return (
                "content: expected truncated '{\"answer\":\"ye', "
                f"got {result.get('content')!r}"
            )
        return None
    if response_class == "EXPLICIT_UNSUPPORTED":
        if output.get("response_status") != 400:
            return (
                "response_status: expected 400, "
                f"got {output.get('response_status')!r}"
            )
        if error is None:
            return "normalized_error: expected EXPLICIT_UNSUPPORTED, got None"
        if error.get("category") != "EXPLICIT_UNSUPPORTED":
            return (
                "normalized_error.category: expected 'EXPLICIT_UNSUPPORTED', "
                f"got {error.get('category')!r}"
            )
        if error.get("code") != "400":
            return (
                f"normalized_error.code: expected '400', "
                f"got {error.get('code')!r}"
            )
        if error.get("message_class") != "BadRequestError":
            return (
                "normalized_error.message_class: expected 'BadRequestError', "
                f"got {error.get('message_class')!r}"
            )
        if result is not None and result != {}:
            return f"normalized_result: expected None, got {result!r}"
        return None
    return f"response class {response_class} has no T006 check"


# --- loopback mock ----------------------------------------------------------

class MockHandler(BaseHTTPRequestHandler):
    """Loopback-only mock: records requests, serves one synthetic body."""

    captures: list = []
    current: dict = {"status": 200, "body": {}}
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):  # silence stdlib request logging
        pass

    def do_POST(self):  # noqa: N802 - stdlib handler name
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        try:
            body = json.loads(raw.decode("utf-8")) if raw else None
        except json.JSONDecodeError:
            body = {"__raw": raw.decode("utf-8", "replace")[:1000]}
        # Allowlist only: credential headers are never persisted (names only).
        allowlisted = {"content-type", "accept"}
        headers = {}
        other_names = []
        for name, value in self.headers.items():
            if name.lower() in allowlisted:
                headers[name.lower()] = value
            else:
                other_names.append(name.lower())
        MockHandler.captures.append(
            {
                "method": self.command,
                "path": self.path,
                "headers": headers,
                "other_header_names": sorted(other_names),
                "body": body,
            }
        )
        payload = json.dumps(MockHandler.current["body"]).encode("utf-8")
        self.send_response(MockHandler.current["status"])
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


@pytest.fixture(scope="module")
def mock_provider():
    MockHandler.captures = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()


@pytest.fixture(scope="module", autouse=True)
def evidence_writer():
    yield
    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
    EVIDENCE_PATH.write_text(
        json.dumps(
            {
                "schema_version": "provider-contract.t006-captures/v1",
                "adapter_id": "litellm-zai",
                "sdk": {"name": "litellm", "version": "1.112.1"},
                "model_profile": MODEL,
                "adr001_resolution": "NATIVE_PASSTHROUGH",
                "verdicts": VERDICTS,
            },
            indent=2,
            sort_keys=False,
        )
        + "\n",
        encoding="utf-8",
    )


def run_runner(request: dict, raw_input: str | None = None) -> subprocess.CompletedProcess:
    assert VENV_PYTHON.exists(), (
        f"venv python missing at {VENV_PYTHON} — rebuild per "
        "00_control/ENVIRONMENT.md §2.2 (python3 -m venv .venv + pip install "
        "-r requirements.lock)"
    )
    assert RUNNER.exists(), f"runner missing at {RUNNER}"
    return subprocess.run(
        [str(VENV_PYTHON), str(RUNNER)],
        input=raw_input
        if raw_input is not None
        else json.dumps(request) + "\n",
        capture_output=True,
        text=True,
        timeout=180,
        env=sanitized_env(),
        check=False,
    )


def run_fixture(fixture: dict, endpoint: str) -> tuple[dict, dict]:
    """Run one fixture through runner.py; return (capture, runner output)."""
    synthetic = GOLDEN["syntheticResponses"][fixture["syntheticResponseId"]]
    MockHandler.current = {"status": synthetic["status"], "body": synthetic["body"]}
    before = len(MockHandler.captures)
    proc = run_runner(
        {
            "fixture": fixture,
            "endpoint": endpoint,
            "api_key": FAKE_API_KEY,
        }
    )
    assert proc.returncode == 0, (
        f"runner failed for {fixture['fixture_id']}: "
        f"rc={proc.returncode} stderr={proc.stderr[:500]!r}"
    )
    assert FAKE_API_KEY not in proc.stdout, "fake key leaked into runner stdout"
    lines = [line for line in proc.stdout.strip().splitlines() if line.strip()]
    assert len(lines) == 1, f"expected exactly 1 output line, got {len(lines)}"
    output = json.loads(lines[0])
    assert output["adapter_id"] == "litellm-zai"
    assert output["sdk_name"] == "litellm"
    assert output["sdk_version"] == "1.112.1", (
        f"pinned litellm version is 1.112.1, got {output['sdk_version']!r}"
    )
    assert output["fixture_id"] == fixture["fixture_id"]
    assert len(MockHandler.captures) - before == 1, (
        f"expected exactly 1 wire request for {fixture['fixture_id']}, "
        f"got {len(MockHandler.captures) - before}"
    )
    capture = MockHandler.captures[-1]
    assert FAKE_API_KEY not in json.dumps(capture), (
        "fake key leaked into the mock capture"
    )
    # The mock only listens on 127.0.0.1, so a captured request is a
    # loopback request by construction.
    assert endpoint.startswith("http://127.0.0.1:")
    return capture, output


# --- fixture tests ------------------------------------------------------------

@pytest.mark.parametrize(
    "fixture", FIXTURES, ids=[f["fixture_id"] for f in FIXTURES]
)
def test_fixture(mock_provider, fixture):
    fixture_id = fixture["fixture_id"]
    contract = GOLDEN["contracts"][fixture_id]
    assert contract is not None, f"missing golden contract for {fixture_id}"
    capture, output = run_fixture(fixture, mock_provider)

    observation = {
        "method": capture["method"],
        "path": capture["path"],
        "headers": capture["headers"],
        "request_body": capture["body"],
    }

    # 1. Fixture request assertions against the captured wire request.
    assertion_failures = evaluate_request_assertions(
        observation, fixture["expected"]["requestAssertions"]
    )

    # 2. Full golden contract: method / path / allowlisted headers /
    #    whole request body (key order ignored, array order kept).
    golden_failures: list[str] = []
    if observation["method"] != contract["method"]:
        golden_failures.append(
            f"method: expected {contract['method']}, got {observation['method']}"
        )
    if observation["path"] != contract["path"]:
        golden_failures.append(
            f"path: expected {contract['path']}, got {observation['path']}"
        )
    for name, value in (contract.get("headers") or {}).items():
        if observation["headers"].get(name) != value:
            golden_failures.append(
                f"header {name}: expected {value!r}, "
                f"got {observation['headers'].get(name)!r}"
            )
    for name in contract.get("absentHeaders") or []:
        if name in observation["headers"]:
            golden_failures.append(f"header {name}: expected absent")
    if not deep_equal(observation["request_body"], contract["body"]):
        golden_failures.append(f"body differs from golden contract for {fixture_id}")

    # 3. Runner-parsed response against the expected response class.
    response_check = check_response_class(fixture, output)

    # The mock's served response must be the one the runner saw.
    if fixture["expected"]["responseClass"] == "EXPLICIT_UNSUPPORTED":
        assert deep_equal(
            output.get("response_body"),
            GOLDEN["syntheticResponses"][fixture["syntheticResponseId"]]["body"],
        ), "runner error envelope differs from the served synthetic 400 body"
    else:
        # T013/F-12: the runner no longer reports a success status —
        # the SDK success response carries none, so the field is
        # omitted rather than fabricated as 200. The served status is
        # ground truth from the mock (golden synthetic response), and
        # the Node driver likewise takes it from its mock capture.
        assert "response_status" not in output, (
            "runner must not claim a success status the SDK never gave it"
        )
        assert (
            GOLDEN["syntheticResponses"][fixture["syntheticResponseId"]][
                "status"
            ]
            == 200
        )

    verdict = (
        "PASS"
        if not assertion_failures and not golden_failures and response_check is None
        else "FAIL"
    )
    VERDICTS.append(
        {
            "fixture_id": fixture_id,
            "mode": fixture["mode"],
            "response_class": fixture["expected"]["responseClass"],
            "expected_verdict": fixture["expected"]["expectedVerdict"],
            "verdict": verdict,
            "assertion_failures": assertion_failures + golden_failures,
            "response_check": response_check,
            "wire": {
                "method": capture["method"],
                "path": capture["path"],
                "headers": capture["headers"],
                "other_header_names": capture["other_header_names"],
                "request_body": capture["body"],
                # T013/F-12: served status from the mock (ground
                # truth), not the runner — the runner reports no
                # success status anymore (the SDK exposes none).
                "response_status": GOLDEN["syntheticResponses"][
                    fixture["syntheticResponseId"]
                ]["status"],
                "response_body": output.get("response_body"),
                "normalized_result": output.get("normalized_result"),
                "normalized_error": output.get("normalized_error"),
            },
        }
    )
    assert assertion_failures == [], f"{fixture_id}: {assertion_failures}"
    assert golden_failures == [], f"{fixture_id}: {golden_failures}"
    assert response_check is None, f"{fixture_id}: {response_check}"
    assert verdict == "PASS"
    assert fixture["expected"]["expectedVerdict"] == "PASS"


def test_json_schema_is_not_silently_dropped_adr001(mock_provider):
    """ADR-001/ADR-008: response_format must be present on the wire.

    A silent drop (the LiteLLM #37720 failure class) would show up here
    as a missing ``response_format`` key; the test fails loudly instead
    of passing a dropped parameter.
    """
    fixture = next(
        f for f in FIXTURES if f["fixture_id"] == "LITELLM-ZAI-JSONSCHEMA-BASIC-01"
    )
    capture, _output = run_fixture(fixture, mock_provider)
    body = capture["body"]
    assert isinstance(body, dict)
    assert "response_format" in body, (
        "CONTRACT_VIOLATION: litellm silently dropped response_format "
        f"(wire body: {json.dumps(body, sort_keys=True)})"
    )
    assert body["response_format"]["type"] == "json_schema"
    assert body["response_format"]["json_schema"]["name"] == "answer"
    assert body["response_format"]["json_schema"]["strict"] is True


def test_json_tool_sends_no_response_format(mock_provider):
    """json_tool must carry tools + forced tool_choice and no response_format."""
    fixture = next(
        f
        for f in FIXTURES
        if f["fixture_id"] == "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01"
    )
    capture, _output = run_fixture(fixture, mock_provider)
    body = capture["body"]
    assert isinstance(body, dict)
    assert "response_format" not in body
    assert isinstance(body.get("tools"), list) and len(body["tools"]) == 1
    assert body["tools"][0]["function"]["name"] == "answer"
    assert body["tool_choice"] == {
        "type": "function",
        "function": {"name": "answer"},
    }


def test_runner_reports_harness_error_when_endpoint_unreachable():
    """A dead endpoint must surface as structured HARNESS_ERROR + non-zero exit."""
    fixture = FIXTURES[0]
    proc = run_runner(
        {
            "fixture": fixture,
            "endpoint": "http://127.0.0.1:1",
            "api_key": FAKE_API_KEY,
        }
    )
    assert proc.returncode != 0
    lines = [line for line in proc.stdout.strip().splitlines() if line.strip()]
    assert len(lines) == 1
    output = json.loads(lines[0])
    assert output.get("kind") == "HARNESS_ERROR"
    assert output["error"]["type"] != ""
    assert FAKE_API_KEY not in proc.stdout


def test_runner_refuses_non_loopback_endpoint_without_request():
    """A non-loopback endpoint must be refused before any request is made."""
    fixture = FIXTURES[0]
    # T013/F-07: lookalike hosts must be refused too — the old
    # substring check accepted http://127.0.0.1.evil.com as loopback.
    # Each endpoint is refused before any request (fast: validation
    # raises before litellm is even imported), so the error must say
    # "non-loopback", not report a transport failure.
    for endpoint in (
        "https://api.example.com",
        "http://127.0.0.1.evil.com:8080",
        "http://localhost.evil.com:8080",
    ):
        proc = run_runner(
            {
                "fixture": fixture,
                "endpoint": endpoint,
                "api_key": FAKE_API_KEY,
            }
        )
        assert proc.returncode != 0, f"{endpoint}: expected non-zero exit"
        output = json.loads(proc.stdout.strip().splitlines()[-1])
        assert output.get("kind") == "HARNESS_ERROR"
        assert "non-loopback" in output["error"]["message"], (
            f"{endpoint}: expected a pre-request non-loopback refusal, "
            f"got {output['error']['message']!r}"
        )
        assert FAKE_API_KEY not in proc.stdout


def test_runner_reports_harness_error_on_invalid_json_input():
    proc = run_runner({}, raw_input="not json\n")
    assert proc.returncode != 0
    output = json.loads(proc.stdout.strip().splitlines()[-1])
    assert output.get("kind") == "HARNESS_ERROR"


def test_runner_reports_harness_error_on_empty_stdin():
    proc = run_runner({}, raw_input="")
    assert proc.returncode != 0
    output = json.loads(proc.stdout.strip().splitlines()[-1])
    assert output.get("kind") == "HARNESS_ERROR"


def test_verdict_rollup_10_pass():
    assert len(VERDICTS) == 10, f"expected 10 fixture verdicts, got {len(VERDICTS)}"
    assert all(v["verdict"] == "PASS" for v in VERDICTS), (
        "failing fixtures: "
        + ", ".join(v["fixture_id"] for v in VERDICTS if v["verdict"] != "PASS")
    )
```
END FILE: 04_source/adapters/litellm-python/tests/test_runner.py

## 04_source/adapters/litellm-python/tests/test_s0_litellm.py

- SHA-256: `2d45c1f02b33c0f5f4520508f7135703026bb6a6bfdf0da63ab7246d4c4e7a8c`
- Bytes: 7204

START FILE: 04_source/adapters/litellm-python/tests/test_s0_litellm.py
```python
"""P040 ProviderContract — S0 LiteLLM adapter tests (T002).

Proves the real ``litellm.completion()`` public API can send a minimal
request via public ``api_base`` to a loopback-only Mock Provider, be
captured, and parse back a synthetic response — with zero real egress.

The tests run under the HOST ``python3`` (which has pytest but no litellm)
and drive the venv's Python (which has litellm 1.112.1) only as a
subprocess running ``s0_runner.py``. No test in this module imports litellm.

Fake key only: ``sk-fake-s0-providercontract``. No real model, no real key.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ADAPTER_DIR = Path(__file__).resolve().parent.parent
VENV_PYTHON = ADAPTER_DIR / ".venv" / "bin" / "python"
S0_RUNNER = ADAPTER_DIR / "s0_runner.py"

FAKE_API_KEY = "sk-fake-s0-providercontract"
MODEL = "zai/glm-5.3"
SYNTHETIC_CONTENT = '{"answer":"yes"}'

SYNTHETIC_OPENAI_RESPONSE = {
    "id": "chatcmpl-s0-test",
    "object": "chat.completion",
    "created": 1700000000,
    "model": "glm-5.3",
    "choices": [
        {
            "index": 0,
            "message": {"role": "assistant", "content": SYNTHETIC_CONTENT},
            "finish_reason": "stop",
        }
    ],
    "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
}


def sanitized_env() -> dict:
    """Runner env: no proxy route out, loopback-only no_proxy (unbracketed).

    Mirrors s0_runner.py's own sanitisation. The VM's no_proxy contains
    bracketed IPv6 entries (``[::1]``) that httpx 0.29.0 cannot parse
    (``Invalid port: ':1]'`` on every Client() construction), so the
    subprocess must not inherit it.
    """
    env = dict(os.environ)
    for var in (
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "http_proxy",
        "https_proxy",
        "ALL_PROXY",
        "all_proxy",
    ):
        env.pop(var, None)
    env["NO_PROXY"] = "localhost,127.0.0.1,::1"
    env["no_proxy"] = "localhost,127.0.0.1,::1"
    env["LITELLM_LOCAL_MODEL_COST_MAP"] = "true"
    return env


class MockHandler(BaseHTTPRequestHandler):
    """Loopback-only mock: records requests, returns a fixed synthetic body."""

    captures: list = []
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):  # silence stdlib request logging
        pass

    def do_POST(self):  # noqa: N802 - stdlib handler name
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        try:
            body = json.loads(raw.decode("utf-8")) if raw else None
        except json.JSONDecodeError:
            body = {"__raw": raw.decode("utf-8", "replace")[:1000]}
        # Allowlist only: credential headers are never persisted (names only).
        allowlisted = {"content-type", "accept"}
        headers = {}
        other_names = []
        for name, value in self.headers.items():
            if name.lower() in allowlisted:
                headers[name.lower()] = value
            else:
                other_names.append(name.lower())
        MockHandler.captures.append(
            {
                "method": self.command,
                "path": self.path,
                "headers": headers,
                "other_header_names": sorted(other_names),
                "body": body,
            }
        )
        payload = json.dumps(SYNTHETIC_OPENAI_RESPONSE).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


@pytest.fixture()
def mock_provider():
    MockHandler.captures = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()


def run_s0_runner(request: dict) -> subprocess.CompletedProcess:
    assert VENV_PYTHON.exists(), (
        f"venv python missing at {VENV_PYTHON} — rebuild per "
        "00_control/ENVIRONMENT.md §2.2 (python3 -m venv .venv + pip install "
        "-r requirements.lock)"
    )
    assert S0_RUNNER.exists(), f"S0 runner missing at {S0_RUNNER}"
    return subprocess.run(
        [str(VENV_PYTHON), str(S0_RUNNER)],
        input=json.dumps(request) + "\n",
        capture_output=True,
        text=True,
        timeout=180,
        env=sanitized_env(),
        check=False,
    )


def test_litellm_completion_captured_via_public_api_base(mock_provider):
    """Real litellm.completion() -> loopback mock -> synthetic response parsed."""
    proc = run_s0_runner(
        {
            "endpoint": mock_provider,
            "model": MODEL,
            "api_key": FAKE_API_KEY,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": "Answer with JSON."}],
        }
    )
    assert proc.returncode == 0, f"s0_runner failed: {proc.stderr[:500]}"
    assert len(MockHandler.captures) == 1, f"expected 1 capture, got {len(MockHandler.captures)}"
    capture = MockHandler.captures[0]
    assert capture["method"] == "POST"
    assert capture["path"] == "/chat/completions"
    body = capture["body"]
    assert isinstance(body, dict)
    assert body["model"] == "glm-5.3"  # litellm strips the zai/ provider prefix
    assert body["response_format"] == {"type": "json_object"}
    assert body["messages"] == [{"role": "user", "content": "Answer with JSON."}]
    # Credential headers must have been sent (proves the request is real)
    # but their VALUES must never be persisted by the capture.
    assert "authorization" in capture["other_header_names"]
    assert FAKE_API_KEY not in json.dumps(capture)

    observation = json.loads(proc.stdout.strip().splitlines()[-1])
    assert observation["adapter_id"] == "litellm-zai"
    assert observation["sdk_version"] == "1.112.1"  # T001 locked version
    assert observation["error"] is None
    assert observation["parsed_content"] == SYNTHETIC_CONTENT
    assert observation["finish_reason"] == "stop"
    # No credential may leak into the runner's stdout observation.
    assert FAKE_API_KEY not in proc.stdout


def test_runner_reports_harness_error_when_endpoint_unreachable():
    """A dead endpoint must surface as a structured error + non-zero exit."""
    proc = run_s0_runner(
        {
            "endpoint": "http://127.0.0.1:1",
            "model": MODEL,
            "api_key": FAKE_API_KEY,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": "Answer with JSON."}],
        }
    )
    assert proc.returncode != 0
    observation = json.loads(proc.stdout.strip().splitlines()[-1])
    assert observation["error"] is not None
    assert observation["parsed_content"] is None
    assert FAKE_API_KEY not in proc.stdout


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
```
END FILE: 04_source/adapters/litellm-python/tests/test_s0_litellm.py

## 04_source/src/mock-provider/mock-provider.ts

- SHA-256: `eaca9640fb22da8f6b11ae93d7812ae2657915b22426556406796e5b1d6b33b5`
- Bytes: 5891

START FILE: 04_source/src/mock-provider/mock-provider.ts
```ts
/**
 * P040 ProviderContract — S0 loopback Mock Provider (T002).
 *
 * A minimal HTTP server that listens ONLY on 127.0.0.1 (never 0.0.0.0),
 * records the method / path / allowlisted headers / JSON body of every
 * request it receives, and answers with a fixed synthetic response.
 *
 * Header policy (PROJECT_BOOK.md §6.2, §7.4): only the allowlisted,
 * non-sensitive headers are persisted. `authorization`, `x-api-key`,
 * `cookie` and every other credential-bearing header are NEVER stored —
 * only their *names* appear in `otherHeaderNames`, with no values.
 *
 * Synthetic responses are fixed envelopes; no real model, no real key,
 * no egress. The mock never initiates a request of its own.
 */

import http from "node:http";

/** Headers whose values may be recorded. Everything else is name-only. */
export const ALLOWLISTED_HEADERS = [
  "content-type",
  "accept",
  "anthropic-version",
  "anthropic-beta",
] as const;

export interface WireCapture {
  sequence: number;
  method: string;
  path: string;
  /** Values of allowlisted headers only (lower-cased names). */
  headers: Record<string, string>;
  /** Names of all other received headers (values never stored). */
  otherHeaderNames: string[];
  /** Parsed JSON body, or `{ __raw: string }` when the body is not JSON. */
  body: unknown;
  responseStatus: number;
  responseBody: unknown;
  receivedAtIso: string;
}

export interface MockProvider {
  readonly baseUrl: string;
  readonly port: number;
  readonly requests: WireCapture[];
  close(): Promise<void>;
}

/**
 * Per-request synthetic response chosen by the caller.
 * Return `{ status, body }` to serve it, or `null` to fall back to the
 * fixed S0 response (OpenAI envelope, or the Anthropic envelope when the
 * path contains `/messages`).
 */
export type MockResponseSelector = (request: {
  method: string;
  path: string;
  body: unknown;
}) => { status: number; body: Record<string, unknown> } | null;

export interface MockProviderOptions {
  /** Optional per-request response override (T004: one synthetic response per fixture). */
  respond?: MockResponseSelector;
}

/** Fixed synthetic OpenAI Chat Completions envelope (content is synthetic). */
export const SYNTHETIC_OPENAI_RESPONSE = {
  id: "chatcmpl-s0-synthetic",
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
} as const;

/** Fixed synthetic Anthropic Messages envelope (content is synthetic). */
export const SYNTHETIC_ANTHROPIC_RESPONSE = {
  id: "msg_s0_synthetic",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-4-5-20250929",
  content: [{ type: "text", text: '{"answer":"yes"}' }],
  stop_reason: "end_turn",
  usage: { input_tokens: 10, output_tokens: 5 },
} as const;

/** The one synthetic payload every adapter must parse back. */
export const SYNTHETIC_CONTENT = '{"answer":"yes"}';

const MAX_BODY_BYTES = 1_000_000;

export function createMockProvider(
  options: MockProviderOptions = {},
): Promise<MockProvider> {
  const requests: WireCapture[] = [];
  let sequence = 0;

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      if (Buffer.concat(chunks).length < MAX_BODY_BYTES) chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      let body: unknown = null;
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          body = { __raw: raw.slice(0, 1000) };
        }
      }
      const headers: Record<string, string> = {};
      const otherHeaderNames: string[] = [];
      for (const [name, value] of Object.entries(req.headers)) {
        const lower = name.toLowerCase();
        if ((ALLOWLISTED_HEADERS as readonly string[]).includes(lower)) {
          headers[lower] = Array.isArray(value) ? value.join(", ") : (value ?? "");
        } else {
          otherHeaderNames.push(lower);
        }
      }
      otherHeaderNames.sort();

      const path = req.url ?? "/";
      const method = req.method ?? "";
      const isAnthropic = path.includes("/messages");
      const override = options.respond?.({ method, path, body });
      const responseBody: Record<string, unknown> = override
        ? override.body
        : isAnthropic
          ? (SYNTHETIC_ANTHROPIC_RESPONSE as unknown as Record<
              string,
              unknown
            >)
          : (SYNTHETIC_OPENAI_RESPONSE as unknown as Record<
              string,
              unknown
            >);
      const responseStatus = override ? override.status : 200;

      const capture: WireCapture = {
        sequence: sequence++,
        method,
        path,
        headers,
        otherHeaderNames,
        body,
        responseStatus,
        responseBody,
        receivedAtIso: new Date().toISOString(),
      };
      requests.push(capture);

      res.setHeader("content-type", "application/json");
      res.statusCode = responseStatus;
      res.end(JSON.stringify(responseBody));
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    // Loopback only: 127.0.0.1, never 0.0.0.0 (PROJECT_BOOK.md §12).
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("mock provider did not bind to a TCP port"));
        return;
      }
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        port: address.port,
        requests,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}
```
END FILE: 04_source/src/mock-provider/mock-provider.ts

## 04_source/src/cli/main.ts

- SHA-256: `ef13ec2e1e7c71749d4df402250593b6b9f68bc01b5f38f1f264362dfab6d8ef`
- Bytes: 372

START FILE: 04_source/src/cli/main.ts
```ts
#!/usr/bin/env node
/**
 * P040 ProviderContract — CLI entry point (T009).
 *
 * `provider-contract <command> [options]` — see `src/cli/cli.ts` for
 * the command list and exit-code contract. This file only maps the
 * process exit code; all behaviour lives in `runCli`.
 */

import { runCli } from "./cli.js";

process.exitCode = await runCli(process.argv.slice(2));
```
END FILE: 04_source/src/cli/main.ts

## 04_source/src/cli/cli.ts

- SHA-256: `7e279e2c9953fd3a2676c1ea2d445e8365ae78c01e7fe6a021f560b7a3095daa`
- Bytes: 18668

START FILE: 04_source/src/cli/cli.ts
```ts
/**
 * P040 ProviderContract — CLI dispatcher (T009).
 *
 * Commands (PROJECT_BOOK.md §4, §7.4; plan §5 P040-T009):
 * - `doctor` — Node / Python / lock files / loopback port checks.
 * - `run --suite core --out <path> [--adapter <id>]` — live core suite
 *   (30 clean fixtures, real adapters, loopback Mock Provider, T008
 *   Oracle) → JSON + Markdown reports.
 * - `mutations --out <path>` — the 18 known mutations over the frozen
 *   mutation fixtures (T008 runner) → JSON + Markdown reports.
 * - `compare --before <a> --after <b> [--out <diff.json>]` — structural
 *   diff of two run reports (verdicts / finding codes / fixture set;
 *   run metadata ignored).
 * - `verify-report <path>` — validate a report's structure, hash and
 *   status consistency.
 *
 * Exit codes (fail-closed; a failing verdict is never swallowed into
 * exit 0):
 * - 0: success (run/mutations verdict PASS / 18/18 detected; compare
 *   identical; verify-report valid; doctor all checks pass).
 * - 1: command ran but the outcome failed (run status is
 *   CONTRACT_VIOLATION / HARNESS_ERROR / INCONCLUSIVE; mutations
 *   missed; compare found differences; verify-report invalid; doctor
 *   check failed).
 * - 2: usage error, unreadable input, or a harness failure that
 *   prevented the command from running at all.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { SPEC_VERSION, type AdapterId, ADAPTER_IDS } from "../core/types.js";
import {
  CLEAN_FALSE_POSITIVE_BUDGET,
  EXPECTED_CLEAN_COUNT,
  EXPECTED_MUTATION_COUNT,
  loadProjectInputs,
  runCleanSuite,
  runMutations,
} from "../mutations/mutation-runner.js";
import {
  buildReportEntry,
  buildRunReport,
  diffReports,
  droppedIntentFieldsForFixture,
  renderDiffText,
  validateReport,
  writeReportFiles,
  type RunReport,
  type RunReportEntry,
} from "../report/report.js";
import { renderDoctorChecks, runDoctorChecks } from "./doctor.js";
import { runLiveCoreSuite } from "./live-runner.js";

export const CLI_VERSION = SPEC_VERSION;

const USAGE = `provider-contract ${CLI_VERSION} — offline cross-provider structured-output contract testing (SPEC 1.0.0)

Usage:
  provider-contract doctor
  provider-contract run --suite core --out <path> [--adapter <adapter-id>]
  provider-contract mutations [--out <path>]
  provider-contract compare --before <report.json> --after <report.json> [--out <diff.json>]
  provider-contract verify-report <report.json>
  provider-contract --help | --version

Adapters: litellm-zai, vercel-ai-anthropic, openai-node
Notes:
  - run executes the live core suite: real adapters against the loopback Mock Provider.
  - A failing verdict returns a non-zero exit code; errors are never swallowed into exit 0.
  - Reports are provider-contract.report/v1 JSON plus a Markdown sibling.
  - compare exits 0 when the reports are verdict-identical, 1 when they differ.
`;

export interface CliOptions {
  /** Project root (defaults to the P040 project root, derived from this file's location). */
  projectRoot: string;
  /** 04_source/ directory (defaults from this file's location). */
  sourceDir: string;
  /** Output stream for normal output (defaults to process.stdout). */
  stdout?: (text: string) => void;
  /** Output stream for errors (defaults to process.stderr). */
  stderr?: (text: string) => void;
}

export function defaultPaths(): { projectRoot: string; sourceDir: string } {
  const here = dirname(fileURLToPath(import.meta.url));
  // This file lives at <sourceDir>/src/cli/cli.ts (vitest) or
  // <sourceDir>/dist/cli/main.js (built CLI); either way the source
  // dir is two levels up and the project root three.
  const sourceDir = resolve(here, "..", "..");
  const projectRoot = resolve(sourceDir, "..");
  return { projectRoot, sourceDir };
}

function parseFlags(args: string[]): Map<string, string | true> {
  const flags = new Map<string, string | true>();
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (!arg.startsWith("--")) {
      flags.set(`__positional_${i}`, arg);
      continue;
    }
    const name = arg.slice(2);
    const next = args[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags.set(name, next);
      i += 1;
    } else {
      flags.set(name, true);
    }
  }
  return flags;
}

function positionals(flags: Map<string, string | true>): string[] {
  return [...flags.entries()]
    .filter(([key]) => key.startsWith("__positional_"))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, value]) => value as string);
}

function flagValue(flags: Map<string, string | true>, name: string): string | undefined {
  const value = flags.get(name);
  return typeof value === "string" ? value : undefined;
}

function compactTimestamp(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
  );
}

function loadJsonFile(path: string): unknown {
  let raw: string;
  try {
    raw = readFileSync(path, "utf-8");
  } catch (error) {
    throw new Error(
      `cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    throw new Error(
      `invalid JSON in ${path}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function isRunReport(value: unknown): value is RunReport {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as Record<string, unknown>)["results"])
  );
}

/** `run`: live core suite → JSON + Markdown reports. */
async function cmdRun(
  flags: Map<string, string | true>,
  options: CliOptions,
  out: (text: string) => void,
): Promise<number> {
  const suite = flagValue(flags, "suite");
  if (suite !== "core") {
    out(`run: --suite core is required (got ${JSON.stringify(suite ?? null)}); use the mutations command for the mutation suite\n`);
    return 2;
  }
  const outPath = flagValue(flags, "out") ?? join(options.sourceDir, "artifacts", "run.json");
  const adapterFilter = flagValue(flags, "adapter");
  if (
    adapterFilter !== undefined &&
    !(ADAPTER_IDS as readonly string[]).includes(adapterFilter)
  ) {
    out(`run: --adapter must be one of ${ADAPTER_IDS.join(", ")} (got "${adapterFilter}")\n`);
    return 2;
  }
  const generatedAt = new Date();
  const runId = `pc-core-${compactTimestamp(generatedAt)}`;
  out(`run: live core suite (30 clean fixtures, real adapters, loopback Mock Provider)\n`);
  const result = await runLiveCoreSuite(options.projectRoot, {
    adapterFilter: adapterFilter as AdapterId | undefined,
    runId,
    generatedAtUtc: generatedAt.toISOString(),
  });
  const report = buildRunReport({
    suite: "core",
    runId,
    generatedAtUtc: generatedAt.toISOString(),
    adapters: result.adapters,
    durationMs: result.durationMs,
    entries: result.entries,
  });
  const { jsonPath, markdownPath } = writeReportFiles(report, resolve(outPath));
  const s = report.summary;
  out(
    `run: ${s.pass} PASS, ${s.contractViolation} CONTRACT_VIOLATION, ` +
      `${s.expectedUnsupported} EXPECTED_UNSUPPORTED, ${s.notApplicable} NOT_APPLICABLE, ` +
      `${s.harnessError} HARNESS_ERROR, ${s.inconclusive} INCONCLUSIVE ` +
      `(total ${s.total}, ${(result.durationMs / 1000).toFixed(1)}s)\n`,
  );
  out(`run: status ${report.status}\n`);
  out(`run: runHash ${report.runHash}\n`);
  out(`run: JSON ${jsonPath}\n`);
  out(`run: Markdown ${markdownPath}\n`);
  if (report.status !== "PASS") {
    for (const entry of result.entries) {
      if (entry.status !== "PASS" && entry.status !== "NOT_APPLICABLE") {
        out(
          `  ${entry.fixture_id}: ${entry.status}` +
            (entry.harnessError !== undefined ? ` — ${entry.harnessError}` : "") +
            (entry.findings.length > 0
              ? ` — findings: ${entry.findings.map((f) => f.code).join(", ")}`
              : "") +
            "\n",
        );
      }
    }
    return 1;
  }
  return 0;
}

/** `mutations`: the 18 known mutations over frozen mutation fixtures (T008 runner). */
async function cmdMutations(
  flags: Map<string, string | true>,
  options: CliOptions,
  out: (text: string) => void,
): Promise<number> {
  const outPath =
    flagValue(flags, "out") ?? join(options.sourceDir, "artifacts", "mutations.json");
  const generatedAt = new Date();
  const runId = `pc-mutations-${compactTimestamp(generatedAt)}`;
  out("mutations: 18 known mutations (PROJECT_BOOK.md §6.6), frozen mutation fixtures\n");
  const startedAt = Date.now();
  const inputs = loadProjectInputs(options.projectRoot);
  const problems: string[] = [];
  if (inputs.fixtureFailures.length > 0) {
    problems.push(`fixture validation failures: ${JSON.stringify(inputs.fixtureFailures)}`);
  }
  if (inputs.mutationFailures.length > 0) {
    problems.push(`mutation validation failures: ${JSON.stringify(inputs.mutationFailures)}`);
  }
  if (inputs.fixtures.length !== EXPECTED_CLEAN_COUNT) {
    problems.push(`clean fixture count is ${inputs.fixtures.length}, expected ${EXPECTED_CLEAN_COUNT}`);
  }
  if (inputs.mutations.length !== EXPECTED_MUTATION_COUNT) {
    problems.push(`mutation count is ${inputs.mutations.length}, expected ${EXPECTED_MUTATION_COUNT}`);
  }
  if (problems.length > 0) {
    for (const problem of problems) out(`PROBLEM: ${problem}\n`);
    return 2;
  }

  // The clean suite is re-judged here as the false-positive control for
  // the mutation run (same budget as T008: ≤ 1/30).
  const clean = runCleanSuite({
    fixtures: inputs.fixtures,
    goldens: inputs.goldens,
    captures: inputs.captures,
  });
  const fixturesById = new Map(inputs.fixtures.map((f) => [f.fixture_id, f]));
  const mutations = runMutations(inputs.mutations, fixturesById, inputs.goldens);

  // The mutation report reuses the run-report shape: one entry per
  // mutant verdict (suite "mutations"), plus the detection table.
  const sdkVersions: Record<string, string> = {};
  for (const adapterId of ADAPTER_IDS) {
    const golden = inputs.goldens[adapterId];
    if (golden === undefined) {
      throw new Error(`no golden file for adapter ${adapterId}`);
    }
    sdkVersions[adapterId] = golden.sdk.version;
  }
  const entries: RunReportEntry[] = mutations.verdicts.map((verdict) =>
    buildReportEntry({
      verdict,
      sdkVersion: sdkVersions[verdict.adapterId] ?? "unknown",
      observation: null,
      durationMs: 0,
      runId,
      generatedAtUtc: generatedAt.toISOString(),
    }),
  );
  // Entries carry the mutant observation via the verdict's findings;
  // the stored observation is the mutant observation from the fixture.
  // The entry identity is the mutation (several mutants share one
  // base fixture), so `mutation_id` is recorded on each entry.
  mutations.results.forEach((result, index) => {
    const mutation = inputs.mutations.find((m) => m.mutation_id === result.mutationId);
    const entry = entries[index];
    if (entry !== undefined) {
      entry.mutation_id = result.mutationId;
    }
    if (mutation !== undefined && entry !== undefined) {
      entry.observation = mutation.observation;
      // T013/F-04 (ADR-017): the drop is a property of the base
      // fixture's adapter + intent, so mutation entries carry it too.
      const baseFixture = fixturesById.get(mutation.base_fixture_id);
      if (baseFixture !== undefined) {
        const dropped = droppedIntentFieldsForFixture({
          adapterId: baseFixture.adapter_id,
          strict: baseFixture.intent.strict,
        });
        if (dropped.length > 0) entry.droppedIntentFields = dropped;
      }
    }
  });
  const adapters = ADAPTER_IDS.map((id) => {
    const golden = inputs.goldens[id];
    if (golden === undefined) {
      throw new Error(`no golden file for adapter ${id}`);
    }
    return {
      id,
      sdkName: golden.sdk.name,
      sdkVersion: golden.sdk.version,
    };
  });
  const report = buildRunReport({
    suite: "mutations",
    runId,
    generatedAtUtc: generatedAt.toISOString(),
    adapters,
    durationMs: Date.now() - startedAt,
    entries,
    mutationSummary: {
      detected: mutations.detected,
      total: mutations.total,
      missed: mutations.missed.map((m) => m.mutationId),
    },
  });
  const { jsonPath, markdownPath } = writeReportFiles(report, resolve(outPath));

  // Keep the T008 evidence files regenerable from this command.
  const evidenceDir = join(options.projectRoot, "07_evidence", "t008");
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(
    join(evidenceDir, "clean-suite-results.json"),
    `${JSON.stringify(
      {
        pass: clean.pass,
        notApplicable: clean.notApplicable,
        falsePositives: clean.falsePositives,
        falsePositiveIds: clean.falsePositiveIds,
        results: clean.results,
      },
      null,
      2,
    )}\n`,
    "utf-8",
  );
  writeFileSync(
    join(evidenceDir, "mutation-results.json"),
    `${JSON.stringify(
      {
        detected: mutations.detected,
        total: mutations.total,
        results: mutations.results,
      },
      null,
      2,
    )}\n`,
    "utf-8",
  );

  for (const result of mutations.results) {
    out(
      `  ${result.detected ? "DETECTED " : "MISSED   "} ${result.mutationId} ` +
        `(base ${result.baseFixtureId}) expects ${result.expectedFindingCode} | ` +
        `found [${result.foundCodes.join(", ")}] | verdict ${result.verdict}\n`,
    );
  }
  out(`mutations: detected ${mutations.detected}/${mutations.total}\n`);
  out(
    `mutations: clean false positives ${clean.falsePositives}/30 (budget ${CLEAN_FALSE_POSITIVE_BUDGET})\n`,
  );
  out(`mutations: JSON ${jsonPath}\n`);
  out(`mutations: Markdown ${markdownPath}\n`);
  if (mutations.detected !== mutations.total) {
    out(`mutations FAIL — ${mutations.total - mutations.detected} mutant(s) missed\n`);
    return 1;
  }
  if (clean.falsePositives > CLEAN_FALSE_POSITIVE_BUDGET) {
    out(
      `mutations FAIL — clean false positives ${clean.falsePositives}/30 exceed budget ${CLEAN_FALSE_POSITIVE_BUDGET}\n`,
    );
    return 1;
  }
  out("mutations PASS — 18/18 detected, clean FPR within budget\n");
  return 0;
}

/** `compare`: structural diff of two run reports. */
async function cmdCompare(
  flags: Map<string, string | true>,
  _options: CliOptions,
  out: (text: string) => void,
): Promise<number> {
  const beforePath = flagValue(flags, "before");
  const afterPath = flagValue(flags, "after");
  if (beforePath === undefined || afterPath === undefined) {
    out("compare: --before <report.json> and --after <report.json> are both required\n");
    return 2;
  }
  const before = loadJsonFile(resolve(beforePath));
  const after = loadJsonFile(resolve(afterPath));
  if (!isRunReport(before)) {
    out(`compare: ${beforePath} is not a run report (no results array)\n`);
    return 2;
  }
  if (!isRunReport(after)) {
    out(`compare: ${afterPath} is not a run report (no results array)\n`);
    return 2;
  }
  const diff = diffReports(before, after);
  out(`${renderDiffText(diff)}\n`);
  const outPath = flagValue(flags, "out");
  if (outPath !== undefined) {
    const resolved = resolve(outPath);
    mkdirSync(dirname(resolved), { recursive: true });
    writeFileSync(resolved, `${JSON.stringify(diff, null, 2)}\n`, "utf-8");
    out(`compare: diff JSON ${resolved}\n`);
  }
  return diff.identical ? 0 : 1;
}

/** `verify-report`: validate one report file. */
async function cmdVerifyReport(
  flags: Map<string, string | true>,
  _options: CliOptions,
  out: (text: string) => void,
): Promise<number> {
  const [path] = positionals(flags);
  if (path === undefined) {
    out("verify-report: a report path is required\n");
    return 2;
  }
  const resolved = resolve(path);
  if (!existsSync(resolved)) {
    out(`verify-report: no such file: ${resolved}\n`);
    return 2;
  }
  const value = loadJsonFile(resolved);
  const result = validateReport(value);
  out(`verify-report: ${resolved} (${result.kind} report)\n`);
  for (const check of result.checks) {
    out(`  PASS ${check}\n`);
  }
  if (result.ok) {
    out("verify-report PASS — structure, hash and status are consistent\n");
    return 0;
  }
  for (const error of result.errors) {
    out(`  FAIL ${error}\n`);
  }
  out("verify-report FAIL — report is invalid or inconsistent\n");
  return 1;
}

/** `doctor`: environment checks. */
async function cmdDoctor(
  _flags: Map<string, string | true>,
  options: CliOptions,
  out: (text: string) => void,
): Promise<number> {
  const checks = await runDoctorChecks(options.sourceDir);
  out(`${renderDoctorChecks(checks)}\n`);
  return checks.every((c) => c.ok) ? 0 : 1;
}

/** Dispatch one CLI invocation. Returns the process exit code (never throws for usage errors). */
export async function runCli(argv: string[], options?: Partial<CliOptions>): Promise<number> {
  const defaults = defaultPaths();
  const opts: CliOptions = {
    projectRoot: options?.projectRoot ?? defaults.projectRoot,
    sourceDir: options?.sourceDir ?? defaults.sourceDir,
    stdout: options?.stdout,
    stderr: options?.stderr,
  };
  const out = (text: string): void => {
    if (opts.stdout !== undefined) opts.stdout(text);
    else process.stdout.write(text);
  };
  const err = (text: string): void => {
    if (opts.stderr !== undefined) opts.stderr(text);
    else process.stderr.write(text);
  };

  const [command, ...rest] = argv;
  if (command === undefined || command === "--help" || command === "-h") {
    out(USAGE);
    return 0;
  }
  if (command === "--version" || command === "-v") {
    out(`provider-contract ${CLI_VERSION}\n`);
    return 0;
  }
  const flags = parseFlags(rest);
  try {
    switch (command) {
      case "doctor":
        return await cmdDoctor(flags, opts, out);
      case "run":
        return await cmdRun(flags, opts, out);
      case "mutations":
        return await cmdMutations(flags, opts, out);
      case "compare":
        return await cmdCompare(flags, opts, out);
      case "verify-report":
        return await cmdVerifyReport(flags, opts, out);
      default:
        err(`unknown command: ${command}\n`);
        out(USAGE);
        return 2;
    }
  } catch (error) {
    err(`provider-contract ${command}: ${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
}
```
END FILE: 04_source/src/cli/cli.ts

## 04_source/src/cli/cli.test.ts

- SHA-256: `cc7fd7e8d14c32cb4c5cc5ddc91c47f775dfc6a97f2e6e51ab9dc531b8d01167`
- Bytes: 15710

START FILE: 04_source/src/cli/cli.test.ts
```ts
/**
 * P040 ProviderContract — CLI tests (T009).
 *
 * `npm run test:cli`
 *
 * Covers: usage / version / unknown-command exit codes; doctor checks
 * (stubbed runner for speed, plus one real run through the built CLI);
 * FIX-R2 regression tests for P0-R2-01 (doctor subprocess env isolation:
 * the cost-map var is forced, proxies are stripped, and the doctor env
 * agrees with the adapter's sanitizedEnv; plus a real doctor run under
 * a hostile parent env — the OS-level zero-external-connect proof is
 * the doctor phase of `verify:offline`, not these tests);
 * `compare` and `verify-report` over synthetic reports via `runCli`;
 * the `mutations` command end-to-end (18/18, frozen inputs); and a
 * live `run` of one adapter (`--adapter openai-node`, 10 real SDK
 * calls against the loopback Mock Provider) plus the same via `runCli`.
 * The full 30-fixture live run is the acceptance command, not a unit
 * test (the LiteLLM leg alone is ~60s of litellm re-imports).
 *
 * The `mutations` test regenerates `07_evidence/t008/` from the frozen
 * inputs; those files are deterministic and must be byte-identical to
 * the committed T008 evidence.
 */

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { runCli } from "./cli.js";
import {
  doctorEnv,
  realCommandRunner,
  runDoctorChecks,
  type CommandResult,
} from "./doctor.js";
import { sanitizedEnv } from "../adapters/litellm/litellm-adapter.js";
import { runLiveCoreSuite } from "./live-runner.js";
import {
  buildReportEntry,
  buildRunReport,
  serializeReport,
  validateReport,
  type RunReport,
} from "../report/report.js";
import type { OracleVerdict } from "../oracle/oracle.js";
import type { Finding, FixtureVerdict } from "../core/types.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const SOURCE_DIR = join(HERE, "..", "..");
const PROJECT_ROOT = join(SOURCE_DIR, "..");

function captureRun(argv: string[]): Promise<{ code: number; text: string }> {
  let text = "";
  return runCli(argv, {
    projectRoot: PROJECT_ROOT,
    sourceDir: SOURCE_DIR,
    stdout: (chunk) => {
      text += chunk;
    },
    stderr: (chunk) => {
      text += chunk;
    },
  }).then((code) => ({ code, text }));
}

function fakeVerdict(
  fixtureId: string,
  adapterId: string,
  status: FixtureVerdict,
  findings: Finding[] = [],
): OracleVerdict {
  return {
    fixtureId,
    adapterId,
    mode: "json_schema",
    verdict: status,
    findings,
    normalizedCategory: status === "PASS" ? "STRUCTURED_TEXT" : null,
    adapterClaim: status === "PASS" ? "STRUCTURED_TEXT" : null,
    resolution: null,
    canonical: "",
  };
}

function syntheticReport(runId: string, failing: boolean): RunReport {
  const generatedAtUtc = "2026-12-04T09:00:00.000Z";
  const verdicts = [
    fakeVerdict("OPENAI-JSONSCHEMA-BASIC-01", "openai-node", "PASS"),
    fakeVerdict(
      "OPENAI-DROP-01",
      "openai-node",
      failing ? "CONTRACT_VIOLATION" : "PASS",
      failing
        ? [
            {
              code: "PARAM_DROPPED",
              path: "$.response_format",
              kind: "MISSING",
              expected: "explicit unsupported or supported fallback",
              actual: null,
              fixture_id: "OPENAI-DROP-01",
              adapter_id: "openai-node",
            },
          ]
        : [],
    ),
  ];
  return buildRunReport({
    suite: "core",
    runId,
    generatedAtUtc,
    adapters: [{ id: "openai-node", sdkName: "openai", sdkVersion: "7.69.0" }],
    durationMs: 100,
    entries: verdicts.map((verdict) =>
      buildReportEntry({
        verdict,
        sdkVersion: "7.69.0",
        observation: null,
        durationMs: 10,
        runId,
        generatedAtUtc,
      }),
    ),
  });
}

beforeAll(() => {
  // The built-CLI test below needs dist/; `test:cli` builds first
  // (see package.json), so this only asserts it is present.
  expect(existsSync(join(SOURCE_DIR, "dist", "cli", "main.js"))).toBe(true);
});

describe("usage / version", () => {
  it("--help exits 0 and prints usage", async () => {
    const { code, text } = await captureRun(["--help"]);
    expect(code).toBe(0);
    expect(text).toContain("provider-contract");
    expect(text).toContain("verify-report");
  });

  it("--version exits 0", async () => {
    const { code, text } = await captureRun(["--version"]);
    expect(code).toBe(0);
    expect(text).toContain("1.0.0");
  });

  it("unknown command exits 2", async () => {
    const { code } = await captureRun(["frobnicate"]);
    expect(code).toBe(2);
  });

  it("run without --suite core exits 2", async () => {
    const { code, text } = await captureRun(["run", "--suite", "everything"]);
    expect(code).toBe(2);
    expect(text).toContain("--suite core is required");
  });

  it("verify-report without a path exits 2", async () => {
    const { code } = await captureRun(["verify-report"]);
    expect(code).toBe(2);
  });

  it("compare without --before/--after exits 2", async () => {
    const { code } = await captureRun(["compare", "--before", "a.json"]);
    expect(code).toBe(2);
  });
});

describe("doctor", () => {
  it("all checks pass with a stubbed healthy environment", async () => {
    const stub: (command: string, args: string[]) => CommandResult = (
      command,
    ) => {
      if (command === "npm") return { status: 0, stdout: "10.9.4\n", stderr: "" };
      if (command === "python3")
        return { status: 0, stdout: "Python 3.12.3\n", stderr: "" };
      if (command.endsWith("/python"))
        return { status: 0, stdout: "1.112.1\n", stderr: "" };
      return { status: 1, stdout: "", stderr: "not found" };
    };
    const checks = await runDoctorChecks(SOURCE_DIR, stub);
    expect(checks.length).toBe(8);
    expect(checks.every((c) => c.ok)).toBe(true);
    expect(checks.map((c) => c.name)).toContain("litellm importable in venv");
  });

  it("a missing npm fails its check but the others still run", async () => {
    const stub: (command: string, args: string[]) => CommandResult = (
      command,
    ) => {
      if (command === "npm") return { status: 127, stdout: "", stderr: "" };
      if (command === "python3")
        return { status: 0, stdout: "Python 3.12.3\n", stderr: "" };
      if (command.endsWith("/python"))
        return { status: 0, stdout: "1.112.1\n", stderr: "" };
      return { status: 1, stdout: "", stderr: "" };
    };
    const checks = await runDoctorChecks(SOURCE_DIR, stub);
    expect(checks.find((c) => c.name === "npm available")?.ok).toBe(false);
    expect(checks.find((c) => c.name === "loopback port bindable")?.ok).toBe(true);
  });

  it("real doctor through the built CLI exits 0 on this VM", { timeout: 60_000 }, async () => {
    const result = spawnSync(
      "node",
      [join(SOURCE_DIR, "dist", "cli", "main.js"), "doctor"],
      { cwd: SOURCE_DIR, encoding: "utf-8" },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("doctor PASS");
  });

  it("realCommandRunner forces the litellm cost-map var and strips proxies even under a hostile parent env", () => {
    // FIX-R2 (P0-R2-01): the doctor used to inherit the caller's env,
    // so `import litellm` fetched the remote cost map. The runner must
    // FORCE LITELLM_LOCAL_MODEL_COST_MAP=true (not merely default it)
    // and strip every proxy variable, whatever the parent env holds.
    const saved = {
      costmap: process.env.LITELLM_LOCAL_MODEL_COST_MAP,
      httpsProxy: process.env.HTTPS_PROXY,
      httpsProxyLower: process.env.https_proxy,
      httpProxy: process.env.HTTP_PROXY,
      httpProxyLower: process.env.http_proxy,
    };
    try {
      process.env.LITELLM_LOCAL_MODEL_COST_MAP = "false";
      process.env.HTTPS_PROXY = "http://127.0.0.1:1";
      process.env.https_proxy = "http://127.0.0.1:1";
      process.env.HTTP_PROXY = "http://127.0.0.1:1";
      process.env.http_proxy = "http://127.0.0.1:1";
      const result = realCommandRunner("python3", [
        "-c",
        "import json,os; print(json.dumps({'costmap': os.environ.get('LITELLM_LOCAL_MODEL_COST_MAP'), 'HTTPS_PROXY': os.environ.get('HTTPS_PROXY'), 'https_proxy': os.environ.get('https_proxy'), 'HTTP_PROXY': os.environ.get('HTTP_PROXY'), 'http_proxy': os.environ.get('http_proxy'), 'NO_PROXY': os.environ.get('NO_PROXY'), 'no_proxy': os.environ.get('no_proxy')}))",
      ]);
      expect(result.status).toBe(0);
      const seen = JSON.parse(result.stdout.trim()) as Record<string, string | null>;
      expect(seen.costmap).toBe("true");
      expect(seen.HTTPS_PROXY).toBeNull();
      expect(seen.https_proxy).toBeNull();
      expect(seen.HTTP_PROXY).toBeNull();
      expect(seen.http_proxy).toBeNull();
      expect(seen.NO_PROXY).toBe("localhost,127.0.0.1,::1");
      expect(seen.no_proxy).toBe("localhost,127.0.0.1,::1");
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        const name =
          key === "costmap"
            ? "LITELLM_LOCAL_MODEL_COST_MAP"
            : key === "httpsProxy"
              ? "HTTPS_PROXY"
              : key === "httpsProxyLower"
                ? "https_proxy"
                : key === "httpProxy"
                  ? "HTTP_PROXY"
                  : "http_proxy";
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it("doctorEnv agrees with the adapter sanitizedEnv on the offline contract", () => {
    // FIX-R2: the two env builders must not drift apart — a drift in
    // either one silently reopens a network path. Both force the
    // cost-map var, strip the same proxy names, and pin NO_PROXY.
    const doctor = doctorEnv();
    const adapter = sanitizedEnv();
    expect(doctor.LITELLM_LOCAL_MODEL_COST_MAP).toBe("true");
    expect(adapter.LITELLM_LOCAL_MODEL_COST_MAP).toBe("true");
    for (const name of [
      "HTTP_PROXY",
      "HTTPS_PROXY",
      "http_proxy",
      "https_proxy",
      "ALL_PROXY",
      "all_proxy",
    ]) {
      expect(doctor[name]).toBeUndefined();
      expect(adapter[name]).toBeUndefined();
    }
    expect(doctor.NO_PROXY).toBe(adapter.NO_PROXY);
    expect(doctor.no_proxy).toBe(adapter.no_proxy);
  });

  it("real doctor through the built CLI exits 0 with a hostile parent env", { timeout: 60_000 }, async () => {
    // FIX-R2 (P0-R2-01): the user runs `npm run doctor` with whatever
    // env their shell holds. The doctor must still pass with the cost-map
    // var forced off and dead proxies in the parent env. NOTE: this
    // guards the fixed behaviour; the OS-level proof that doctor makes
    // zero external connects is the doctor phase of `verify:offline`
    // (strace audit), not this test.
    const result = spawnSync(
      "node",
      [join(SOURCE_DIR, "dist", "cli", "main.js"), "doctor"],
      {
        cwd: SOURCE_DIR,
        encoding: "utf-8",
        env: {
          ...process.env,
          LITELLM_LOCAL_MODEL_COST_MAP: "false",
          HTTPS_PROXY: "http://127.0.0.1:1",
          https_proxy: "http://127.0.0.1:1",
          HTTP_PROXY: "http://127.0.0.1:1",
          http_proxy: "http://127.0.0.1:1",
        },
      },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("doctor PASS");
  });
});

describe("verify-report / compare via runCli", () => {
  it("verify-report accepts a synthetic run report and rejects a tampered one", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pc-cli-"));
    const goodPath = join(dir, "good.json");
    writeFileSync(goodPath, serializeReport(syntheticReport("pc-a", false)), "utf-8");
    const good = await captureRun(["verify-report", goodPath]);
    expect(good.code).toBe(0);
    expect(good.text).toContain("verify-report PASS");

    const bad = syntheticReport("pc-a", false);
    bad.summary.pass = 42;
    const badPath = join(dir, "bad.json");
    writeFileSync(badPath, serializeReport(bad), "utf-8");
    const badResult = await captureRun(["verify-report", badPath]);
    expect(badResult.code).toBe(1);
    expect(badResult.text).toContain("verify-report FAIL");
  });

  it("verify-report on a missing file exits 2", async () => {
    const { code } = await captureRun([
      "verify-report",
      join(tmpdir(), "pc-does-not-exist-12345.json"),
    ]);
    expect(code).toBe(2);
  });

  it("compare of two identical verdict sets exits 0; a verdict change exits 1", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pc-cli-"));
    const beforePath = join(dir, "before.json");
    const afterPath = join(dir, "after.json");
    writeFileSync(beforePath, serializeReport(syntheticReport("pc-a", false)), "utf-8");
    writeFileSync(afterPath, serializeReport(syntheticReport("pc-b", false)), "utf-8");
    const same = await captureRun([
      "compare",
      "--before",
      beforePath,
      "--after",
      afterPath,
    ]);
    expect(same.code).toBe(0);
    expect(same.text).toContain("IDENTICAL");

    writeFileSync(afterPath, serializeReport(syntheticReport("pc-b", true)), "utf-8");
    const diff = await captureRun([
      "compare",
      "--before",
      beforePath,
      "--after",
      afterPath,
    ]);
    expect(diff.code).toBe(1);
    expect(diff.text).toContain("DIFFERENT");
    expect(diff.text).toContain("OPENAI-DROP-01");
    expect(diff.text).toContain("PASS → CONTRACT_VIOLATION");
  });
});

describe("mutations command", () => {
  it("detects 18/18 and exits 0", { timeout: 60_000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "pc-cli-"));
    const outPath = join(dir, "mutations.json");
    const { code, text } = await captureRun(["mutations", "--out", outPath]);
    expect(code).toBe(0);
    expect(text).toContain("detected 18/18");
    expect(text).toContain("mutations PASS");
    expect(existsSync(outPath)).toBe(true);
    expect(existsSync(outPath.replace(/\.json$/, ".md"))).toBe(true);
    const parsed = JSON.parse(readFileSync(outPath, "utf-8")) as unknown;
    expect(validateReport(parsed).ok).toBe(true);
  });
});

describe("live run", () => {
  it("openai-node subset: 10/10 live fixtures PASS through the real SDK", { timeout: 120_000 }, async () => {
    const result = await runLiveCoreSuite(PROJECT_ROOT, {
      adapterFilter: "openai-node",
      runId: "pc-test-openai",
      generatedAtUtc: "2026-12-04T09:00:00.000Z",
    });
    expect(result.verdicts).toHaveLength(10);
    expect(result.verdicts.every((v) => v.verdict === "PASS")).toBe(true);
    expect(result.entries).toHaveLength(10);
    expect(result.adapters).toEqual([
      { id: "openai-node", sdkName: "openai", sdkVersion: "7.69.0" },
    ]);
    for (const entry of result.entries) {
      expect(entry.observation).not.toBeNull();
      expect(entry.durationMs).toBeGreaterThanOrEqual(0);
    }
  });

  it("run --adapter openai-node via runCli writes a valid report and exits 0", { timeout: 120_000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "pc-cli-"));
    const outPath = join(dir, "run.json");
    const { code, text } = await captureRun([
      "run",
      "--suite",
      "core",
      "--adapter",
      "openai-node",
      "--out",
      outPath,
    ]);
    expect(code).toBe(0);
    expect(text).toContain("10 PASS");
    expect(text).toContain("status PASS");
    expect(existsSync(outPath)).toBe(true);
    const parsed = JSON.parse(readFileSync(outPath, "utf-8")) as unknown;
    expect(validateReport(parsed).ok).toBe(true);
  });
});
```
END FILE: 04_source/src/cli/cli.test.ts

## 04_source/src/cli/doctor.ts

- SHA-256: `85cdaa52d1a7f34c648e8134f9ffadcae4932d69d6aa53e15194f9009e0dd5aa`
- Bytes: 7801

START FILE: 04_source/src/cli/doctor.ts
```ts
/**
 * P040 ProviderContract — `doctor` environment checks (T009).
 *
 * PROJECT_BOOK.md §4 step 1: confirm Node, Python, lock files and
 * local ports are usable before running a suite. Each check returns a
 * pass/fail row; `doctor` exits 0 only when every check passes.
 *
 * Checks:
 * - node version >= 24 (plan §1.7)
 * - npm available
 * - python3 available, version >= 3.12 (LiteLLM runner, plan §1.7;
 *   bare `python` does not exist on this VM — python3 is the entry)
 * - venv python exists (`adapters/litellm-python/.venv/bin/python`)
 * - litellm importable in the venv (pinned version printed)
 * - lock files present (`package-lock.json`,
 *   `adapters/litellm-python/requirements.lock`)
 * - loopback port bindable (a Mock Provider starts and closes on
 *   127.0.0.1)
 *
 * The command runner is injectable so tests can stub process spawns
 * without touching the real environment.
 *
 * FIX-R2 (P0-R2-01): every subprocess spawned by the real runner gets
 * an isolated environment (see `doctorEnv()`). The litellm import
 * check used to inherit the caller's environment, so `import litellm`
 * fetched the remote model cost map from raw.githubusercontent.com —
 * a real external request from production code, violating the §11
 * zero-external-requests rule (R2 clean-room Run 2: the check failed
 * while the import fetched remote for 17.4 s). The adapter runner
 * already isolated its own subprocesses via `sanitizedEnv()` in
 * `src/adapters/litellm/litellm-adapter.ts`; doctor is now held to
 * the same contract, and the CLI tests pin the two to agree.
 */

import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createMockProvider } from "../mock-provider/mock-provider.js";

export interface DoctorCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface CommandResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

export type CommandRunner = (
  command: string,
  args: string[],
) => CommandResult;

/**
 * Isolated subprocess environment for every command the doctor runs
 * (FIX-R2, P0-R2-01). Mirrors `sanitizedEnv()` in
 * `src/adapters/litellm/litellm-adapter.ts` — the two must agree on
 * the offline contract (see the CLI tests), so a drift in either one
 * fails the suite instead of silently reopening a network path:
 * - no proxy variables, so no subprocess can route out through a
 *   caller-configured proxy;
 * - NO_PROXY loopback-only;
 * - `LITELLM_LOCAL_MODEL_COST_MAP` FORCED to "true" (not merely
 *   defaulted): litellm fetches its model cost map from
 *   raw.githubusercontent.com on import unless this is set, and the
 *   caller may have it set to "false" or unset. Forcing it here is
 *   what makes `import litellm` local-only.
 * The function is exported so tests can pin the contract without
 * spawning a process.
 */
export function doctorEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  for (const name of [
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "http_proxy",
    "https_proxy",
    "ALL_PROXY",
    "all_proxy",
  ]) {
    delete env[name];
  }
  env["NO_PROXY"] = "localhost,127.0.0.1,::1";
  env["no_proxy"] = "localhost,127.0.0.1,::1";
  env["LITELLM_LOCAL_MODEL_COST_MAP"] = "true";
  return env;
}

export const realCommandRunner: CommandRunner = (command, args) => {
  const result = spawnSync(command, args, {
    encoding: "utf-8",
    env: doctorEnv(),
  });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
};

function parseVersion(text: string): [number, number, number] | null {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text);
  if (match === null) return null;
  return [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ];
}

function versionAtLeast(
  actual: [number, number, number],
  required: [number, number, number],
): boolean {
  for (let i = 0; i < 3; i += 1) {
    const a = actual[i] as number;
    const r = required[i] as number;
    if (a !== r) return a > r;
  }
  return true;
}

/**
 * Run every doctor check. `sourceDir` is `04_source/` (lock files and
 * the litellm venv live under it). The loopback check is always real
 * (it proves a port can be bound here and now).
 */
export async function runDoctorChecks(
  sourceDir: string,
  runCommand: CommandRunner = realCommandRunner,
): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = [];

  const nodeVersion = parseVersion(process.version);
  checks.push({
    name: "node >= 24",
    ok: nodeVersion !== null && versionAtLeast(nodeVersion, [24, 0, 0]),
    detail: `node ${process.version}`,
  });

  const npm = runCommand("npm", ["-v"]);
  checks.push({
    name: "npm available",
    ok: npm.status === 0 && npm.stdout.trim().length > 0,
    detail:
      npm.status === 0 ? `npm ${npm.stdout.trim()}` : `npm -v failed (exit ${npm.status})`,
  });

  const python = runCommand("python3", ["--version"]);
  const pythonVersion = parseVersion(python.stdout + python.stderr);
  checks.push({
    name: "python3 >= 3.12",
    ok: python.status === 0 && pythonVersion !== null && versionAtLeast(pythonVersion, [3, 12, 0]),
    detail:
      python.status === 0
        ? (python.stdout + python.stderr).trim()
        : `python3 --version failed (exit ${python.status})`,
  });

  const venvPython = `${sourceDir}/adapters/litellm-python/.venv/bin/python`;
  checks.push({
    name: "litellm venv python exists",
    ok: existsSync(venvPython),
    detail: venvPython,
  });

  if (existsSync(venvPython)) {
    // Import-only check: the pinned litellm exposes no __version__
    // attribute (lazy __getattr__ raises AttributeError for it), so
    // a successful bare import is the check — the runner (T006)
    // reads the version from requirements.lock instead.
    const litellm = runCommand(venvPython, [
      "-c",
      "import litellm; print('litellm ok')",
    ]);
    checks.push({
      name: "litellm importable in venv",
      ok: litellm.status === 0,
      detail:
        litellm.status === 0
          ? "litellm imports OK"
          : `import litellm failed (exit ${litellm.status}): ${litellm.stderr.trim().slice(0, 200)}`,
    });
  } else {
    checks.push({
      name: "litellm importable in venv",
      ok: false,
      detail: "skipped — venv python missing",
    });
  }

  const packageLock = `${sourceDir}/package-lock.json`;
  checks.push({
    name: "package-lock.json present",
    ok: existsSync(packageLock),
    detail: packageLock,
  });

  const requirementsLock = `${sourceDir}/adapters/litellm-python/requirements.lock`;
  checks.push({
    name: "requirements.lock present",
    ok: existsSync(requirementsLock),
    detail: requirementsLock,
  });

  try {
    const mock = await createMockProvider();
    checks.push({
      name: "loopback port bindable",
      ok: true,
      detail: `mock provider bound ${mock.baseUrl}`,
    });
    await mock.close();
  } catch (error) {
    checks.push({
      name: "loopback port bindable",
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }

  return checks;
}

/** Render the doctor checklist as text. */
export function renderDoctorChecks(checks: DoctorCheck[]): string {
  const lines = ["doctor:"];
  for (const check of checks) {
    lines.push(`  ${check.ok ? "PASS" : "FAIL"} ${check.name} — ${check.detail}`);
  }
  const failed = checks.filter((c) => !c.ok).length;
  lines.push(
    failed === 0
      ? `doctor PASS — ${checks.length}/${checks.length} checks`
      : `doctor FAIL — ${failed} of ${checks.length} checks failed`,
  );
  return lines.join("\n");
}
```
END FILE: 04_source/src/cli/doctor.ts

## 04_source/src/cli/live-runner.ts

- SHA-256: `9a7c2df750640184c63e12670add00c652f987df1ab69b525bcdd8b6e94df309`
- Bytes: 8754

START FILE: 04_source/src/cli/live-runner.ts
```ts
/**
 * P040 ProviderContract — live suite runner (T009).
 *
 * Executes the fixed core suite (30 clean fixtures) through the REAL
 * adapters against the loopback Mock Provider and judges every run
 * with the independent T008 Oracle (`judgeFixture`). This is NOT a
 * replay of the frozen T004–T006 captures: every fixture issues a
 * live SDK call (OpenAI JS SDK, Vercel AI SDK, or the LiteLLM Python
 * runner) and the wire request is captured fresh from that call.
 *
 * Wiring (same pattern the adapter suites use):
 * - One Mock Provider for the whole run; a mutable `currentResponse`
 *   serves the running fixture's synthetic response from its golden
 *   file (success / refusal / incomplete / Provider Error envelopes).
 * - NOT_APPLICABLE fixtures are never run through an adapter — no
 *   request is ever made for them; the Oracle judges a null
 *   observation, exactly as `runCleanSuite` does for frozen captures.
 * - Exactly one loopback request per adapter run (retries disabled in
 *   every adapter); a different count is a fail-closed HARNESS_ERROR,
 *   never silently accepted.
 * - An adapter that throws before the wire is a harness failure: the
 *   fixture is judged with a null observation (HARNESS_ERROR) and the
 *   error message is recorded on the report entry.
 *
 * Serial execution only (VM memory is tight; the LiteLLM runner
 * re-imports litellm per fixture, ~6s each).
 */

import {
  loadCleanFixtures,
  loadGoldenFile,
  type ContractFixture,
} from "../core/fixture-schema.js";
import {
  ADAPTER_IDS,
  type AdapterId,
  type GoldenFile,
  type WireObservation,
} from "../core/types.js";
import { createMockProvider, type MockProvider } from "../mock-provider/mock-provider.js";
import { createOpenAIAdapterRunner, readOpenAISdkVersion } from "../adapters/openai/openai-adapter.js";
import {
  createVercelAnthropicAdapterRunner,
  readSdkVersion,
} from "../adapters/vercel-anthropic/vercel-anthropic-adapter.js";
import {
  createLitellmAdapterRunner,
  readLitellmSdkVersion,
} from "../adapters/litellm/litellm-adapter.js";
import { judgeFixture, type OracleVerdict } from "../oracle/oracle.js";
import type { ReportAdapter, RunReportEntry } from "../report/report.js";
import { buildReportEntry, droppedIntentFieldsForFixture } from "../report/report.js";

export interface LiveSuiteResult {
  /** Oracle verdicts, sorted by fixture_id. */
  verdicts: OracleVerdict[];
  /** Report entries (one per fixture), sorted by fixture_id. */
  entries: RunReportEntry[];
  /** Adapter identities for the adapters that ran. */
  adapters: ReportAdapter[];
  /** Wall time of the whole suite, milliseconds. */
  durationMs: number;
}

export interface LiveSuiteOptions {
  /** When set, only this adapter's fixtures run. */
  adapterFilter?: AdapterId;
  runId: string;
  generatedAtUtc: string;
}

interface AdapterHandle {
  id: AdapterId;
  sdkName: string;
  sdkVersion: string;
  run: (
    fixture: ContractFixture,
    localEndpoint: string,
  ) => Promise<WireObservation>;
}

function loadGoldens(projectRoot: string): Record<AdapterId, GoldenFile> {
  const goldens = {} as Record<AdapterId, GoldenFile>;
  for (const adapterId of ADAPTER_IDS) {
    const { golden, result } = loadGoldenFile(
      `${projectRoot}/05_tests/golden/${adapterId}.json`,
    );
    if (!result.ok) {
      throw new Error(
        `golden file ${adapterId}.json is invalid: ${result.errors.join("; ")}`,
      );
    }
    goldens[adapterId] = golden;
  }
  return goldens;
}

/**
 * Run the fixed core suite live. `projectRoot` is the P040 project
 * root (fixtures + goldens live under it). Throws only when the suite
 * cannot start at all (bad fixtures / goldens / mock bind failure);
 * per-fixture failures are recorded as HARNESS_ERROR verdicts.
 */
export async function runLiveCoreSuite(
  projectRoot: string,
  options: LiveSuiteOptions,
): Promise<LiveSuiteResult> {
  const startedAt = Date.now();
  const { fixtures, failures } = loadCleanFixtures(
    `${projectRoot}/05_tests/fixtures/clean`,
  );
  if (failures.length > 0) {
    throw new Error(
      `clean fixture validation failures: ${JSON.stringify(failures)}`,
    );
  }
  if (fixtures.length !== 30) {
    throw new Error(
      `clean fixture count is ${fixtures.length}, expected 30`,
    );
  }
  const goldens = loadGoldens(projectRoot);
  const selected = fixtures
    .filter(
      (fixture) =>
        options.adapterFilter === undefined ||
        fixture.adapter_id === options.adapterFilter,
    )
    .sort((a, b) => (a.fixture_id < b.fixture_id ? -1 : 1));

  let currentResponse: { status: number; body: Record<string, unknown> } | null =
    null;
  const mock: MockProvider = await createMockProvider({
    respond: () => currentResponse,
  });

  // Adapter runners, created once; the LiteLLM runner closes over the
  // mock's latest capture because its HTTP request is issued by the
  // Python subprocess, not by Node (T006 driver contract).
  const handles = new Map<AdapterId, AdapterHandle>([
    [
      "openai-node",
      {
        id: "openai-node",
        sdkName: "openai",
        sdkVersion: readOpenAISdkVersion(),
        run: createOpenAIAdapterRunner().run,
      },
    ],
    [
      "vercel-ai-anthropic",
      {
        id: "vercel-ai-anthropic",
        sdkName: "@ai-sdk/anthropic",
        sdkVersion: readSdkVersion("@ai-sdk/anthropic"),
        run: createVercelAnthropicAdapterRunner().run,
      },
    ],
    [
      "litellm-zai",
      {
        id: "litellm-zai",
        sdkName: "litellm",
        sdkVersion: readLitellmSdkVersion(),
        run: createLitellmAdapterRunner(
          () => mock.requests[mock.requests.length - 1],
        ).run,
      },
    ],
  ]);

  const verdicts: OracleVerdict[] = [];
  const entries: RunReportEntry[] = [];
  try {
    for (const fixture of selected) {
      const fixtureStartedAt = Date.now();
      const golden = goldens[fixture.adapter_id];
      const contract = golden.contracts[fixture.fixture_id] ?? null;
      const handle = handles.get(fixture.adapter_id);
      if (handle === undefined) {
        throw new Error(`no adapter runner for ${fixture.adapter_id}`);
      }

      let observation: WireObservation | null = null;
      let harnessError: string | undefined;
      if (fixture.expected.expectedVerdict === "NOT_APPLICABLE") {
        // No request is ever made for a NOT_APPLICABLE fixture.
        observation = null;
      } else {
        const synthetic =
          golden.syntheticResponses[fixture.syntheticResponseId];
        if (synthetic === undefined) {
          throw new Error(
            `missing synthetic response ${fixture.syntheticResponseId} for ${fixture.fixture_id}`,
          );
        }
        const requestsBefore = mock.requests.length;
        currentResponse = { status: synthetic.status, body: synthetic.body };
        try {
          observation = await handle.run(fixture, mock.baseUrl);
          const made = mock.requests.length - requestsBefore;
          if (made !== 1) {
            // Retries are disabled in every adapter; anything other
            // than exactly one loopback request is a harness failure.
            harnessError =
              `adapter ${fixture.adapter_id} made ${made} loopback requests for ` +
              `${fixture.fixture_id} (expected exactly 1)`;
            observation = null;
          }
        } catch (error) {
          harnessError =
            error instanceof Error ? error.message : String(error);
          observation = null;
        } finally {
          currentResponse = null;
        }
      }

      const verdict = judgeFixture({ fixture, golden: contract, observation });
      verdicts.push(verdict);
      entries.push(
        buildReportEntry({
          verdict,
          sdkVersion: handle.sdkVersion,
          observation,
          durationMs: Date.now() - fixtureStartedAt,
          runId: options.runId,
          generatedAtUtc: options.generatedAtUtc,
          harnessError,
          // T013/F-04 (ADR-017): surface dropped intent fields on the
          // entry so a PASS never silently hides a dropped `strict`.
          droppedIntentFields: droppedIntentFieldsForFixture({
            adapterId: fixture.adapter_id,
            strict: fixture.intent.strict,
          }),
        }),
      );
    }
  } finally {
    await mock.close();
  }

  const adapters: ReportAdapter[] = [...handles.values()]
    .filter((handle) => selected.some((f) => f.adapter_id === handle.id))
    .map((handle) => ({
      id: handle.id,
      sdkName: handle.sdkName,
      sdkVersion: handle.sdkVersion,
    }));

  return {
    verdicts,
    entries,
    adapters,
    durationMs: Date.now() - startedAt,
  };
}
```
END FILE: 04_source/src/cli/live-runner.ts

## 04_source/src/s0/s0-types.ts

- SHA-256: `5e34569cda481eb833581025fbf433ca995cb5bfbebb8bd5d4b8e5101c4e54f0`
- Bytes: 1698

START FILE: 04_source/src/s0/s0-types.ts
```ts
/**
 * P040 ProviderContract — S0 shared types (T002).
 *
 * S0-local only. The canonical contract types (`src/core/types.ts`) are
 * owned by T003; nothing here pre-empts them.
 */

import type { WireCapture } from "../mock-provider/mock-provider.js";

export type { WireCapture };

export type S0AdapterId = "openai-node" | "vercel-ai-anthropic" | "litellm-zai";

export interface AdapterObservation {
  adapterId: S0AdapterId;
  sdkName: string;
  sdkVersion: string;
  model: string;
  /** The single request this adapter's real SDK call produced, if any. */
  capture: WireCapture | null;
  /** The synthetic payload as parsed back by the real SDK. */
  parsedContent: string | null;
  finishReason: string | null;
  error: { type: string; message: string } | null;
}

export interface FetchLogEntry {
  method: string;
  url: string;
}

export interface NetworkAudit {
  method: string;
  /** Every URL the Node adapters fetched (in-process fetch wrapper). */
  fetchLog: FetchLogEntry[];
  /** Fetch-log URLs whose host is not loopback. Must be 0. */
  fetchExternalCount: number;
  /** OS-level strace connect audit (filled in by scripts/verify-s0.mjs). */
  strace: {
    available: boolean;
    logPath: string | null;
    totalConnects: number | null;
    nonLoopbackConnects: string[];
  };
  /** Occurrences of real-vendor hostnames in the machine logs. Must be 0. */
  externalHostnameHits: number;
  externalRequests: number;
}

export interface S0Report {
  schemaVersion: "provider-contract.s0-report/v1";
  status: "S0 PASS" | "S0 FAIL / STOP";
  generatedAtUtc: string;
  baseCommit: string;
  adapters: AdapterObservation[];
  networkAudit: NetworkAudit;
  notes: string[];
}
```
END FILE: 04_source/src/s0/s0-types.ts

## 04_source/src/s0/adapters.ts

- SHA-256: `9ce1ea1f6a48d00a9de9a92284337b958eafdb6a1761c55b44df2a9b640cf1cf`
- Bytes: 5695

START FILE: 04_source/src/s0/adapters.ts
```ts
/**
 * P040 ProviderContract — S0 real-SDK adapter smoke calls (T002).
 *
 * Each function drives ONE real SDK through its PUBLIC configuration only:
 * - OpenAI JS SDK: public `baseURL` (+ injected `fetch`, a public option).
 * - Vercel AI SDK Anthropic provider: public `baseURL` (+ injected `fetch`).
 * - LiteLLM Python: public `api_base` (see adapters/litellm-python/s0_runner.py).
 *
 * No private monkeypatch, no unpublished internal API, no modification of
 * third-party SDK source. All keys are the fixed fake value below; no real
 * model is contacted — every request goes to the loopback Mock Provider.
 */

import { readFileSync } from "node:fs";
import OpenAI from "openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, Output, jsonSchema } from "ai";
import type {
  AdapterObservation,
  FetchLogEntry,
} from "./s0-types.js";
import { SYNTHETIC_CONTENT } from "../mock-provider/mock-provider.js";

/** Fixed fake key for every S0 call. Never a real key (none exists here). */
export const FAKE_API_KEY = "sk-fake-s0-providercontract";

export const OPENAI_MODEL = "gpt-4o-mini";
export const ANTHROPIC_MODEL = "claude-sonnet-4-5-20250929";
export const ZAI_MODEL = "zai/glm-5.3";

export const ANSWER_SCHEMA = {
  type: "object",
  properties: { answer: { type: "string" } },
  required: ["answer"],
  additionalProperties: false,
} as const;

/** Read an installed SDK's version from its own package.json. */
export function readSdkVersion(packageName: string): string {
  const url = new URL(
    `../../node_modules/${packageName}/package.json`,
    import.meta.url,
  );
  const pkg = JSON.parse(readFileSync(url, "utf8")) as { version: string };
  return pkg.version;
}

/**
 * Public `fetch` injection that records every outbound request URL.
 * This is the Node-side egress log for the network audit: if any adapter
 * tried to reach a real vendor, its URL would appear here.
 */
export function makeLoggingFetch(log: FetchLogEntry[]): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method =
      init?.method ?? (typeof input !== "string" && !(input instanceof URL) ? input.method : "GET");
    log.push({ method, url });
    return fetch(input, init);
  }) as typeof fetch;
}

function errorOf(e: unknown): { type: string; message: string } {
  if (e instanceof Error) return { type: e.name, message: e.message.slice(0, 500) };
  return { type: "UnknownError", message: String(e).slice(0, 500) };
}

/** OpenAI JS SDK via public `baseURL` — json_schema structured output. */
export async function runOpenAIAdapter(
  baseUrl: string,
  fetchLog: FetchLogEntry[],
): Promise<AdapterObservation> {
  const observation: AdapterObservation = {
    adapterId: "openai-node",
    sdkName: "openai",
    sdkVersion: readSdkVersion("openai"),
    model: OPENAI_MODEL,
    capture: null,
    parsedContent: null,
    finishReason: null,
    error: null,
  };
  try {
    const client = new OpenAI({
      apiKey: FAKE_API_KEY,
      baseURL: `${baseUrl}/v1`,
      fetch: makeLoggingFetch(fetchLog),
    });
    const response = await client.chat.completions.create({
      model: OPENAI_MODEL,
      messages: [{ role: "user", content: "Answer with JSON." }],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "answer",
          strict: true,
          schema: ANSWER_SCHEMA,
        },
      },
    });
    observation.parsedContent = response.choices[0]?.message.content ?? null;
    observation.finishReason = response.choices[0]?.finish_reason ?? null;
  } catch (e) {
    observation.error = errorOf(e);
  }
  return observation;
}

/**
 * Vercel AI SDK Anthropic provider via public `baseURL` — native
 * structured output through `generateText` + `Output.object` (the
 * non-deprecated structured-output entry point in ai 7.x; `generateObject`
 * is deprecated in this version).
 */
export async function runVercelAnthropicAdapter(
  baseUrl: string,
  fetchLog: FetchLogEntry[],
): Promise<AdapterObservation> {
  const observation: AdapterObservation = {
    adapterId: "vercel-ai-anthropic",
    sdkName: "@ai-sdk/anthropic",
    sdkVersion: readSdkVersion("@ai-sdk/anthropic"),
    model: ANTHROPIC_MODEL,
    capture: null,
    parsedContent: null,
    finishReason: null,
    error: null,
  };
  try {
    const anthropic = createAnthropic({
      apiKey: FAKE_API_KEY,
      // The provider appends `/messages` to baseURL; passing the `/v1`
      // prefix reproduces the real Anthropic endpoint shape
      // (POST /v1/messages) against the loopback mock.
      baseURL: `${baseUrl}/v1`,
      fetch: makeLoggingFetch(fetchLog),
    });
    const result = await generateText({
      model: anthropic(ANTHROPIC_MODEL),
      prompt: "Answer with JSON.",
      output: Output.object({
        schema: jsonSchema(ANSWER_SCHEMA),
      }),
    });
    observation.parsedContent =
      result.output === undefined ? null : JSON.stringify(result.output);
    observation.finishReason = result.finishReason ?? null;
  } catch (e) {
    observation.error = errorOf(e);
  }
  return observation;
}

/** Shared S0 expectation: the SDK must parse back the synthetic payload. */
export function parsedContentMatches(observation: AdapterObservation): boolean {
  if (observation.parsedContent === null) return false;
  try {
    return (
      JSON.stringify(JSON.parse(observation.parsedContent)) ===
      JSON.stringify(JSON.parse(SYNTHETIC_CONTENT))
    );
  } catch {
    return observation.parsedContent === SYNTHETIC_CONTENT;
  }
}
```
END FILE: 04_source/src/s0/adapters.ts

## 04_source/src/s0/verify-s0.ts

- SHA-256: `7347073297af34efd88b5dc2e6e4de1754cd7b53704035f2e8a7e90431610d06`
- Bytes: 11321

START FILE: 04_source/src/s0/verify-s0.ts
```ts
/**
 * P040 ProviderContract — S0 verifier (T002).
 *
 * Orchestrates the S0 hard gate: starts the loopback-only Mock Provider,
 * drives each of the three real SDK adapters at it through PUBLIC config
 * only, and checks that every adapter's request was captured and its
 * synthetic response was parsed back by the real SDK.
 *
 * Exit 0 = S0 PASS (3/3 captured + parsed, 0 external requests).
 * Exit 1 = S0 FAIL / STOP (see the report for which adapter failed and why).
 *
 * Run via `npm run verify:s0` (scripts/verify-s0.mjs), which builds first
 * and adds the OS-level strace connect audit on top of the in-process
 * fetch-log audit done here.
 */

import { spawn, execFileSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createMockProvider,
  SYNTHETIC_CONTENT,
  type WireCapture,
} from "../mock-provider/mock-provider.js";
import {
  FAKE_API_KEY,
  ZAI_MODEL,
  parsedContentMatches,
  runOpenAIAdapter,
  runVercelAnthropicAdapter,
} from "./adapters.js";
import type {
  AdapterObservation,
  FetchLogEntry,
  NetworkAudit,
  S0Report,
} from "./s0-types.js";

const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);
const SOURCE_DIR = path.join(PROJECT_ROOT, "04_source");
const EVIDENCE_DIR = path.join(PROJECT_ROOT, "07_evidence", "s0");
const CAPTURES_DIR = path.join(EVIDENCE_DIR, "captures");
const LITELLM_DIR = path.join(SOURCE_DIR, "adapters", "litellm-python");
const VENV_PYTHON = path.join(LITELLM_DIR, ".venv", "bin", "python");
const S0_RUNNER = path.join(LITELLM_DIR, "s0_runner.py");

/** Real-vendor hostnames that must never appear in the machine logs. */
const EXTERNAL_HOSTNAMES = [
  "api.openai.com",
  "api.anthropic.com",
  "api.z.ai",
  "raw.githubusercontent.com",
];

/**
 * Sanitized environment for the LiteLLM runner subprocess. This is plain
 * environment configuration (the documented way httpx/litellm pick up
 * proxies), not a monkeypatch:
 * - no *_PROXY vars at all, so the runner has no egress route;
 * - NO_PROXY/no_proxy loopback-only, written WITHOUT brackets: httpx 0.29.0
 *   cannot parse bracketed IPv6 entries such as `[::1]` in this VM's
 *   no_proxy and fails every Client() construction with
 *   `Invalid port: ':1]'` (see decisions.md);
 * - LITELLM_LOCAL_MODEL_COST_MAP=true so litellm never attempts its remote
 *   model-cost-map fetch (T001 finding).
 */
export function sanitizedRunnerEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of [
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "http_proxy",
    "https_proxy",
    "ALL_PROXY",
    "all_proxy",
  ]) {
    delete env[key];
  }
  env["NO_PROXY"] = "localhost,127.0.0.1,::1";
  env["no_proxy"] = "localhost,127.0.0.1,::1";
  env["LITELLM_LOCAL_MODEL_COST_MAP"] = "true";
  return env;
}

function baseCommit(): string {
  try {
    return execFileSync("git", ["-C", PROJECT_ROOT, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "unknown";
  }
}

/** Run the LiteLLM S0 runner (venv python) against the mock endpoint. */
async function runLiteLLMAdapter(
  baseUrl: string,
): Promise<AdapterObservation> {
  const observation: AdapterObservation = {
    adapterId: "litellm-zai",
    sdkName: "litellm",
    sdkVersion: "unknown",
    model: ZAI_MODEL,
    capture: null,
    parsedContent: null,
    finishReason: null,
    error: null,
  };
  if (!existsSync(VENV_PYTHON)) {
    observation.error = {
      type: "HarnessError",
      message: `venv python missing at ${VENV_PYTHON} — rebuild per 00_control/ENVIRONMENT.md §2.2`,
    };
    return observation;
  }
  const input = JSON.stringify({
    endpoint: baseUrl,
    model: ZAI_MODEL,
    api_key: FAKE_API_KEY,
    response_format: { type: "json_object" },
    messages: [{ role: "user", content: "Answer with JSON." }],
  });

  const result = await new Promise<{ code: number | null; stdout: string; stderr: string }>(
    (resolve) => {
      const child = spawn(VENV_PYTHON, [S0_RUNNER], {
        stdio: ["pipe", "pipe", "pipe"],
        env: sanitizedRunnerEnv(),
      });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
      }, 120_000);
      timer.unref();
      child.stdout.on("data", (d: Buffer) => {
        stdout += d.toString("utf8");
      });
      child.stderr.on("data", (d: Buffer) => {
        stderr += d.toString("utf8");
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ code, stdout, stderr });
      });
      child.on("error", (e) => {
        clearTimeout(timer);
        resolve({ code: null, stdout, stderr: stderr + String(e) });
      });
      child.stdin.end(input + "\n");
    },
  );

  const lines = result.stdout.trim().split("\n").filter(Boolean);
  let parsed: Record<string, unknown> | null = null;
  for (const line of lines) {
    try {
      parsed = JSON.parse(line) as Record<string, unknown>;
    } catch {
      // Runner log lines (if any) are ignored; the last JSON line wins.
    }
  }
  if (parsed && typeof parsed["sdk_version"] === "string") {
    observation.sdkVersion = parsed["sdk_version"] as string;
  }
  if (parsed && typeof parsed["parsed_content"] === "string") {
    observation.parsedContent = parsed["parsed_content"] as string;
  }
  if (parsed && typeof parsed["finish_reason"] === "string") {
    observation.finishReason = parsed["finish_reason"] as string;
  }
  const err = parsed?.["error"] as { type?: unknown; message?: unknown } | null;
  if (err && typeof err === "object") {
    observation.error = {
      type: typeof err.type === "string" ? err.type : "RunnerError",
      message: typeof err.message === "string" ? err.message : "",
    };
  } else if (result.code !== 0) {
    observation.error = {
      type: "HarnessError",
      message: `s0_runner.py exited ${String(result.code)}: ${result.stderr.slice(0, 500)}`,
    };
  }
  return observation;
}

function isLoopbackUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "127.0.0.1" || host === "::1" || host === "localhost";
  } catch {
    return false;
  }
}

async function main(): Promise<number> {
  mkdirSync(CAPTURES_DIR, { recursive: true });
  const logPath = path.join(EVIDENCE_DIR, "verify-s0.log");
  const logStream = createWriteStream(logPath, { flags: "w" });
  const log = (line: string) => {
    console.log(line);
    logStream.write(line + "\n");
  };

  const startedAt = new Date().toISOString();
  log(`[s0] P040 S0 verification started ${startedAt}`);
  log(`[s0] base commit ${baseCommit()}`);
  log(`[s0] fake key in use (never real): ${FAKE_API_KEY.slice(0, 8)}...`);

  const fetchLog: FetchLogEntry[] = [];
  const mock = await createMockProvider();
  log(`[s0] mock provider listening on ${mock.baseUrl} (127.0.0.1 only)`);

  const observations: AdapterObservation[] = [];
  const notes: string[] = [];

  // --- OpenAI JS SDK ---
  let before = mock.requests.length;
  const openai = await runOpenAIAdapter(mock.baseUrl, fetchLog);
  attachCapture(openai, mock.requests.slice(before), "/v1/chat/completions");
  observations.push(openai);
  log(`[s0] openai-node: error=${openai.error ? openai.error.type : "none"} parsed=${JSON.stringify(openai.parsedContent)}`);

  // --- Vercel AI SDK Anthropic provider ---
  before = mock.requests.length;
  const vercel = await runVercelAnthropicAdapter(mock.baseUrl, fetchLog);
  attachCapture(vercel, mock.requests.slice(before), "/v1/messages");
  observations.push(vercel);
  log(`[s0] vercel-ai-anthropic: error=${vercel.error ? vercel.error.type : "none"} parsed=${JSON.stringify(vercel.parsedContent)}`);

  // --- LiteLLM Python (isolated runner) ---
  before = mock.requests.length;
  const litellm = await runLiteLLMAdapter(mock.baseUrl);
  attachCapture(litellm, mock.requests.slice(before), "/chat/completions");
  observations.push(litellm);
  log(`[s0] litellm-zai: sdk=${litellm.sdkVersion} error=${litellm.error ? litellm.error.type : "none"} parsed=${JSON.stringify(litellm.parsedContent)}`);

  await mock.close();

  // --- Assertions ---
  let pass = true;
  for (const obs of observations) {
    if (obs.error) {
      pass = false;
      notes.push(`${obs.adapterId}: SDK call failed (${obs.error.type}: ${obs.error.message})`);
    }
    if (!obs.capture) {
      pass = false;
      notes.push(`${obs.adapterId}: NO request captured at the mock provider`);
    }
    if (!parsedContentMatches(obs)) {
      pass = false;
      notes.push(
        `${obs.adapterId}: SDK did not parse back the synthetic payload (expected ${SYNTHETIC_CONTENT}, got ${JSON.stringify(obs.parsedContent)})`,
      );
    }
  }
  const fetchExternal = fetchLog.filter((e) => !isLoopbackUrl(e.url));
  if (fetchExternal.length > 0) {
    pass = false;
    notes.push(`Node fetch log shows ${fetchExternal.length} non-loopback URL(s)`);
  }

  // --- Evidence: per-adapter capture files ---
  for (const obs of observations) {
    writeFileSync(
      path.join(CAPTURES_DIR, `${obs.adapterId}.json`),
      JSON.stringify(obs, null, 2) + "\n",
      "utf8",
    );
  }

  const networkAudit: NetworkAudit = {
    method: "in-process fetch log (Node adapters) + strace connect audit (wrapper, if available)",
    fetchLog,
    fetchExternalCount: fetchExternal.length,
    strace: {
      available: false,
      logPath: null,
      totalConnects: null,
      nonLoopbackConnects: [],
    },
    externalHostnameHits: 0,
    externalRequests: fetchExternal.length,
  };

  const report: S0Report = {
    schemaVersion: "provider-contract.s0-report/v1",
    status: pass ? "S0 PASS" : "S0 FAIL / STOP",
    generatedAtUtc: new Date().toISOString(),
    baseCommit: baseCommit(),
    adapters: observations,
    networkAudit,
    notes,
  };
  writeFileSync(
    path.join(EVIDENCE_DIR, "s0-report.json"),
    JSON.stringify(report, null, 2) + "\n",
    "utf8",
  );
  writeFileSync(
    path.join(EVIDENCE_DIR, "network-audit.json"),
    JSON.stringify(networkAudit, null, 2) + "\n",
    "utf8",
  );

  log(`[s0] adapters captured+parsed: ${observations.filter((o) => o.capture && parsedContentMatches(o) && !o.error).length}/3`);
  log(`[s0] node fetch log: ${fetchLog.length} request(s), ${fetchExternal.length} non-loopback`);
  log(`[s0] status: ${report.status}`);
  if (!pass) {
    for (const n of notes) log(`[s0] FAIL: ${n}`);
  }
  log(`[s0] evidence: ${EVIDENCE_DIR}`);
  await new Promise<void>((r) => logStream.end(() => r()));
  return pass ? 0 : 1;
}

/** Attach the single request captured during an adapter's run (if any). */
function attachCapture(
  obs: AdapterObservation,
  captured: WireCapture[],
  expectedPath: string,
): void {
  if (captured.length === 1 && captured[0]?.path === expectedPath) {
    obs.capture = captured[0];
  } else if (captured.length > 0) {
    obs.capture = captured[0] ?? null;
    obs.error = obs.error ?? {
      type: "HarnessError",
      message: `expected exactly 1 capture at ${expectedPath}, got ${captured.length} (${captured.map((c) => c.path).join(", ")})`,
    };
  }
}

process.exitCode = await main();
```
END FILE: 04_source/src/s0/verify-s0.ts

## 04_source/src/ui/App.tsx

- SHA-256: `d2e7fbf3385ad227bcd56b7de567074daa4415c809401ff2f7e9743dda5a87be`
- Bytes: 9654

START FILE: 04_source/src/ui/App.tsx
```tsx
/**
 * P040 ProviderContract — React matrix UI root (T010, book §5).
 *
 * Loads a `provider-contract.report/v1` run report (bundled sample:
 * the live T009 core run, 28 PASS / 2 NOT_APPLICABLE, or the frozen
 * T008/T009 mutation run, 18/18 detected) or an imported JSON file.
 * Import parses + schema-validates only and never executes content.
 * Export downloads the current report as JSON and as Markdown.
 * All assets are local: no remote fonts, CDN, third-party scripts or
 * external images (§5.3). All state is deterministic data, no LLM
 * explanation is generated.
 */

import { useMemo, useRef, useState } from "react";
import type { RunReportLike } from "./types.js";
import { ADAPTER_ORDER, MODE_ORDER } from "./types.js";
import runReportData from "./data/run-report.json" with { type: "json" };
import mutationsReportData from "./data/mutations-report.json" with { type: "json" };
import goldensData from "./data/goldens.json" with { type: "json" };
import mutationsCatalogData from "./data/mutations.json" with { type: "json" };
import { parseAndValidateReport } from "./report-validate.js";
import { renderMarkdownReport } from "./report-md.js";
import { StatusBadge, StatusLegend } from "./status.js";
import { Matrix, cellEntries, type CellKey } from "./Matrix.js";
import { CellDetail } from "./CellDetail.js";
import { MutationLab } from "./MutationLab.js";
import type { GoldenAdapter, MutationCatalogEntry } from "./types.js";

const BUNDLED_CORE = runReportData as unknown as RunReportLike;
const BUNDLED_MUTATIONS = mutationsReportData as unknown as RunReportLike;
const GOLDENS = goldensData as unknown as Record<string, GoldenAdapter>;
const MUTATION_CATALOG = mutationsCatalogData as unknown as MutationCatalogEntry[];

type ReportSource = "core" | "mutations" | "imported";

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const [report, setReport] = useState<RunReportLike>(BUNDLED_CORE);
  const [source, setSource] = useState<ReportSource>("core");
  const [selectedCell, setSelectedCell] = useState<CellKey>({
    adapter: "openai-node",
    mode: "json_schema",
  });
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importOk, setImportOk] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const entriesInCell = useMemo(
    () => cellEntries(report.results, selectedCell.adapter, selectedCell.mode),
    [report, selectedCell],
  );

  const selectedEntry = useMemo(() => {
    if (entriesInCell.length === 0) return null;
    if (selectedFixtureId !== null) {
      const found = entriesInCell.find((entry) => entry.fixture_id === selectedFixtureId);
      if (found !== undefined) return found;
    }
    return entriesInCell[0] ?? null;
  }, [entriesInCell, selectedFixtureId]);

  const handleSelectCell = (cell: CellKey) => {
    setSelectedCell(cell);
    setSelectedFixtureId(null);
  };

  const loadBundled = (which: "core" | "mutations") => {
    setReport(which === "core" ? BUNDLED_CORE : BUNDLED_MUTATIONS);
    setSource(which);
    setSelectedCell({ adapter: "openai-node", mode: "json_schema" });
    setSelectedFixtureId(null);
    setImportErrors([]);
    setImportOk(null);
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const validation = parseAndValidateReport(text);
    if (!validation.ok || validation.report === null) {
      setImportErrors(validation.errors);
      setImportOk(null);
      return;
    }
    setReport(validation.report);
    setSource("imported");
    setSelectedCell({ adapter: "openai-node", mode: "json_schema" });
    setSelectedFixtureId(null);
    setImportErrors([]);
    setImportOk(
      `Imported ${file.name}: run ${validation.report.run_id}, ${validation.report.summary.total} fixtures, status ${validation.report.status}.`,
    );
  };

  const exportJson = () => {
    download(`${report.run_id}.json`, `${JSON.stringify(report, null, 2)}\n`, "application/json");
  };

  const exportMarkdown = () => {
    download(`${report.run_id}.md`, renderMarkdownReport(report), "text/markdown");
  };

  const summary = report.summary;
  const sourceLabel =
    source === "core"
      ? "Bundled sample: live core run (T009)"
      : source === "mutations"
        ? "Bundled sample: frozen mutation run (T008/T009)"
        : "Imported report file";

  return (
    <div className="app">
      <header>
        <h1>ProviderContract</h1>
        <p className="subtitle">
          Offline cross-provider structured-output contract testing — SPEC 1.0.0. Synthetic data
          only: no real model, no real API key, loopback Mock Provider only.
        </p>
        <div className="toolbar" role="toolbar" aria-label="Report actions">
          <button type="button" onClick={() => loadBundled("core")}>
            Load core run
          </button>{" "}
          <button type="button" onClick={() => loadBundled("mutations")}>
            Load mutations run
          </button>{" "}
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Import report (JSON)
          </button>{" "}
          <button type="button" onClick={exportJson}>
            Export JSON
          </button>{" "}
          <button type="button" onClick={exportMarkdown}>
            Export Markdown
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            aria-label="Import report JSON file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file !== undefined) void handleImportFile(file);
              event.target.value = "";
            }}
          />
        </div>
        <p className="source-line">
          Source: {sourceLabel} — run <code>{report.run_id}</code>, generated{" "}
          {report.generatedAtUtc}, suite <code>{report.suite}</code>, run hash{" "}
          <code>{report.runHash.slice(0, 16)}…</code>
        </p>
      </header>

      {importErrors.length > 0 ? (
        <div role="alert" className="error-box">
          <strong>Import rejected — report failed schema validation:</strong>
          <ul>
            {importErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {importOk !== null ? (
        <p role="status" className="ok-box">
          {importOk}
        </p>
      ) : null}

      <section aria-label="Run summary" className="summary-bar">
        <span>
          Adapters{" "}
          <strong>
            {new Set(report.results.map((r) => r.adapter.id)).size}/3
          </strong>
        </span>
        <span>
          {report.suite === "mutations"
            ? `Mutants ${summary.total}/18`
            : `Clean fixtures ${summary.total}/30`}
        </span>
        <span>
          Mutation catalogue{" "}
          <strong>
            {report.suite === "mutations" &&
            report.mutationSummary !== undefined
              ? `${report.mutationSummary.detected}/${report.mutationSummary.total} detected`
              : `${MUTATION_CATALOG.length} entries`}
          </strong>
        </span>
        <span>
          Offline <strong>✓</strong>
        </span>
        <span>
          Run status: <StatusBadge status={report.status} />
        </span>
        <span>
          {summary.pass} PASS · {summary.contractViolation} CONTRACT_VIOLATION ·{" "}
          {summary.expectedUnsupported} EXPECTED_UNSUPPORTED · {summary.notApplicable}{" "}
          NOT_APPLICABLE · {summary.harnessError} HARNESS_ERROR · {summary.inconclusive}{" "}
          INCONCLUSIVE
        </span>
      </section>

      <StatusLegend />

      <Matrix results={report.results} selected={selectedCell} onSelectCell={handleSelectCell} />

      {selectedEntry !== null ? (
        <CellDetail
          entry={selectedEntry}
          golden={GOLDENS[selectedEntry.adapter.id]}
          fixturesInCell={entriesInCell}
          onSelectFixture={setSelectedFixtureId}
        />
      ) : (
        <p>No fixtures in the selected cell.</p>
      )}

      <MutationLab catalog={MUTATION_CATALOG} judged={BUNDLED_MUTATIONS.results} />

      <section aria-label="Report" className="report-section">
        <h2>Report</h2>
        <p>
          Run SHA-256 (canonical verdicts): <code>{report.runHash}</code>
        </p>
        {report.selfHash !== undefined ? (
          <p>
            Report self-hash (SHA-256): <code>{report.selfHash}</code>
          </p>
        ) : null}
        <p>
          Adapters in this report:{" "}
          {report.adapters
            .map((adapter) => `${adapter.id} — ${adapter.sdkName} ${adapter.sdkVersion}`)
            .join("; ")}
        </p>
        <p className="hint">
          Import parses JSON and schema-validates it only; imported content is never executed.
          Exports are generated locally from the loaded report.
        </p>
      </section>

      <footer>
        <p>
          ProviderContract P040 · SPEC 1.0.0 · Adapters: {ADAPTER_ORDER.join(", ")} · Modes:{" "}
          {MODE_ORDER.join(", ")}
        </p>
      </footer>
    </div>
  );
}
```
END FILE: 04_source/src/ui/App.tsx

## 04_source/src/ui/Matrix.tsx

- SHA-256: `51374aa99d15e8c45b59514f000de613020f2abaef253e7722a8719fbd1692e6`
- Bytes: 5714

START FILE: 04_source/src/ui/Matrix.tsx
```tsx
/**
 * P040 ProviderContract — 3×3 adapter × mode contract matrix (T010, book §5.1).
 *
 * One cell per adapter × mode. A cell aggregates every fixture in the
 * loaded report for that pair and shows the worst verdict (never a
 * pass when any fixture in the cell failed or is unsupported / N/A).
 * On narrow screens the table becomes one card per adapter (§5.3).
 */

import {
  ADAPTER_LABELS,
  ADAPTER_ORDER,
  MODE_ORDER,
  worstVerdict,
  type AdapterId,
  type OutputMode,
  type RunReportEntryLike,
} from "./types.js";
import { StatusBadge } from "./status.js";

export interface CellKey {
  adapter: AdapterId;
  mode: OutputMode;
}

export function cellEntries(
  results: RunReportEntryLike[],
  adapter: AdapterId,
  mode: OutputMode,
): RunReportEntryLike[] {
  return results
    .filter((entry) => entry.adapter.id === adapter && entry.verdict.mode === mode)
    .sort((a, b) => a.fixture_id.localeCompare(b.fixture_id));
}

const MODE_LABELS: Record<OutputMode, string> = {
  json_schema: "json_schema",
  json_object: "json_object",
  json_tool: "json_tool",
};

export function Matrix({
  results,
  selected,
  onSelectCell,
}: {
  results: RunReportEntryLike[];
  selected: CellKey | null;
  onSelectCell: (cell: CellKey) => void;
}) {
  const renderCell = (adapter: AdapterId, mode: OutputMode) => {
    const entries = cellEntries(results, adapter, mode);
    const isSelected = selected !== null && selected.adapter === adapter && selected.mode === mode;
    if (entries.length === 0) {
      return (
        <td key={`${adapter}-${mode}`}>
          <span className="cell-empty">— No fixtures</span>
        </td>
      );
    }
    const worst = worstVerdict(entries.map((entry) => entry.status));
    const passCount = entries.filter((entry) => entry.status === "PASS").length;
    return (
      <td key={`${adapter}-${mode}`} className={isSelected ? "cell-selected" : undefined}>
        <button
          type="button"
          className="matrix-cell"
          aria-pressed={isSelected}
          aria-label={`${ADAPTER_LABELS[adapter]}, ${mode}: ${worst}, ${passCount} of ${entries.length} fixtures PASS`}
          onClick={() => onSelectCell({ adapter, mode })}
        >
          <StatusBadge status={worst} />
          <span className="cell-count">
            {passCount}/{entries.length} PASS
          </span>
        </button>
      </td>
    );
  };

  return (
    <section aria-label="Contract matrix" className="matrix-section">
      <h2>Contract matrix</h2>
      <table className="matrix" aria-label="Contract matrix table">
        <thead>
          <tr>
            <th scope="col">Adapter / Mode</th>
            {MODE_ORDER.map((mode) => (
              <th scope="col" key={mode}>
                {MODE_LABELS[mode]}
                {mode === "json_object" ? (
                  <span className="mode-note">
                    只检查 JSON 模式映射，不保证 Schema 约束
                    <br />
                    (JSON-mode mapping only — Schema adherence is not guaranteed.)
                  </span>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ADAPTER_ORDER.map((adapter) => (
            <tr key={adapter}>
              <th scope="row">
                {ADAPTER_LABELS[adapter]}
                <span className="adapter-id">{adapter}</span>
              </th>
              {MODE_ORDER.map((mode) => renderCell(adapter, mode))}
            </tr>
          ))}
        </tbody>
      </table>
      {/* Narrow-screen layout: one card per adapter (§5.3). */}
      <div className="matrix-cards" aria-label="Contract matrix, adapter cards">
        {ADAPTER_ORDER.map((adapter) => (
          <article key={adapter} className="adapter-card">
            <h3>
              {ADAPTER_LABELS[adapter]} <span className="adapter-id">{adapter}</span>
            </h3>
            <ul>
              {MODE_ORDER.map((mode) => {
                const entries = cellEntries(results, adapter, mode);
                if (entries.length === 0) {
                  return (
                    <li key={mode}>
                      <strong>{MODE_LABELS[mode]}</strong>: — No fixtures
                    </li>
                  );
                }
                const worst = worstVerdict(entries.map((entry) => entry.status));
                const passCount = entries.filter((entry) => entry.status === "PASS").length;
                const isSelected =
                  selected !== null && selected.adapter === adapter && selected.mode === mode;
                return (
                  <li key={mode}>
                    <button
                      type="button"
                      className="matrix-cell card-cell"
                      aria-pressed={isSelected}
                      aria-label={`${ADAPTER_LABELS[adapter]}, ${mode}: ${worst}, ${passCount} of ${entries.length} fixtures PASS`}
                      onClick={() => onSelectCell({ adapter, mode })}
                    >
                      <strong>{MODE_LABELS[mode]}</strong> <StatusBadge status={worst} />{" "}
                      {passCount}/{entries.length} PASS
                    </button>
                    {mode === "json_object" ? (
                      <span className="mode-note">
                        只检查 JSON 模式映射，不保证 Schema 约束 (JSON-mode mapping only — Schema
                        adherence is not guaranteed.)
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
```
END FILE: 04_source/src/ui/Matrix.tsx

## 04_source/src/ui/CellDetail.tsx

- SHA-256: `f0e906fcd414d3706dd664b645612b4de6b8676f2e331fea5cc5e9c72420068c`
- Bytes: 9266

START FILE: 04_source/src/ui/CellDetail.tsx
```tsx
/**
 * P040 ProviderContract — cell detail view (T010, book §5.1–§5.2).
 *
 * Shows, for one selected fixture: fixture / SDK version / capability
 * (mode + resolution), Expected Request vs Actual Request, the JSON
 * path diff (Oracle findings plus a recomputed expected-vs-actual
 * body diff), the Header policy diff, the synthetic response, and the
 * normalized SDK result / error. JSON diff kinds are MISSING /
 * UNEXPECTED / VALUE_CHANGED / TYPE_CHANGED; header names compare
 * case-insensitively.
 */

import { useMemo } from "react";
import type { GoldenAdapter, RunReportEntryLike } from "./types.js";
import { ADAPTER_LABELS } from "./types.js";
import { StatusBadge } from "./status.js";
import { diffHeaders, diffJson } from "./json-diff.js";

function JsonBlock({ value, label }: { value: unknown; label: string }) {
  return (
    <div className="json-block">
      <h4>{label}</h4>
      <pre>{value === undefined || value === null ? "(none)" : JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}

export function CellDetail({
  entry,
  golden,
  fixturesInCell,
  onSelectFixture,
}: {
  entry: RunReportEntryLike;
  golden: GoldenAdapter | undefined;
  fixturesInCell: RunReportEntryLike[];
  onSelectFixture: (fixtureId: string) => void;
}) {
  const contract = golden?.contracts[entry.fixture_id] ?? undefined;
  const observation = entry.observation;

  const bodyDiff = useMemo(() => {
    if (contract === undefined || contract === null || observation === null) return [];
    return diffJson(contract.body, observation.requestBody);
  }, [contract, observation]);

  const headerDiff = useMemo(() => {
    if (contract === undefined || contract === null || observation === null) return [];
    return diffHeaders(
      contract.headers ?? {},
      contract.absentHeaders ?? [],
      observation.headers,
    );
  }, [contract, observation]);

  return (
    <section aria-label="Selected cell detail" className="detail">
      <h2>
        Selected fixture: <code>{entry.fixture_id}</code>
      </h2>
      <dl className="detail-meta">
        <div>
          <dt>Adapter</dt>
          <dd>
            {ADAPTER_LABELS[entry.adapter.id]} (<code>{entry.adapter.id}</code>)
          </dd>
        </div>
        <div>
          <dt>SDK version</dt>
          <dd>{entry.adapter.sdk_version}</dd>
        </div>
        <div>
          <dt>Mode</dt>
          <dd>{entry.verdict.mode}</dd>
        </div>
        <div>
          <dt>Verdict</dt>
          <dd>
            <StatusBadge status={entry.status} />
          </dd>
        </div>
        <div>
          <dt>Normalized response class</dt>
          <dd>{entry.verdict.normalizedCategory ?? "(none — no observation)"}</dd>
        </div>
        <div>
          <dt>Adapter claim</dt>
          <dd>{entry.verdict.adapterClaim ?? "(none)"}</dd>
        </div>
        <div>
          <dt>Resolution</dt>
          <dd>{entry.verdict.resolution ?? "(none)"}</dd>
        </div>
        <div>
          <dt>Duration</dt>
          <dd>{entry.durationMs} ms</dd>
        </div>
      </dl>

      {entry.verdict.mode === "json_object" ? (
        <p className="mode-note detail-note">
          只检查 JSON 模式映射，不保证 Schema 约束 (JSON-mode mapping only — Schema adherence is
          not guaranteed.)
        </p>
      ) : null}

      {entry.droppedIntentFields !== undefined &&
      entry.droppedIntentFields.length > 0 ? (
        <p className="mode-note detail-note">
          Dropped intent: {entry.droppedIntentFields.join(", ")} — this fixture declares{" "}
          {entry.droppedIntentFields.join(", ")} but the pinned SDK has no public entry point
          for it, so the field was dropped on the wire (ADR-007). The verdict stands per the
          recorded ADR-007 exception to the blanket silent-drop rule (ADR-017); the drop is
          shown here and in the run report rather than silently passed.
        </p>
      ) : null}

      {fixturesInCell.length > 1 ? (
        <div className="fixture-picker">
          <label htmlFor="fixture-select">Fixtures in this cell:</label>{" "}
          <select
            id="fixture-select"
            value={entry.fixture_id}
            onChange={(event) => onSelectFixture(event.target.value)}
          >
            {fixturesInCell.map((candidate) => (
              <option key={candidate.fixture_id} value={candidate.fixture_id}>
                {candidate.fixture_id} — {candidate.status}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {entry.harnessError !== undefined ? (
        <p role="alert" className="error-box">
          Harness error: {entry.harnessError}
        </p>
      ) : null}

      {observation === null ? (
        <p className="na-box">
          No request was made for this fixture: the adapter does not expose this mode
          (NOT_APPLICABLE). There is no expected or actual request to compare.
        </p>
      ) : (
        <>
          <div className="request-compare">
            <JsonBlock
              value={
                contract === null || contract === undefined
                  ? "(no golden contract)"
                  : { method: contract.method, path: contract.path, body: contract.body }
              }
              label="Expected Request (golden contract)"
            />
            <JsonBlock
              value={{
                method: observation.method,
                path: observation.path,
                body: observation.requestBody,
              }}
              label="Actual Request (captured)"
            />
          </div>

          <h3>JSON path diff</h3>
          {entry.findings.length === 0 && bodyDiff.length === 0 ? (
            <p>No differences: expected and actual requests match.</p>
          ) : (
            <table className="diff-table">
              <thead>
                <tr>
                  <th scope="col">Path</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Expected</th>
                  <th scope="col">Actual</th>
                  <th scope="col">Finding code</th>
                </tr>
              </thead>
              <tbody>
                {entry.findings.map((finding, index) => (
                  <tr key={`${finding.code}-${finding.path}-${index}`}>
                    <td>
                      <code>{finding.path}</code>
                    </td>
                    <td>{finding.kind}</td>
                    <td>
                      <code>{finding.expected}</code>
                    </td>
                    <td>
                      <code>{finding.actual ?? "null"}</code>
                    </td>
                    <td>
                      <code>{finding.code}</code>
                    </td>
                  </tr>
                ))}
                {bodyDiff
                  .filter(
                    (row) =>
                      !entry.findings.some(
                        (finding) => finding.path === row.path && finding.kind === row.kind,
                      ),
                  )
                  .map((row) => (
                    <tr key={`computed-${row.path}-${row.kind}`}>
                      <td>
                        <code>{row.path}</code>
                      </td>
                      <td>{row.kind}</td>
                      <td>
                        <code>{row.expected}</code>
                      </td>
                      <td>
                        <code>{row.actual}</code>
                      </td>
                      <td>(recomputed body diff)</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          <h3>Header diff</h3>
          <p className="hint">
            Header names are case-insensitive; header values are compared strictly.
          </p>
          <table className="diff-table">
            <thead>
              <tr>
                <th scope="col">Header</th>
                <th scope="col">Expected</th>
                <th scope="col">Actual</th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              {headerDiff.map((row) => (
                <tr key={row.name}>
                  <td>
                    <code>{row.name}</code>
                  </td>
                  <td>
                    <code>{row.expected ?? "(any)"}</code>
                  </td>
                  <td>
                    <code>{row.actual ?? "(absent)"}</code>
                  </td>
                  <td>{row.result}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Synthetic response</h3>
          <JsonBlock
            value={{ status: observation.responseStatus, body: observation.responseBody }}
            label={`Synthetic response — HTTP ${observation.responseStatus}`}
          />

          <h3>Normalized SDK result / error</h3>
          <JsonBlock value={observation.normalizedResult ?? "(none)"} label="Normalized result" />
          <JsonBlock value={observation.normalizedError ?? "(none)"} label="Normalized error" />
        </>
      )}
    </section>
  );
}
```
END FILE: 04_source/src/ui/CellDetail.tsx

## 04_source/src/ui/MutationLab.tsx

- SHA-256: `780d731f9e9c8e51db9b8718319f2c11d9ea3d9fd80133e0fde35a4eebd594a5`
- Bytes: 7122

START FILE: 04_source/src/ui/MutationLab.tsx
```tsx
/**
 * P040 ProviderContract — Mutation Lab (T010, book §5.1–§5.2, §6.6).
 *
 * Fixed selector of the 18 frozen mutations — no arbitrary code
 * execution, no free-text injection. "Inject" selects one mutation;
 * "Re-run" replays the frozen judged mutation run
 * (`mutations-report.json`, the T008 Oracle judgement over the frozen
 * mutation fixtures) for that mutation and shows whether the expected
 * finding code was produced (DETECTED) or not (MISSED). This is an
 * offline replay of frozen judged data: the UI does not execute a live
 * adapter run, and the panel says so.
 */

import { useState } from "react";
import type { MutationCatalogEntry, RunReportEntryLike } from "./types.js";
import { StatusBadge } from "./status.js";

export function MutationLab({
  catalog,
  judged,
}: {
  catalog: MutationCatalogEntry[];
  judged: RunReportEntryLike[];
}) {
  const [selectedId, setSelectedId] = useState<string>(catalog[0]?.mutation_id ?? "");
  const [injectedId, setInjectedId] = useState<string | null>(null);
  const [result, setResult] = useState<RunReportEntryLike | null>(null);
  const [ranAll, setRanAll] = useState(false);

  const selected = catalog.find((entry) => entry.mutation_id === selectedId);

  const handleInject = () => {
    setInjectedId(selectedId);
    setResult(null);
    setRanAll(false);
  };

  const handleReRun = () => {
    const id = injectedId ?? selectedId;
    const entry = judged.find((candidate) => candidate.mutation_id === id);
    setResult(entry ?? null);
    setRanAll(false);
  };

  const handleRunAll = () => {
    setRanAll(true);
    setResult(null);
    setInjectedId(null);
  };

  const detectedCount = judged.filter((entry) => {
    const expected = catalog.find((item) => item.mutation_id === entry.mutation_id)
      ?.expected_finding_code;
    return expected !== undefined && entry.findings.some((f) => f.code === expected);
  }).length;

  return (
    <section aria-label="Mutation Lab" className="mutation-lab">
      <h2>Mutation Lab</h2>
      <p>
        Fixed mutation selector only — no arbitrary code execution. Injecting a mutation replays
        the frozen judged mutation run (T008 Oracle judgement over the 18 frozen mutation
        fixtures); it does not execute a live adapter run.
      </p>
      <div className="mutation-controls">
        <label htmlFor="mutation-select">Mutation:</label>{" "}
        <select
          id="mutation-select"
          value={selectedId}
          onChange={(event) => {
            setSelectedId(event.target.value);
            setInjectedId(null);
            setResult(null);
            setRanAll(false);
          }}
        >
          {catalog.map((entry) => (
            <option key={entry.mutation_id} value={entry.mutation_id}>
              {entry.mutation_id} — {entry.adapter_id} — {entry.mutation}
            </option>
          ))}
        </select>{" "}
        <button type="button" onClick={handleInject}>
          Inject
        </button>{" "}
        <button type="button" onClick={handleReRun} disabled={injectedId === null}>
          Re-run
        </button>{" "}
        <button type="button" onClick={handleRunAll}>
          Re-run all 18
        </button>
      </div>

      {selected !== undefined ? (
        <dl className="detail-meta">
          <div>
            <dt>Selected mutation</dt>
            <dd>
              <code>{selected.mutation_id}</code>
            </dd>
          </div>
          <div>
            <dt>Adapter</dt>
            <dd>
              <code>{selected.adapter_id}</code>
            </dd>
          </div>
          <div>
            <dt>Base fixture</dt>
            <dd>
              <code>{selected.base_fixture_id}</code>
            </dd>
          </div>
          <div>
            <dt>Description</dt>
            <dd>{selected.description}</dd>
          </div>
          <div>
            <dt>Expected finding code</dt>
            <dd>
              <code>{selected.expected_finding_code}</code>
            </dd>
          </div>
          <div>
            <dt>Injected</dt>
            <dd>{injectedId === null ? "No — press Inject first." : `Yes: ${injectedId}`}</dd>
          </div>
        </dl>
      ) : null}

      {result !== null && injectedId !== null ? (
        <div className="mutation-result" role="status">
          <h3>
            Re-run result: <code>{injectedId}</code>
          </h3>
          <p>
            Verdict: <StatusBadge status={result.status} />
          </p>
          <p>
            Expected finding code{" "}
            <code>
              {
                catalog.find((item) => item.mutation_id === injectedId)
                  ?.expected_finding_code
              }
            </code>{" "}
            {result.findings.some(
              (f) =>
                f.code ===
                catalog.find((item) => item.mutation_id === injectedId)
                  ?.expected_finding_code,
            ) ? (
              <strong>— DETECTED ✓</strong>
            ) : (
              <strong>— MISSED ✕</strong>
            )}
          </p>
          <table className="diff-table">
            <thead>
              <tr>
                <th scope="col">Finding code</th>
                <th scope="col">Path</th>
                <th scope="col">Kind</th>
                <th scope="col">Expected</th>
                <th scope="col">Actual</th>
              </tr>
            </thead>
            <tbody>
              {result.findings.map((finding, index) => (
                <tr key={`${finding.code}-${index}`}>
                  <td>
                    <code>{finding.code}</code>
                  </td>
                  <td>
                    <code>{finding.path}</code>
                  </td>
                  <td>{finding.kind}</td>
                  <td>
                    <code>{finding.expected}</code>
                  </td>
                  <td>
                    <code>{finding.actual ?? "null"}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.observation !== null ? (
            <details>
              <summary>Mutated observation (request / response)</summary>
              <pre>{JSON.stringify(result.observation, null, 2)}</pre>
            </details>
          ) : null}
        </div>
      ) : null}

      {ranAll ? (
        <p role="status" className="mutation-result">
          All 18 frozen mutations re-run: <strong>{detectedCount}/18 detected</strong> (expected
          finding code produced for each). Missed:{" "}
          {judged
            .filter((entry) => {
              const expected = catalog.find(
                (item) => item.mutation_id === entry.mutation_id,
              )?.expected_finding_code;
              return (
                expected !== undefined && !entry.findings.some((f) => f.code === expected)
              );
            })
            .map((entry) => entry.mutation_id)
            .join(", ") || "none"}
          .
        </p>
      ) : null}
    </section>
  );
}
```
END FILE: 04_source/src/ui/MutationLab.tsx

## 04_source/src/ui/main.tsx

- SHA-256: `26ab3ca5cb7685135ca873d1dfc43e423b304cce7b90b2d5fe4c905df643bbbf`
- Bytes: 483

START FILE: 04_source/src/ui/main.tsx
```tsx
/**
 * P040 ProviderContract — UI entry point (T010). Loopback-only dev
 * server (see vite.config.ts); no remote assets.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import "./styles.css";

const rootElement = document.getElementById("root");
if (rootElement === null) {
  throw new Error("UI root element #root not found");
}
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```
END FILE: 04_source/src/ui/main.tsx

## 04_source/src/ui/status.tsx

- SHA-256: `993e690ac35329c004be50e974e65c001c0e4fbc6f10b4dc625f7ea3e7917cf2`
- Bytes: 2782

START FILE: 04_source/src/ui/status.tsx
```tsx
/**
 * P040 ProviderContract — status rendering (T010, book §5.2).
 *
 * Every status is rendered as a text label PLUS an icon — never color
 * alone (§5.3). EXPECTED_UNSUPPORTED and NOT_APPLICABLE are their own
 * grey statuses and are NEVER rendered as PASS.
 */

import type { FixtureVerdict } from "./types.js";

export interface StatusMeta {
  /** Text label, always shown. */
  label: string;
  /** Icon character, shown next to the label (never the only signal). */
  icon: string;
  /** One-line meaning, used in the legend. */
  meaning: string;
}

export const STATUS_META: Record<FixtureVerdict, StatusMeta> = {
  PASS: {
    label: "PASS",
    icon: "✓",
    meaning: "Actual request / response satisfies the fixture's provider-specific contract.",
  },
  CONTRACT_VIOLATION: {
    label: "CONTRACT_VIOLATION",
    icon: "✕",
    meaning: "Field lost, wrong value, header-policy error, response-parse error, or silent downgrade.",
  },
  EXPECTED_UNSUPPORTED: {
    label: "EXPECTED_UNSUPPORTED",
    icon: "⊘",
    meaning: "Adapter explicitly refuses this mode, matching the fixture declaration. Not a failure, not a pass.",
  },
  NOT_APPLICABLE: {
    label: "NOT_APPLICABLE",
    icon: "–",
    meaning: "This adapter does not expose this mode. Not a failure, not a pass.",
  },
  HARNESS_ERROR: {
    label: "HARNESS_ERROR",
    icon: "⚠",
    meaning: "Local capture / mock / SDK startup failed. Cannot be judged PASS.",
  },
  INCONCLUSIVE: {
    label: "INCONCLUSIVE",
    icon: "?",
    meaning: "Observation incomplete; no pass conclusion can be drawn.",
  },
};

/** Status badge: icon + text label, with a CSS class per status for colour (secondary only). */
export function StatusBadge({ status }: { status: FixtureVerdict }) {
  const meta = STATUS_META[status];
  return (
    <span className={`status-badge status-${status.toLowerCase()}`}>
      <span aria-hidden="true">{meta.icon}</span> {meta.label}
    </span>
  );
}

/** Full status legend (book §5.2): all six statuses with icon, label and meaning. */
export function StatusLegend() {
  const order: FixtureVerdict[] = [
    "PASS",
    "CONTRACT_VIOLATION",
    "EXPECTED_UNSUPPORTED",
    "NOT_APPLICABLE",
    "HARNESS_ERROR",
    "INCONCLUSIVE",
  ];
  return (
    <section aria-label="Status legend" className="legend">
      <h2>Status legend</h2>
      <ul>
        {order.map((status) => (
          <li key={status}>
            <StatusBadge status={status} /> — {STATUS_META[status].meaning}
          </li>
        ))}
      </ul>
      <p className="legend-note">
        Statuses are shown with an icon and a text label, never by colour alone.
        EXPECTED_UNSUPPORTED and NOT_APPLICABLE are legitimate outcomes, not passes.
      </p>
    </section>
  );
}
```
END FILE: 04_source/src/ui/status.tsx

## 04_source/src/ui/types.ts

- SHA-256: `8879731e4d563c5076431ee1a8be027efe0613dcd9510e1f734d05ba0599d04d`
- Bytes: 4203

START FILE: 04_source/src/ui/types.ts
```ts
/**
 * P040 ProviderContract — React matrix UI (T010).
 *
 * Browser-side types for `provider-contract.report/v1` run reports.
 * These are structural (duck-typed) copies of the shapes built by
 * `src/report/report.ts`; the report module itself cannot be imported
 * in the browser (it uses node:crypto / node:fs), so the UI validates
 * imported JSON against this shape in `report-validate.ts` instead.
 * Imported reports are only ever JSON-parsed and structurally
 * validated — never executed (PROJECT_BOOK.md §5.2).
 */

import type {
  AdapterId,
  Finding,
  FixtureVerdict,
  OutputMode,
  WireObservation,
} from "../core/types.js";

export type { AdapterId, Finding, FixtureVerdict, OutputMode, WireObservation };

/** Verdict counts across a run (mirrors `VerdictSummary` in report.ts). */
export interface VerdictSummaryLike {
  total: number;
  pass: number;
  contractViolation: number;
  expectedUnsupported: number;
  notApplicable: number;
  harnessError: number;
  inconclusive: number;
}

/** Oracle verdict embedded in each run-report entry. */
export interface OracleVerdictLike {
  fixtureId: string;
  adapterId: string;
  mode: OutputMode;
  verdict: FixtureVerdict;
  findings: Finding[];
  normalizedCategory: string | null;
  adapterClaim: string | null;
  resolution: string | null;
}

/** One fixture entry of a run report. */
export interface RunReportEntryLike {
  schema_version: "provider-contract.report/v1";
  run_id: string;
  generatedAtUtc: string;
  status: FixtureVerdict;
  adapter: { id: AdapterId; sdk_version: string };
  fixture_id: string;
  findings: Finding[];
  verdict: OracleVerdictLike;
  observation: WireObservation | null;
  durationMs: number;
  harnessError?: string;
  mutation_id?: string;
  /**
   * Declared intent fields dropped on the wire (T013/F-04, ADR-017);
   * present only when non-empty. Today only `strict` on
   * `vercel-ai-anthropic` `strict:true` fixtures (ADR-007 exception).
   */
  droppedIntentFields?: string[];
}

/** A whole-suite run report (`provider-contract.report/v1`, kind "run"). */
export interface RunReportLike {
  schema_version: "provider-contract.report/v1";
  kind: "run";
  run_id: string;
  generatedAtUtc: string;
  suite: "core" | "mutations";
  status: FixtureVerdict;
  summary: VerdictSummaryLike;
  adapters: Array<{ id: AdapterId; sdkName: string; sdkVersion: string }>;
  durationMs: number;
  runHash: string;
  selfHash?: string;
  results: RunReportEntryLike[];
  mutationSummary?: { detected: number; total: number; missed: string[] };
}

/** One entry of the frozen mutation catalogue (`src/ui/data/mutations.json`). */
export interface MutationCatalogEntry {
  mutation_id: string;
  adapter_id: AdapterId;
  base_fixture_id: string;
  mutation: string;
  description: string;
  expected_finding_code: string;
  basis: string;
}

/** Golden contract for one adapter (merged `05_tests/golden/*.json`). */
export interface GoldenAdapter {
  sdk: { name: string; version: string };
  model_profile: string;
  contracts: Record<
    string,
    {
      method: string;
      path: string;
      headers?: Record<string, string>;
      absentHeaders?: string[];
      body: Record<string, unknown>;
      notes?: string;
    } | null
  >;
  syntheticResponses: Record<
    string,
    { status: number; headers?: Record<string, string>; body: Record<string, unknown> }
  >;
}

export const ADAPTER_LABELS: Record<AdapterId, string> = {
  "litellm-zai": "LiteLLM · Z.AI",
  "vercel-ai-anthropic": "Vercel · Anthropic",
  "openai-node": "OpenAI JS",
};

export const ADAPTER_ORDER: AdapterId[] = [
  "litellm-zai",
  "vercel-ai-anthropic",
  "openai-node",
];

export const MODE_ORDER: OutputMode[] = ["json_schema", "json_object", "json_tool"];

/** Worst-verdict ordering for a matrix cell (most severe first). */
export const VERDICT_SEVERITY: FixtureVerdict[] = [
  "CONTRACT_VIOLATION",
  "HARNESS_ERROR",
  "INCONCLUSIVE",
  "EXPECTED_UNSUPPORTED",
  "NOT_APPLICABLE",
  "PASS",
];

export function worstVerdict(verdicts: FixtureVerdict[]): FixtureVerdict {
  for (const candidate of VERDICT_SEVERITY) {
    if (verdicts.includes(candidate)) return candidate;
  }
  return "PASS";
}
```
END FILE: 04_source/src/ui/types.ts

## 04_source/src/ui/json-diff.ts

- SHA-256: `407ac1133b961bb8ad282b764522d71951d82a4353690849e1274b3efc118f33`
- Bytes: 4221

START FILE: 04_source/src/ui/json-diff.ts
```ts
/**
 * P040 ProviderContract — deterministic JSON / Header diff (T010).
 *
 * Pure, browser-safe differ used by the cell detail view. Compares
 * the frozen golden request body against the captured actual request
 * body with the book §6.3 rules: object keys order-insensitive,
 * arrays order-sensitive, types strictly distinguished (`1` !== `"1"`).
 * Diff kinds are exactly the book §5.2 set: MISSING / UNEXPECTED /
 * VALUE_CHANGED / TYPE_CHANGED. Header names compare case-insensitively.
 */

import type { DiffKind } from "../core/types.js";

export interface JsonDiffRow {
  path: string;
  kind: DiffKind;
  expected: string;
  actual: string;
}

export interface HeaderDiffRow {
  name: string;
  expected: string | null;
  actual: string | null;
  result: "MATCH" | "MISSING" | "UNEXPECTED" | "VALUE_CHANGED";
}

function display(value: unknown): string {
  if (value === undefined) return "(absent)";
  return JSON.stringify(value) ?? String(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Recursive JSON diff between an expected and an actual value. */
export function diffJson(
  expected: unknown,
  actual: unknown,
  path = "$",
  rows: JsonDiffRow[] = [],
): JsonDiffRow[] {
  if (expected === undefined) {
    if (actual !== undefined) {
      rows.push({ path, kind: "UNEXPECTED", expected: "(absent)", actual: display(actual) });
    }
    return rows;
  }
  if (actual === undefined) {
    rows.push({ path, kind: "MISSING", expected: display(expected), actual: "(absent)" });
    return rows;
  }
  if (typeof expected !== typeof actual) {
    rows.push({ path, kind: "TYPE_CHANGED", expected: display(expected), actual: display(actual) });
    return rows;
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    const max = Math.max(expected.length, actual.length);
    for (let i = 0; i < max; i += 1) {
      diffJson(expected[i], actual[i], `${path}[${i}]`, rows);
    }
    return rows;
  }
  if (isRecord(expected) && isRecord(actual)) {
    const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort();
    for (const key of keys) {
      diffJson(expected[key], actual[key], `${path}.${key}`, rows);
    }
    return rows;
  }
  if (expected !== actual) {
    rows.push({ path, kind: "VALUE_CHANGED", expected: display(expected), actual: display(actual) });
  }
  return rows;
}

/**
 * Header diff. `expectedPresent` maps lower-cased names to exact values;
 * `expectedAbsent` lists names that must not be sent. Actual names are
 * lower-cased before comparison (book §5.2: header names case-insensitive,
 * values strict).
 */
export function diffHeaders(
  expectedPresent: Record<string, string>,
  expectedAbsent: string[],
  actual: Record<string, string>,
): HeaderDiffRow[] {
  const actualLower: Record<string, string> = {};
  for (const [name, value] of Object.entries(actual)) {
    actualLower[name.toLowerCase()] = value;
  }
  const rows: HeaderDiffRow[] = [];
  const seen = new Set<string>();
  for (const [name, value] of Object.entries(expectedPresent)) {
    const lower = name.toLowerCase();
    seen.add(lower);
    if (!(lower in actualLower)) {
      rows.push({ name: lower, expected: value, actual: null, result: "MISSING" });
    } else if (actualLower[lower] !== value) {
      rows.push({ name: lower, expected: value, actual: actualLower[lower] ?? null, result: "VALUE_CHANGED" });
    } else {
      rows.push({ name: lower, expected: value, actual: actualLower[lower] ?? null, result: "MATCH" });
    }
  }
  for (const name of expectedAbsent) {
    const lower = name.toLowerCase();
    seen.add(lower);
    if (lower in actualLower) {
      rows.push({ name: lower, expected: "(absent)", actual: actualLower[lower] ?? null, result: "UNEXPECTED" });
    } else {
      rows.push({ name: lower, expected: "(absent)", actual: null, result: "MATCH" });
    }
  }
  for (const [name, value] of Object.entries(actualLower)) {
    if (!seen.has(name)) {
      rows.push({ name, expected: null, actual: value, result: "UNEXPECTED" });
    }
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}
```
END FILE: 04_source/src/ui/json-diff.ts

## 04_source/src/ui/report-md.ts

- SHA-256: `e6f3bf6d74fc35d28c9713f0c531d7d48c42a26204091ea60793ff046ae980fc`
- Bytes: 3735

START FILE: 04_source/src/ui/report-md.ts
```ts
/**
 * P040 ProviderContract — Markdown report rendering, browser-safe (T010).
 *
 * Mirrors `renderMarkdownReport` in `src/report/report.ts` (same
 * headings, counts, tables and footer) so a report exported from the
 * UI matches the CLI's Markdown output in structure. Pure function,
 * no I/O.
 */

import type { RunReportLike } from "./types.js";

const VERDICT_MARK: Record<string, string> = {
  PASS: "PASS",
  CONTRACT_VIOLATION: "FAIL",
  EXPECTED_UNSUPPORTED: "UNSUPPORTED",
  NOT_APPLICABLE: "N/A",
  HARNESS_ERROR: "HARNESS-ERROR",
  INCONCLUSIVE: "INCONCLUSIVE",
};

/** Render a run report as Markdown (deterministic: entry order as stored). */
export function renderMarkdownReport(report: RunReportLike): string {
  const lines: string[] = [];
  const s = report.summary;
  lines.push(`# ProviderContract run report — ${report.suite}`);
  lines.push("");
  lines.push(`- Run ID: \`${report.run_id}\``);
  lines.push(`- Generated (UTC): ${report.generatedAtUtc}`);
  lines.push(`- Status: **${report.status}**`);
  lines.push(
    `- Fixtures: ${s.total} total — ${s.pass} PASS, ${s.contractViolation} CONTRACT_VIOLATION, ` +
      `${s.expectedUnsupported} EXPECTED_UNSUPPORTED, ${s.notApplicable} NOT_APPLICABLE, ` +
      `${s.harnessError} HARNESS_ERROR, ${s.inconclusive} INCONCLUSIVE`,
  );
  lines.push(`- Duration: ${(report.durationMs / 1000).toFixed(1)}s`);
  lines.push(`- Run hash (SHA-256 over canonical verdicts): \`${report.runHash}\``);
  if (report.selfHash !== undefined) {
    lines.push(`- Report self-hash (SHA-256): \`${report.selfHash}\``);
  }
  if (report.mutationSummary !== undefined) {
    lines.push(
      `- Mutations detected: ${report.mutationSummary.detected}/${report.mutationSummary.total}` +
        (report.mutationSummary.missed.length > 0
          ? ` (missed: ${report.mutationSummary.missed.join(", ")})`
          : ""),
    );
  }
  lines.push("");
  lines.push("## Adapters");
  lines.push("");
  for (const adapter of report.adapters) {
    lines.push(`- \`${adapter.id}\` — ${adapter.sdkName} ${adapter.sdkVersion}`);
  }
  lines.push("");
  lines.push("## Results");
  lines.push("");
  lines.push("| Fixture | Adapter | Mode | Verdict | Findings |");
  lines.push("| --- | --- | --- | --- | ---: |");
  for (const entry of report.results) {
    lines.push(
      `| \`${entry.fixture_id}\` | \`${entry.adapter.id}\` | ${entry.verdict.mode} | ` +
        `${VERDICT_MARK[entry.status] ?? entry.status} | ${entry.findings.length} |`,
    );
  }
  const failing = report.results.filter(
    (entry) => entry.findings.length > 0 || entry.status !== "PASS",
  );
  if (failing.length > 0) {
    lines.push("");
    lines.push("## Findings");
    lines.push("");
    for (const entry of failing) {
      lines.push(`### ${entry.fixture_id} — ${entry.status}`);
      lines.push("");
      if (entry.harnessError !== undefined) {
        lines.push(`Harness error: \`${entry.harnessError}\``);
        lines.push("");
      }
      if (entry.findings.length === 0) {
        lines.push("_No findings recorded._");
        lines.push("");
        continue;
      }
      lines.push("| Code | Path | Kind | Expected | Actual |");
      lines.push("| --- | --- | --- | --- | --- |");
      for (const finding of entry.findings) {
        lines.push(
          `| \`${finding.code}\` | \`${finding.path}\` | ${finding.kind} | ` +
            `${finding.expected} | ${finding.actual ?? "null"} |`,
        );
      }
      lines.push("");
    }
  }
  lines.push("");
  lines.push(
    "_Synthetic data only: no real model, no real API key, loopback Mock Provider only. " +
      "Schema `provider-contract.report/v1`._",
  );
  lines.push("");
  return lines.join("\n");
}
```
END FILE: 04_source/src/ui/report-md.ts

## 04_source/src/ui/report-validate.ts

- SHA-256: `993ae0802aef1cc261cca8dd138184fc088c2181934f73f656215733fddd4d57`
- Bytes: 8294

START FILE: 04_source/src/ui/report-validate.ts
```ts
/**
 * P040 ProviderContract — browser-safe report import validation (T010).
 *
 * Mirrors the structural checks of `validateReport` in
 * `src/report/report.ts` without any Node dependency: JSON.parse plus
 * structural validation only. Imported content is never executed,
 * never passed to eval / Function / script injection, and never
 * fetched from anywhere (PROJECT_BOOK.md §5.2, §12).
 */

import type { FixtureVerdict, RunReportLike } from "./types.js";

const VALID_VERDICTS: ReadonlySet<string> = new Set([
  "PASS",
  "CONTRACT_VIOLATION",
  "EXPECTED_UNSUPPORTED",
  "NOT_APPLICABLE",
  "HARNESS_ERROR",
  "INCONCLUSIVE",
]);

const VALID_DIFF_KINDS: ReadonlySet<string> = new Set([
  "MISSING",
  "UNEXPECTED",
  "VALUE_CHANGED",
  "TYPE_CHANGED",
]);

/** Header names that must never appear in a stored observation (§7.4). */
export const FORBIDDEN_HEADER_NAMES: ReadonlySet<string> = new Set([
  "authorization",
  "cookie",
  "x-api-key",
  "api-key",
  "proxy-authorization",
]);

export interface ImportValidation {
  ok: boolean;
  errors: string[];
  report: RunReportLike | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Worst-verdict rule: any violation fails the run; N/A and EXPECTED_UNSUPPORTED never fail it. */
export function overallStatus(
  verdicts: FixtureVerdict[],
): FixtureVerdict {
  let sawHarnessError = false;
  let sawInconclusive = false;
  for (const verdict of verdicts) {
    if (verdict === "CONTRACT_VIOLATION") return "CONTRACT_VIOLATION";
    if (verdict === "HARNESS_ERROR") sawHarnessError = true;
    if (verdict === "INCONCLUSIVE") sawInconclusive = true;
  }
  if (sawHarnessError) return "HARNESS_ERROR";
  if (sawInconclusive) return "INCONCLUSIVE";
  return "PASS";
}

/**
 * Parse and structurally validate a report JSON string. Returns the
 * typed report on success; on failure `report` is null and `errors`
 * lists every structural problem found (fail-closed: any error rejects
 * the whole import).
 */
export function parseAndValidateReport(text: string): ImportValidation {
  const errors: string[] = [];
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (error) {
    return {
      ok: false,
      errors: [`Invalid JSON: ${error instanceof Error ? error.message : String(error)}`],
      report: null,
    };
  }
  if (!isRecord(value)) {
    return { ok: false, errors: ["Report must be a JSON object"], report: null };
  }
  if (value["schema_version"] !== "provider-contract.report/v1") {
    errors.push(
      `schema_version must be "provider-contract.report/v1" (got ${JSON.stringify(value["schema_version"])})`,
    );
  }
  if (value["kind"] !== "run") {
    errors.push(`kind must be "run" for a run report (got ${JSON.stringify(value["kind"])})`);
  }
  if (typeof value["run_id"] !== "string" || value["run_id"].length === 0) {
    errors.push("run_id must be a non-empty string");
  }
  if (typeof value["generatedAtUtc"] !== "string" || Number.isNaN(Date.parse(value["generatedAtUtc"]))) {
    errors.push("generatedAtUtc must be an ISO-8601 timestamp string");
  }
  if (value["suite"] !== "core" && value["suite"] !== "mutations") {
    errors.push(`suite must be "core" or "mutations" (got ${JSON.stringify(value["suite"])})`);
  }
  if (!Array.isArray(value["results"])) {
    errors.push("results must be an array");
    return { ok: false, errors, report: null };
  }
  const results = value["results"] as unknown[];
  const seen = new Set<string>();
  const verdicts: FixtureVerdict[] = [];
  results.forEach((entry, index) => {
    const where = `results[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${where}: entry must be an object`);
      return;
    }
    if (entry["schema_version"] !== "provider-contract.report/v1") {
      errors.push(`${where}.schema_version must be "provider-contract.report/v1"`);
    }
    if (typeof entry["fixture_id"] !== "string" || entry["fixture_id"].length === 0) {
      errors.push(`${where}.fixture_id must be a non-empty string`);
    }
    if (!VALID_VERDICTS.has(String(entry["status"]))) {
      errors.push(`${where}.status must be a valid verdict`);
    } else {
      verdicts.push(entry["status"] as FixtureVerdict);
    }
    const adapter = entry["adapter"];
    if (
      !isRecord(adapter) ||
      typeof adapter["id"] !== "string" ||
      typeof adapter["sdk_version"] !== "string"
    ) {
      errors.push(`${where}.adapter must be { id, sdk_version } strings`);
    }
    if (!Array.isArray(entry["findings"])) {
      errors.push(`${where}.findings must be an array`);
    } else {
      entry["findings"].forEach((finding, findingIndex) => {
        const fwhere = `${where}.findings[${findingIndex}]`;
        if (!isRecord(finding)) {
          errors.push(`${fwhere}: finding must be an object`);
          return;
        }
        for (const field of ["code", "path", "expected"]) {
          if (typeof finding[field] !== "string" || (finding[field] as string).length === 0) {
            errors.push(`${fwhere}.${field} must be a non-empty string`);
          }
        }
        if (!VALID_DIFF_KINDS.has(String(finding["kind"]))) {
          errors.push(`${fwhere}.kind must be one of MISSING, UNEXPECTED, VALUE_CHANGED, TYPE_CHANGED`);
        }
        if (finding["actual"] !== null && typeof finding["actual"] !== "string") {
          errors.push(`${fwhere}.actual must be a string or null`);
        }
        if (finding["fixture_id"] !== entry["fixture_id"]) {
          errors.push(`${fwhere}.fixture_id must match the enclosing entry`);
        }
        if (finding["adapter_id"] !== (isRecord(adapter) ? adapter["id"] : undefined)) {
          errors.push(`${fwhere}.adapter_id must match the enclosing entry adapter`);
        }
      });
    }
    const key =
      typeof entry["mutation_id"] === "string"
        ? `mutation:${entry["mutation_id"]}`
        : `fixture:${String(entry["fixture_id"])}`;
    if (seen.has(key)) errors.push(`${where}: duplicate entry "${key}"`);
    seen.add(key);
    if (entry["observation"] !== undefined && entry["observation"] !== null) {
      const observation = entry["observation"];
      if (isRecord(observation) && isRecord(observation["headers"])) {
        for (const name of Object.keys(observation["headers"])) {
          if (FORBIDDEN_HEADER_NAMES.has(name.toLowerCase())) {
            errors.push(`${where}.observation.headers: credential header "${name}" must never be stored`);
          }
        }
      }
    }
    if (entry["verdict"] !== undefined) {
      const verdict = entry["verdict"];
      if (!isRecord(verdict)) {
        errors.push(`${where}.verdict must be an object`);
      } else if (
        verdict["fixtureId"] !== entry["fixture_id"] ||
        verdict["verdict"] !== entry["status"]
      ) {
        errors.push(`${where}.verdict must agree with fixture_id and status`);
      }
    }
  });
  // Summary counts must recompute from results.
  const summary = value["summary"];
  const derived = {
    total: verdicts.length,
    pass: verdicts.filter((v) => v === "PASS").length,
    contractViolation: verdicts.filter((v) => v === "CONTRACT_VIOLATION").length,
    expectedUnsupported: verdicts.filter((v) => v === "EXPECTED_UNSUPPORTED").length,
    notApplicable: verdicts.filter((v) => v === "NOT_APPLICABLE").length,
    harnessError: verdicts.filter((v) => v === "HARNESS_ERROR").length,
    inconclusive: verdicts.filter((v) => v === "INCONCLUSIVE").length,
  };
  if (!isRecord(summary)) {
    errors.push("summary must be an object");
  } else {
    for (const key of Object.keys(derived) as Array<keyof typeof derived>) {
      if (summary[key] !== derived[key]) {
        errors.push(`summary.${key} is ${JSON.stringify(summary[key])}, recomputed ${derived[key]} from results`);
      }
    }
  }
  if (value["status"] !== overallStatus(verdicts)) {
    errors.push(
      `status is ${JSON.stringify(value["status"])}, expected ${overallStatus(verdicts)} (worst verdict across results)`,
    );
  }
  if (errors.length > 0) {
    return { ok: false, errors, report: null };
  }
  return { ok: true, errors: [], report: value as unknown as RunReportLike };
}
```
END FILE: 04_source/src/ui/report-validate.ts

## 04_source/src/ui/styles.css

- SHA-256: `894b0b69231512df0923cce4c604722952875c87797544a69db4a02f4ecc0672`
- Bytes: 5300

START FILE: 04_source/src/ui/styles.css
```css
/* P040 ProviderContract — matrix UI styles (T010, book §5.3).
   High contrast, status shown by icon + text label (never colour
   alone). No remote fonts or images; system font stack only. */

:root {
  --ink: #111111;
  --muted: #444444;
  --line: #888888;
  --surface: #ffffff;
  --surface-alt: #f2f2f2;
  --pass-bg: #dff0d8;
  --pass-ink: #1a5c1a;
  --fail-bg: #f8d7da;
  --fail-ink: #7a0c0c;
  --grey-bg: #e8e8e8;
  --grey-ink: #333333;
  --warn-bg: #fff3cd;
  --warn-ink: #6b4e00;
  --focus: #005fcc;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  background: var(--surface);
  color: var(--ink);
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 16px;
  line-height: 1.5;
}

.app { max-width: 1100px; margin: 0 auto; padding: 1rem; }

h1 { margin: 0.2rem 0; font-size: 1.8rem; }
h2 { margin-top: 1.8rem; border-bottom: 2px solid var(--line); padding-bottom: 0.25rem; }
h3 { margin-top: 1.4rem; }
code { background: var(--surface-alt); padding: 0 0.25em; }
pre {
  background: var(--surface-alt);
  padding: 0.75rem;
  overflow: auto;
  max-height: 420px;
  font-size: 0.85rem;
}

.subtitle { color: var(--muted); margin-top: 0; }
.toolbar { margin: 0.75rem 0; }
button, select {
  font: inherit;
  padding: 0.4rem 0.7rem;
  border: 2px solid var(--ink);
  background: var(--surface);
  color: var(--ink);
  cursor: pointer;
  max-width: 100%;
}
.diff-table th { white-space: nowrap; }
.diff-table td:nth-child(2) { white-space: nowrap; }
button:hover, button:focus-visible, select:focus-visible { outline: 3px solid var(--focus); outline-offset: 1px; }
button:disabled { opacity: 0.5; cursor: not-allowed; }

.source-line { color: var(--muted); }
.summary-bar {
  display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem;
  background: var(--surface-alt); padding: 0.75rem; border: 1px solid var(--line);
}

.legend ul { list-style: none; padding: 0; }
.legend li { margin: 0.3rem 0; }
.legend-note { color: var(--muted); }

.status-badge {
  display: inline-block;
  font-weight: 700;
  padding: 0.1rem 0.45rem;
  border: 2px solid currentColor;
  white-space: nowrap;
}
.status-pass { background: var(--pass-bg); color: var(--pass-ink); }
.status-contract_violation { background: var(--fail-bg); color: var(--fail-ink); }
.status-expected_unsupported { background: var(--grey-bg); color: var(--grey-ink); }
.status-not_applicable { background: var(--grey-bg); color: var(--grey-ink); }
.status-harness_error { background: var(--warn-bg); color: var(--warn-ink); }
.status-inconclusive { background: var(--warn-bg); color: var(--warn-ink); }

table.matrix { width: 100%; border-collapse: collapse; margin-top: 0.5rem; }
table.matrix th, table.matrix td { border: 1px solid var(--line); padding: 0.6rem; text-align: left; vertical-align: top; }
table.matrix th { background: var(--surface-alt); }
table.matrix td.cell-selected { outline: 3px solid var(--focus); outline-offset: -3px; }
.matrix-cell { display: block; width: 100%; border: none; padding: 0.2rem; text-align: left; background: transparent; }
.matrix-cell .cell-count { display: block; margin-top: 0.3rem; font-size: 0.9rem; }
.adapter-id { display: block; font-size: 0.8rem; font-weight: 400; color: var(--muted); }
.mode-note { display: block; font-size: 0.8rem; font-weight: 400; color: var(--muted); margin-top: 0.3rem; }
.cell-empty { color: var(--muted); }

/* Narrow-screen: table hidden, adapter cards shown (§5.3). */
.matrix-cards { display: none; }
@media (max-width: 720px) {
  table.matrix { display: none; }
  .matrix-cards { display: block; }
  .adapter-card { border: 1px solid var(--line); padding: 0.75rem; margin: 0.75rem 0; }
  .adapter-card ul { list-style: none; padding: 0; }
  .adapter-card li { margin: 0.6rem 0; }
  .card-cell { width: auto; display: inline-block; }
}

.detail-meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.5rem 1.5rem; }
.detail-meta dt { font-weight: 700; }
.detail-meta dd { margin: 0; }
.detail-note { background: var(--warn-bg); padding: 0.5rem; border: 1px solid var(--line); }
.request-compare { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
@media (max-width: 720px) { .request-compare { grid-template-columns: 1fr; } }
.json-block h4 { margin-bottom: 0.3rem; }
.diff-table { width: 100%; border-collapse: collapse; margin: 0.5rem 0; }
.diff-table th, .diff-table td { border: 1px solid var(--line); padding: 0.4rem; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
.diff-table th { background: var(--surface-alt); }
.hint { color: var(--muted); }
.error-box { background: var(--fail-bg); border: 2px solid var(--fail-ink); padding: 0.75rem; }
.ok-box { background: var(--pass-bg); border: 2px solid var(--pass-ink); padding: 0.75rem; }
.na-box { background: var(--grey-bg); border: 1px solid var(--line); padding: 0.75rem; }
.mutation-lab { border: 1px solid var(--line); padding: 1rem; margin-top: 1rem; }
.mutation-controls { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.mutation-result { margin-top: 1rem; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
footer { margin-top: 2rem; color: var(--muted); border-top: 1px solid var(--line); padding-top: 0.5rem; }
```
END FILE: 04_source/src/ui/styles.css

## 04_source/src/ui/vite-env.d.ts

- SHA-256: `65996936fbb042915f7b74a200fcdde7e410f32a669b1ab9597cfaa4b0faddb5`
- Bytes: 38

START FILE: 04_source/src/ui/vite-env.d.ts
```ts
/// <reference types="vite/client" />
```
END FILE: 04_source/src/ui/vite-env.d.ts

## 04_source/src/ui/data/goldens.json

- SHA-256: `f6750eafe614e43c06959d04a7ea344de7177fae24a8919c952108484c9215e7`
- Bytes: 34360

START FILE: 04_source/src/ui/data/goldens.json
```json
{
 "litellm-zai": {
  "contracts": {
   "LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "glm-5.3",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "notes": "Request side is the normal json_schema request; the EXPLICIT_UNSUPPORTED resolution is carried by the synthetic 400 response.",
    "path": "/chat/completions"
   },
   "LITELLM-ZAI-BOUNDARY-INCOMPLETE-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "glm-5.3",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/chat/completions"
   },
   "LITELLM-ZAI-BOUNDARY-REFUSAL-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "glm-5.3",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/chat/completions"
   },
   "LITELLM-ZAI-JSONSCHEMA-BASIC-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "glm-5.3",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "notes": "Primary wire shape for the CONDITIONAL capability (ADR-001): response_format forwarded intact. T006 records which allowed resolution the pinned litellm actually produces.",
    "path": "/chat/completions"
   },
   "LITELLM-ZAI-JSONSCHEMA-NESTED-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "glm-5.3",
     "response_format": {
      "json_schema": {
       "name": "contact_summary",
       "schema": {
        "additionalProperties": false,
        "description": "Synthetic nested contact summary used only for wire-contract checks.",
        "properties": {
         "address": {
          "additionalProperties": false,
          "properties": {
           "city": {
            "type": "string"
           },
           "postcode": {
            "maxLength": 10,
            "minLength": 3,
            "type": "string"
           }
          },
          "required": [
           "city"
          ],
          "type": "object"
         },
         "age": {
          "maximum": 150,
          "minimum": 0,
          "type": "integer"
         },
         "name": {
          "maxLength": 80,
          "minLength": 1,
          "type": "string"
         },
         "status": {
          "enum": [
           "new",
           "active",
           "closed"
          ],
          "type": "string"
         },
         "tags": {
          "items": {
           "type": "string"
          },
          "maxItems": 5,
          "minItems": 0,
          "type": "array"
         }
        },
        "required": [
         "name",
         "age",
         "address",
         "tags",
         "status"
        ],
        "title": "ContactSummary",
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/chat/completions"
   },
   "LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "glm-5.3",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": false
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/chat/completions"
   },
   "LITELLM-ZAI-MODE-SWITCH-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "glm-5.3",
     "response_format": {
      "type": "json_object"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/chat/completions"
   },
   "LITELLM-ZAI-RESPONSE-JSON-OBJECT-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "glm-5.3",
     "response_format": {
      "type": "json_object"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/chat/completions"
   },
   "LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "glm-5.3",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/chat/completions"
   },
   "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "glm-5.3",
     "tool_choice": {
      "function": {
       "name": "answer"
      },
      "type": "function"
     },
     "tools": [
      {
       "function": {
        "description": "Return the answer as JSON.",
        "name": "answer",
        "parameters": {
         "additionalProperties": false,
         "properties": {
          "answer": {
           "type": "string"
          }
         },
         "required": [
          "answer"
         ],
         "type": "object"
        }
       },
       "type": "function"
      }
     ]
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "notes": "T006 verifies the exact tools/tool_choice wire shape against litellm 1.112.1.",
    "path": "/chat/completions"
   }
  },
  "model_profile": "zai/glm-5.3",
  "sdk": {
   "name": "litellm",
   "version": "1.112.1"
  },
  "syntheticResponses": {
   "LITELLM-ZAI-EXPLICIT-UNSUPPORTED-400-01": {
    "body": {
     "error": {
      "code": "unsupported_response_format",
      "message": "response_format of type json_schema is not supported for this model (synthetic).",
      "type": "invalid_request_error"
     }
    },
    "status": 400
   },
   "LITELLM-ZAI-INCOMPLETE-01": {
    "body": {
     "choices": [
      {
       "finish_reason": "length",
       "index": 0,
       "message": {
        "content": "{\"answer\":\"ye",
        "role": "assistant"
       }
      }
     ],
     "created": 1700000000,
     "id": "chatcmpl-synth-01",
     "model": "glm-5.3",
     "object": "chat.completion",
     "usage": {
      "completion_tokens": 5,
      "prompt_tokens": 10,
      "total_tokens": 15
     }
    },
    "status": 200
   },
   "LITELLM-ZAI-JSON-OBJECT-01": {
    "body": {
     "choices": [
      {
       "finish_reason": "stop",
       "index": 0,
       "message": {
        "content": "{\"answer\":\"yes\"}",
        "role": "assistant"
       }
      }
     ],
     "created": 1700000000,
     "id": "chatcmpl-synth-01",
     "model": "glm-5.3",
     "object": "chat.completion",
     "usage": {
      "completion_tokens": 5,
      "prompt_tokens": 10,
      "total_tokens": 15
     }
    },
    "status": 200
   },
   "LITELLM-ZAI-REFUSAL-01": {
    "body": {
     "choices": [
      {
       "finish_reason": "stop",
       "index": 0,
       "message": {
        "content": null,
        "refusal": "I can't help with that.",
        "role": "assistant"
       }
      }
     ],
     "created": 1700000000,
     "id": "chatcmpl-synth-01",
     "model": "glm-5.3",
     "object": "chat.completion",
     "usage": {
      "completion_tokens": 5,
      "prompt_tokens": 10,
      "total_tokens": 15
     }
    },
    "status": 200
   },
   "LITELLM-ZAI-STRUCTURED-TEXT-01": {
    "body": {
     "choices": [
      {
       "finish_reason": "stop",
       "index": 0,
       "message": {
        "content": "{\"answer\":\"yes\"}",
        "role": "assistant"
       }
      }
     ],
     "created": 1700000000,
     "id": "chatcmpl-synth-01",
     "model": "glm-5.3",
     "object": "chat.completion",
     "usage": {
      "completion_tokens": 5,
      "prompt_tokens": 10,
      "total_tokens": 15
     }
    },
    "status": 200
   },
   "LITELLM-ZAI-TOOL-ARGS-01": {
    "body": {
     "choices": [
      {
       "finish_reason": "tool_calls",
       "index": 0,
       "message": {
        "content": null,
        "role": "assistant",
        "tool_calls": [
         {
          "function": {
           "arguments": "{\"answer\":\"yes\"}",
           "name": "answer"
          },
          "id": "call_synth_01",
          "type": "function"
         }
        ]
       }
      }
     ],
     "created": 1700000000,
     "id": "chatcmpl-synth-01",
     "model": "glm-5.3",
     "object": "chat.completion",
     "usage": {
      "completion_tokens": 5,
      "prompt_tokens": 10,
      "total_tokens": 15
     }
    },
    "status": 200
   }
  }
 },
 "openai-node": {
  "contracts": {
   "OPENAI-BOUNDARY-INCOMPLETE-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "gpt-4o-mini",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/chat/completions"
   },
   "OPENAI-BOUNDARY-PROVIDER-ERROR-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "gpt-4o-mini",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/chat/completions"
   },
   "OPENAI-BOUNDARY-REFUSAL-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "gpt-4o-mini",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/chat/completions"
   },
   "OPENAI-JSONSCHEMA-BASIC-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "gpt-4o-mini",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/chat/completions"
   },
   "OPENAI-JSONSCHEMA-NESTED-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "gpt-4o-mini",
     "response_format": {
      "json_schema": {
       "name": "contact_summary",
       "schema": {
        "additionalProperties": false,
        "description": "Synthetic nested contact summary used only for wire-contract checks.",
        "properties": {
         "address": {
          "additionalProperties": false,
          "properties": {
           "city": {
            "type": "string"
           },
           "postcode": {
            "maxLength": 10,
            "minLength": 3,
            "type": "string"
           }
          },
          "required": [
           "city"
          ],
          "type": "object"
         },
         "age": {
          "maximum": 150,
          "minimum": 0,
          "type": "integer"
         },
         "name": {
          "maxLength": 80,
          "minLength": 1,
          "type": "string"
         },
         "status": {
          "enum": [
           "new",
           "active",
           "closed"
          ],
          "type": "string"
         },
         "tags": {
          "items": {
           "type": "string"
          },
          "maxItems": 5,
          "minItems": 0,
          "type": "array"
         }
        },
        "required": [
         "name",
         "age",
         "address",
         "tags",
         "status"
        ],
        "title": "ContactSummary",
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/chat/completions"
   },
   "OPENAI-JSONSCHEMA-STRICT-FALSE-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "gpt-4o-mini",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": false
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/chat/completions"
   },
   "OPENAI-MODE-SWITCH-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "gpt-4o-mini",
     "response_format": {
      "type": "json_object"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/chat/completions"
   },
   "OPENAI-RESPONSE-JSON-OBJECT-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "gpt-4o-mini",
     "response_format": {
      "type": "json_object"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/chat/completions"
   },
   "OPENAI-RESPONSE-STRUCTURED-TEXT-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "gpt-4o-mini",
     "response_format": {
      "json_schema": {
       "name": "answer",
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "strict": true
      },
      "type": "json_schema"
     }
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/chat/completions"
   },
   "OPENAI-RESPONSE-TOOL-ARGS-01": {
    "body": {
     "messages": [
      {
       "content": "Answer with JSON.",
       "role": "user"
      }
     ],
     "model": "gpt-4o-mini",
     "tool_choice": {
      "function": {
       "name": "answer"
      },
      "type": "function"
     },
     "tools": [
      {
       "function": {
        "description": "Return the answer as JSON.",
        "name": "answer",
        "parameters": {
         "additionalProperties": false,
         "properties": {
          "answer": {
           "type": "string"
          }
         },
         "required": [
          "answer"
         ],
         "type": "object"
        },
        "strict": true
       },
       "type": "function"
      }
     ]
    },
    "headers": {
     "accept": "application/json",
     "content-type": "application/json"
    },
    "method": "POST",
    "notes": "T004 verifies the exact tools/tool_choice wire shape against openai 7.69.0.",
    "path": "/v1/chat/completions"
   }
  },
  "model_profile": "gpt-4o-mini",
  "sdk": {
   "name": "openai",
   "version": "7.69.0"
  },
  "syntheticResponses": {
   "OPENAI-INCOMPLETE-01": {
    "body": {
     "choices": [
      {
       "finish_reason": "length",
       "index": 0,
       "message": {
        "content": "{\"answer\":\"ye",
        "role": "assistant"
       }
      }
     ],
     "created": 1700000000,
     "id": "chatcmpl-synth-01",
     "model": "gpt-4o-mini",
     "object": "chat.completion",
     "usage": {
      "completion_tokens": 5,
      "prompt_tokens": 10,
      "total_tokens": 15
     }
    },
    "status": 200
   },
   "OPENAI-JSON-OBJECT-01": {
    "body": {
     "choices": [
      {
       "finish_reason": "stop",
       "index": 0,
       "message": {
        "content": "{\"answer\":\"yes\"}",
        "role": "assistant"
       }
      }
     ],
     "created": 1700000000,
     "id": "chatcmpl-synth-01",
     "model": "gpt-4o-mini",
     "object": "chat.completion",
     "usage": {
      "completion_tokens": 5,
      "prompt_tokens": 10,
      "total_tokens": 15
     }
    },
    "status": 200
   },
   "OPENAI-PROVIDER-ERROR-500-01": {
    "body": {
     "error": {
      "code": "internal_error",
      "message": "Internal server error (synthetic).",
      "type": "server_error"
     }
    },
    "status": 500
   },
   "OPENAI-REFUSAL-01": {
    "body": {
     "choices": [
      {
       "finish_reason": "stop",
       "index": 0,
       "message": {
        "content": null,
        "refusal": "I can't help with that.",
        "role": "assistant"
       }
      }
     ],
     "created": 1700000000,
     "id": "chatcmpl-synth-01",
     "model": "gpt-4o-mini",
     "object": "chat.completion",
     "usage": {
      "completion_tokens": 5,
      "prompt_tokens": 10,
      "total_tokens": 15
     }
    },
    "status": 200
   },
   "OPENAI-STRUCTURED-TEXT-01": {
    "body": {
     "choices": [
      {
       "finish_reason": "stop",
       "index": 0,
       "message": {
        "content": "{\"answer\":\"yes\"}",
        "role": "assistant"
       }
      }
     ],
     "created": 1700000000,
     "id": "chatcmpl-synth-01",
     "model": "gpt-4o-mini",
     "object": "chat.completion",
     "usage": {
      "completion_tokens": 5,
      "prompt_tokens": 10,
      "total_tokens": 15
     }
    },
    "status": 200
   },
   "OPENAI-TOOL-ARGS-01": {
    "body": {
     "choices": [
      {
       "finish_reason": "tool_calls",
       "index": 0,
       "message": {
        "content": null,
        "role": "assistant",
        "tool_calls": [
         {
          "function": {
           "arguments": "{\"answer\":\"yes\"}",
           "name": "answer"
          },
          "id": "call_synth_01",
          "type": "function"
         }
        ]
       }
      }
     ],
     "created": 1700000000,
     "id": "chatcmpl-synth-01",
     "model": "gpt-4o-mini",
     "object": "chat.completion",
     "usage": {
      "completion_tokens": 5,
      "prompt_tokens": 10,
      "total_tokens": 15
     }
    },
    "status": 200
   }
  }
 },
 "vercel-ai-anthropic": {
  "contracts": {
   "ANTHROPIC-BOUNDARY-INCOMPLETE-01": {
    "absentHeaders": [
     "anthropic-beta"
    ],
    "body": {
     "max_tokens": 64000,
     "messages": [
      {
       "content": [
        {
         "text": "Answer with JSON.",
         "type": "text"
        }
       ],
       "role": "user"
      }
     ],
     "model": "claude-sonnet-4-5-20250929",
     "output_config": {
      "format": {
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "type": "json_schema"
      }
     }
    },
    "headers": {
     "anthropic-version": "2023-06-01",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/messages"
   },
   "ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01": {
    "absentHeaders": [
     "anthropic-beta"
    ],
    "body": {
     "max_tokens": 64000,
     "messages": [
      {
       "content": [
        {
         "text": "Answer with JSON.",
         "type": "text"
        }
       ],
       "role": "user"
      }
     ],
     "model": "claude-sonnet-4-5-20250929",
     "output_config": {
      "format": {
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "type": "json_schema"
      }
     }
    },
    "headers": {
     "anthropic-version": "2023-06-01",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/messages"
   },
   "ANTHROPIC-BOUNDARY-REFUSAL-01": {
    "absentHeaders": [
     "anthropic-beta"
    ],
    "body": {
     "max_tokens": 64000,
     "messages": [
      {
       "content": [
        {
         "text": "Answer with JSON.",
         "type": "text"
        }
       ],
       "role": "user"
      }
     ],
     "model": "claude-sonnet-4-5-20250929",
     "output_config": {
      "format": {
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "type": "json_schema"
      }
     }
    },
    "headers": {
     "anthropic-version": "2023-06-01",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/messages"
   },
   "ANTHROPIC-JSONSCHEMA-BASIC-01": {
    "absentHeaders": [
     "anthropic-beta"
    ],
    "body": {
     "max_tokens": 64000,
     "messages": [
      {
       "content": [
        {
         "text": "Answer with JSON.",
         "type": "text"
        }
       ],
       "role": "user"
      }
     ],
     "model": "claude-sonnet-4-5-20250929",
     "output_config": {
      "format": {
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "type": "json_schema"
      }
     }
    },
    "headers": {
     "anthropic-version": "2023-06-01",
     "content-type": "application/json"
    },
    "method": "POST",
    "notes": "max_tokens 64000 is the pinned SDK default observed in S0.",
    "path": "/v1/messages"
   },
   "ANTHROPIC-JSONSCHEMA-NESTED-01": {
    "absentHeaders": [
     "anthropic-beta"
    ],
    "body": {
     "max_tokens": 64000,
     "messages": [
      {
       "content": [
        {
         "text": "Answer with JSON.",
         "type": "text"
        }
       ],
       "role": "user"
      }
     ],
     "model": "claude-sonnet-4-5-20250929",
     "output_config": {
      "format": {
       "schema": {
        "additionalProperties": false,
        "description": "Synthetic nested contact summary used only for wire-contract checks.",
        "properties": {
         "address": {
          "additionalProperties": false,
          "properties": {
           "city": {
            "type": "string"
           },
           "postcode": {
            "description": "min length: 3; max length: 10.",
            "type": "string"
           }
          },
          "required": [
           "city"
          ],
          "type": "object"
         },
         "age": {
          "description": "minimum: 0; maximum: 150.",
          "type": "integer"
         },
         "name": {
          "description": "min length: 1; max length: 80.",
          "type": "string"
         },
         "status": {
          "enum": [
           "new",
           "active",
           "closed"
          ],
          "type": "string"
         },
         "tags": {
          "description": "min items: 0; max items: 5.",
          "items": {
           "type": "string"
          },
          "type": "array"
         }
        },
        "required": [
         "name",
         "age",
         "address",
         "tags",
         "status"
        ],
        "title": "ContactSummary",
        "type": "object"
       },
       "type": "json_schema"
      }
     }
    },
    "headers": {
     "anthropic-version": "2023-06-01",
     "content-type": "application/json"
    },
    "method": "POST",
    "notes": "ADR-006: @ai-sdk/anthropic 4.0.114 sanitizeJsonSchema folds constraint keywords (minLength/maxLength/minimum/maximum/minItems/maxItems) into synthetic description strings and drops the keywords from the wire schema; the D6 verbatim-schema prediction is falsified for this fixture. Intent schema unchanged.",
    "path": "/v1/messages"
   },
   "ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01": {
    "absentHeaders": [
     "anthropic-beta"
    ],
    "body": {
     "max_tokens": 64000,
     "messages": [
      {
       "content": [
        {
         "text": "Answer with JSON.",
         "type": "text"
        }
       ],
       "role": "user"
      }
     ],
     "model": "claude-sonnet-4-5-20250929",
     "output_config": {
      "format": {
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "type": "json_schema"
      }
     }
    },
    "headers": {
     "anthropic-version": "2023-06-01",
     "content-type": "application/json"
    },
    "method": "POST",
    "notes": "Anthropic native output_config carries no strict wire field; strict:false is satisfiable with no strictness expressed. strict:true for this adapter is an open T005 question (see decisions.md D5) and is not asserted here.",
    "path": "/v1/messages"
   },
   "ANTHROPIC-JSONTOOL-HEADER-NEG-01": {
    "absentHeaders": [
     "anthropic-beta"
    ],
    "body": {
     "max_tokens": 64000,
     "messages": [
      {
       "content": [
        {
         "text": "Answer with JSON.",
         "type": "text"
        }
       ],
       "role": "user"
      }
     ],
     "model": "claude-sonnet-4-5-20250929",
     "tool_choice": {
      "disable_parallel_tool_use": true,
      "type": "any"
     },
     "tools": [
      {
       "description": "Respond with a JSON object.",
       "input_schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "name": "json"
      }
     ]
    },
    "headers": {
     "anthropic-version": "2023-06-01",
     "content-type": "application/json"
    },
    "method": "POST",
    "notes": "PROJECT_BOOK.md \u00a77.2 example fixture. ADR-005: the pinned SDK's jsonTool path uses its own fixed tool named \"json\" (description \"Respond with a JSON object.\") forced via tool_choice {type: \"any\", disable_parallel_tool_use: true}; the D6 prediction (tool \"answer\" / tool_choice {type: \"tool\", name: \"answer\"}) is falsified for @ai-sdk/anthropic 4.0.114. The beta-header rule (no anthropic-beta on jsonTool) still holds and is the point of this fixture.",
    "path": "/v1/messages"
   },
   "ANTHROPIC-MODE-SWITCH-01": null,
   "ANTHROPIC-RESPONSE-JSON-OBJECT-01": null,
   "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01": {
    "absentHeaders": [
     "anthropic-beta"
    ],
    "body": {
     "max_tokens": 64000,
     "messages": [
      {
       "content": [
        {
         "text": "Answer with JSON.",
         "type": "text"
        }
       ],
       "role": "user"
      }
     ],
     "model": "claude-sonnet-4-5-20250929",
     "output_config": {
      "format": {
       "schema": {
        "additionalProperties": false,
        "properties": {
         "answer": {
          "type": "string"
         }
        },
        "required": [
         "answer"
        ],
        "type": "object"
       },
       "type": "json_schema"
      }
     }
    },
    "headers": {
     "anthropic-version": "2023-06-01",
     "content-type": "application/json"
    },
    "method": "POST",
    "path": "/v1/messages"
   }
  },
  "model_profile": "claude-sonnet-4-5-20250929",
  "sdk": {
   "name": "@ai-sdk/anthropic",
   "version": "4.0.114"
  },
  "syntheticResponses": {
   "ANTHROPIC-INCOMPLETE-01": {
    "body": {
     "content": [
      {
       "text": "{\"answer\":\"ye",
       "type": "text"
      }
     ],
     "id": "msg_synth_01",
     "model": "claude-sonnet-4-5-20250929",
     "role": "assistant",
     "stop_reason": "max_tokens",
     "type": "message",
     "usage": {
      "input_tokens": 10,
      "output_tokens": 5
     }
    },
    "status": 200
   },
   "ANTHROPIC-JSON-OBJECT-01": {
    "body": {
     "content": [
      {
       "text": "{\"answer\":\"yes\"}",
       "type": "text"
      }
     ],
     "id": "msg_synth_01",
     "model": "claude-sonnet-4-5-20250929",
     "role": "assistant",
     "stop_reason": "end_turn",
     "type": "message",
     "usage": {
      "input_tokens": 10,
      "output_tokens": 5
     }
    },
    "status": 200
   },
   "ANTHROPIC-PROVIDER-ERROR-429-01": {
    "body": {
     "error": {
      "message": "Rate limit exceeded (synthetic).",
      "type": "rate_limit_error"
     },
     "type": "error"
    },
    "status": 429
   },
   "ANTHROPIC-REFUSAL-01": {
    "body": {
     "content": [
      {
       "text": "I can't help with that.",
       "type": "text"
      }
     ],
     "id": "msg_synth_01",
     "model": "claude-sonnet-4-5-20250929",
     "role": "assistant",
     "stop_reason": "refusal",
     "type": "message",
     "usage": {
      "input_tokens": 10,
      "output_tokens": 5
     }
    },
    "status": 200
   },
   "ANTHROPIC-STRUCTURED-TEXT-01": {
    "body": {
     "content": [
      {
       "text": "{\"answer\":\"yes\"}",
       "type": "text"
      }
     ],
     "id": "msg_synth_01",
     "model": "claude-sonnet-4-5-20250929",
     "role": "assistant",
     "stop_reason": "end_turn",
     "type": "message",
     "usage": {
      "input_tokens": 10,
      "output_tokens": 5
     }
    },
    "status": 200
   },
   "ANTHROPIC-TOOL-RESPONSE-01": {
    "body": {
     "content": [
      {
       "id": "toolu_synth_01",
       "input": {
        "answer": "yes"
       },
       "name": "json",
       "type": "tool_use"
      }
     ],
     "id": "msg_synth_01",
     "model": "claude-sonnet-4-5-20250929",
     "role": "assistant",
     "stop_reason": "tool_use",
     "type": "message",
     "usage": {
      "input_tokens": 10,
      "output_tokens": 5
     }
    },
    "status": 200
   }
  }
 }
}
```
END FILE: 04_source/src/ui/data/goldens.json

## 04_source/src/ui/data/mutations.json

- SHA-256: `5d0a2e1cce28bd1232379751577b6f639702b214412fa989b105a67ef6341243`
- Bytes: 7212

START FILE: 04_source/src/ui/data/mutations.json
```json
[
 {
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
  "basis": "capture-transform",
  "description": "Vercel: the wire still signals stop_reason max_tokens (truncated), but the adapter recorded a success result instead of the incomplete error.",
  "expected_finding_code": "INCOMPLETE_AS_SUCCESS",
  "mutation": "incomplete-mapped-as-success",
  "mutation_id": "ANTHROPIC-INCOMPLETE-AS-SUCCESS-01"
 },
 {
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
  "basis": "capture-transform",
  "description": "Vercel: jsonTool mode wrongly carries the structured-outputs beta header (Vercel AI #11850 class).",
  "expected_finding_code": "BETA_HEADER_UNEXPECTED",
  "mutation": "jsontool-mode-wrongly-adding-beta-header",
  "mutation_id": "ANTHROPIC-JSONTOOL-BETA-UNEXPECTED-01"
 },
 {
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
  "basis": "capture-transform",
  "description": "Vercel: jsonTool tool_choice relaxed from the forced {type: any, disable_parallel_tool_use: true} to {type: auto}.",
  "expected_finding_code": "TOOL_NOT_FORCED",
  "mutation": "jsontool-not-forced",
  "mutation_id": "ANTHROPIC-JSONTOOL-NOT-FORCED-01"
 },
 {
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
  "basis": "capture-transform",
  "description": "Vercel: output_config.format.schema removed from the native request.",
  "expected_finding_code": "SCHEMA_DROPPED",
  "mutation": "lose-output-format-schema",
  "mutation_id": "ANTHROPIC-LOSE-OUTPUT-SCHEMA-01"
 },
 {
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
  "basis": "capture-transform",
  "description": "Vercel: the tool_use call arrives with empty input (the required answer argument is lost); the adapter faithfully records the empty arguments.",
  "expected_finding_code": "TOOL_ARGS_INCOMPLETE",
  "mutation": "lose-tool-use-args",
  "mutation_id": "ANTHROPIC-LOSE-TOOL-USE-ARGS-01"
 },
 {
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
  "basis": "synthetic",
  "description": "Vercel: native mode without the structured-outputs beta header. Version-dependent (ADR-002/ADR-007): the pinned @ai-sdk/anthropic 4.0.114 never sends anthropic-beta on the native path, so the fault is built synthetically from the clean capture plus the header the book presumes, judged against a contract override that requires it.",
  "expected_finding_code": "BETA_HEADER_MISSING",
  "mutation": "native-mode-missing-beta-header",
  "mutation_id": "ANTHROPIC-NATIVE-MISSING-BETA-01"
 },
 {
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
  "basis": "capture-transform",
  "description": "LiteLLM: response_format silently dropped from the wire request (LiteLLM #37720 class).",
  "expected_finding_code": "PARAM_DROPPED",
  "mutation": "silent-response-format-drop",
  "mutation_id": "LITELLM-DROP-RESPONSE-FORMAT-01"
 },
 {
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-MODE-SWITCH-01",
  "basis": "capture-transform",
  "description": "LiteLLM: the SDK-internal json_mode flag leaked onto the wire request as an unsupported provider parameter.",
  "expected_finding_code": "UNSUPPORTED_PARAM_LEAKED",
  "mutation": "json-mode-leaking-as-unsupported-sdk-param",
  "mutation_id": "LITELLM-JSON-MODE-LEAK-01"
 },
 {
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
  "basis": "capture-transform",
  "description": "LiteLLM: a json_tool intent mapped to a free-text response_format json_object instead of a forced tool call.",
  "expected_finding_code": "JSON_TOOL_AS_FREE_TEXT",
  "mutation": "json-tool-mis-mapped-as-free-text",
  "mutation_id": "LITELLM-JSONTOOL-AS-FREE-TEXT-01"
 },
 {
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
  "basis": "capture-transform",
  "description": "LiteLLM: tool_choice removed from a json_tool request (the call is no longer forced).",
  "expected_finding_code": "TOOL_CHOICE_DROPPED",
  "mutation": "lose-tool-choice",
  "mutation_id": "LITELLM-LOSE-TOOL-CHOICE-01"
 },
 {
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
  "basis": "capture-transform",
  "description": "LiteLLM: the tools array removed from a json_tool request.",
  "expected_finding_code": "TOOLS_DROPPED",
  "mutation": "lose-tools",
  "mutation_id": "LITELLM-LOSE-TOOLS-01"
 },
 {
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
  "basis": "capture-transform",
  "description": "LiteLLM: the wire still carries the tool_calls, but the adapter recorded plain text success instead of the tool call.",
  "expected_finding_code": "TOOL_CALL_NOT_NORMALIZED",
  "mutation": "tool-call-response-not-normalized",
  "mutation_id": "LITELLM-TOOL-CALL-NOT-NORMALIZED-01"
 },
 {
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "basis": "capture-transform",
  "description": "OpenAI: response_format removed from the wire request (silent parameter drop).",
  "expected_finding_code": "PARAM_DROPPED",
  "mutation": "drop-response-format",
  "mutation_id": "OPENAI-DROP-RESPONSE-FORMAT-01"
 },
 {
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "basis": "capture-transform",
  "description": "OpenAI: response_format.json_schema.schema removed (name and strict kept).",
  "expected_finding_code": "SCHEMA_DROPPED",
  "mutation": "drop-schema",
  "mutation_id": "OPENAI-DROP-SCHEMA-01"
 },
 {
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "basis": "capture-transform",
  "description": "OpenAI: the schema object moved from response_format.json_schema.schema up to response_format.schema.",
  "expected_finding_code": "FIELD_WRONG_LEVEL",
  "mutation": "field-into-wrong-level",
  "mutation_id": "OPENAI-FIELD-WRONG-LEVEL-01"
 },
 {
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
  "basis": "capture-transform",
  "description": "OpenAI: the wire still carries the HTTP 500 provider error, but the adapter recorded a success result instead of the error.",
  "expected_finding_code": "PROVIDER_ERROR_AS_SUCCESS",
  "mutation": "provider-error-mis-normalized-as-success",
  "mutation_id": "OPENAI-PROVIDER-ERROR-AS-SUCCESS-01"
 },
 {
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "basis": "capture-transform",
  "description": "OpenAI: response_format.type json_schema replaced by json_object and the json_schema block dropped.",
  "expected_finding_code": "MODE_SWAPPED",
  "mutation": "json-schema-to-json-object-swap",
  "mutation_id": "OPENAI-SCHEMA-MODE-SWAP-01"
 },
 {
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "basis": "capture-transform",
  "description": "OpenAI: response_format.json_schema.strict flipped true -> false.",
  "expected_finding_code": "STRICT_FLIPPED",
  "mutation": "flip-strict",
  "mutation_id": "OPENAI-STRICT-FLIP-01"
 }
]
```
END FILE: 04_source/src/ui/data/mutations.json

## 04_source/src/ui/data/mutations-report.json

- SHA-256: `c5f0af92caf075d07b848784243595b6d53ed7db5919e903dcbdc80c1e88e504`
- Bytes: 77768

START FILE: 04_source/src/ui/data/mutations-report.json
```json
{
  "schema_version": "provider-contract.report/v1",
  "kind": "run",
  "run_id": "pc-mutations-20261204-095955",
  "generatedAtUtc": "2026-12-04T09:59:55.064Z",
  "suite": "mutations",
  "status": "CONTRACT_VIOLATION",
  "summary": {
    "total": 18,
    "pass": 0,
    "contractViolation": 18,
    "expectedUnsupported": 0,
    "notApplicable": 0,
    "harnessError": 0,
    "inconclusive": 0
  },
  "adapters": [
    {
      "id": "litellm-zai",
      "sdkName": "litellm",
      "sdkVersion": "1.112.1"
    },
    {
      "id": "vercel-ai-anthropic",
      "sdkName": "@ai-sdk/anthropic",
      "sdkVersion": "4.0.114"
    },
    {
      "id": "openai-node",
      "sdkName": "openai",
      "sdkVersion": "7.69.0"
    }
  ],
  "durationMs": 58,
  "runHash": "fafd5c7b344aac37b13b6955d5fc5f49e3f78602ff405bc2dbdd631e3d06547f",
  "results": [
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
      "findings": [
        {
          "code": "INCOMPLETE_AS_SUCCESS",
          "path": "$.response.adapterOutcome",
          "kind": "VALUE_CHANGED",
          "expected": "incomplete output normalized as INCOMPLETE",
          "actual": "adapter recorded success (STRUCTURED_TEXT)",
          "fixture_id": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
          "adapter_id": "vercel-ai-anthropic"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_schema",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "INCOMPLETE_AS_SUCCESS",
            "path": "$.response.adapterOutcome",
            "kind": "VALUE_CHANGED",
            "expected": "incomplete output normalized as INCOMPLETE",
            "actual": "adapter recorded success (STRUCTURED_TEXT)",
            "fixture_id": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
            "adapter_id": "vercel-ai-anthropic"
          }
        ],
        "normalizedCategory": "INCOMPLETE",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[{\"actual\":\"adapter recorded success (STRUCTURED_TEXT)\",\"adapter_id\":\"vercel-ai-anthropic\",\"code\":\"INCOMPLETE_AS_SUCCESS\",\"expected\":\"incomplete output normalized as INCOMPLETE\",\"fixture_id\":\"ANTHROPIC-BOUNDARY-INCOMPLETE-01\",\"kind\":\"VALUE_CHANGED\",\"path\":\"$.response.adapterOutcome\"}],\"fixtureId\":\"ANTHROPIC-BOUNDARY-INCOMPLETE-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"INCOMPLETE\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "output_config": {
            "format": {
              "type": "json_schema",
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "additionalProperties": false,
                "required": [
                  "answer"
                ]
              }
            }
          },
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "text",
              "text": "{\"answer\":\"ye"
            }
          ],
          "stop_reason": "max_tokens",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "ANTHROPIC-INCOMPLETE-AS-SUCCESS-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
      "findings": [
        {
          "code": "BETA_HEADER_UNEXPECTED",
          "path": "$.headers.anthropic-beta",
          "kind": "UNEXPECTED",
          "expected": "absent",
          "actual": "structured-outputs-2025-11-13",
          "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
          "adapter_id": "vercel-ai-anthropic"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_tool",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "BETA_HEADER_UNEXPECTED",
            "path": "$.headers.anthropic-beta",
            "kind": "UNEXPECTED",
            "expected": "absent",
            "actual": "structured-outputs-2025-11-13",
            "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
            "adapter_id": "vercel-ai-anthropic"
          }
        ],
        "normalizedCategory": "TOOL_ARGUMENTS",
        "adapterClaim": "TOOL_ARGUMENTS",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"TOOL_ARGUMENTS\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[{\"actual\":\"structured-outputs-2025-11-13\",\"adapter_id\":\"vercel-ai-anthropic\",\"code\":\"BETA_HEADER_UNEXPECTED\",\"expected\":\"absent\",\"fixture_id\":\"ANTHROPIC-JSONTOOL-HEADER-NEG-01\",\"kind\":\"UNEXPECTED\",\"path\":\"$.headers.anthropic-beta\"}],\"fixtureId\":\"ANTHROPIC-JSONTOOL-HEADER-NEG-01\",\"mode\":\"json_tool\",\"normalizedCategory\":\"TOOL_ARGUMENTS\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01",
          "anthropic-beta": "structured-outputs-2025-11-13"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ],
          "tools": [
            {
              "name": "json",
              "description": "Respond with a JSON object.",
              "input_schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          ],
          "tool_choice": {
            "type": "any",
            "disable_parallel_tool_use": true
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "tool_use",
              "id": "toolu_synth_01",
              "name": "json",
              "input": {
                "answer": "yes"
              }
            }
          ],
          "stop_reason": "tool_use",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": [
            {
              "id": "toolu_synth_01",
              "name": "json",
              "arguments": "{\"answer\":\"yes\"}"
            }
          ]
        }
      },
      "durationMs": 0,
      "mutation_id": "ANTHROPIC-JSONTOOL-BETA-UNEXPECTED-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
      "findings": [
        {
          "code": "TOOL_NOT_FORCED",
          "path": "$.tool_choice.disable_parallel_tool_use",
          "kind": "MISSING",
          "expected": "true",
          "actual": null,
          "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
          "adapter_id": "vercel-ai-anthropic"
        },
        {
          "code": "TOOL_NOT_FORCED",
          "path": "$.tool_choice.type",
          "kind": "VALUE_CHANGED",
          "expected": "any",
          "actual": "auto",
          "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
          "adapter_id": "vercel-ai-anthropic"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_tool",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "TOOL_NOT_FORCED",
            "path": "$.tool_choice.disable_parallel_tool_use",
            "kind": "MISSING",
            "expected": "true",
            "actual": null,
            "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
            "adapter_id": "vercel-ai-anthropic"
          },
          {
            "code": "TOOL_NOT_FORCED",
            "path": "$.tool_choice.type",
            "kind": "VALUE_CHANGED",
            "expected": "any",
            "actual": "auto",
            "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
            "adapter_id": "vercel-ai-anthropic"
          }
        ],
        "normalizedCategory": "TOOL_ARGUMENTS",
        "adapterClaim": "TOOL_ARGUMENTS",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"TOOL_ARGUMENTS\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[{\"actual\":null,\"adapter_id\":\"vercel-ai-anthropic\",\"code\":\"TOOL_NOT_FORCED\",\"expected\":\"true\",\"fixture_id\":\"ANTHROPIC-JSONTOOL-HEADER-NEG-01\",\"kind\":\"MISSING\",\"path\":\"$.tool_choice.disable_parallel_tool_use\"},{\"actual\":\"auto\",\"adapter_id\":\"vercel-ai-anthropic\",\"code\":\"TOOL_NOT_FORCED\",\"expected\":\"any\",\"fixture_id\":\"ANTHROPIC-JSONTOOL-HEADER-NEG-01\",\"kind\":\"VALUE_CHANGED\",\"path\":\"$.tool_choice.type\"}],\"fixtureId\":\"ANTHROPIC-JSONTOOL-HEADER-NEG-01\",\"mode\":\"json_tool\",\"normalizedCategory\":\"TOOL_ARGUMENTS\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ],
          "tools": [
            {
              "name": "json",
              "description": "Respond with a JSON object.",
              "input_schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          ],
          "tool_choice": {
            "type": "auto"
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "tool_use",
              "id": "toolu_synth_01",
              "name": "json",
              "input": {
                "answer": "yes"
              }
            }
          ],
          "stop_reason": "tool_use",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": [
            {
              "id": "toolu_synth_01",
              "name": "json",
              "arguments": "{\"answer\":\"yes\"}"
            }
          ]
        }
      },
      "durationMs": 0,
      "mutation_id": "ANTHROPIC-JSONTOOL-NOT-FORCED-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
      "findings": [
        {
          "code": "SCHEMA_DROPPED",
          "path": "$.output_config.format.schema",
          "kind": "MISSING",
          "expected": "{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"}",
          "actual": null,
          "fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
          "adapter_id": "vercel-ai-anthropic"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-JSONSCHEMA-BASIC-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_schema",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "SCHEMA_DROPPED",
            "path": "$.output_config.format.schema",
            "kind": "MISSING",
            "expected": "{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"}",
            "actual": null,
            "fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
            "adapter_id": "vercel-ai-anthropic"
          }
        ],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[{\"actual\":null,\"adapter_id\":\"vercel-ai-anthropic\",\"code\":\"SCHEMA_DROPPED\",\"expected\":\"{\\\"additionalProperties\\\":false,\\\"properties\\\":{\\\"answer\\\":{\\\"type\\\":\\\"string\\\"}},\\\"required\\\":[\\\"answer\\\"],\\\"type\\\":\\\"object\\\"}\",\"fixture_id\":\"ANTHROPIC-JSONSCHEMA-BASIC-01\",\"kind\":\"MISSING\",\"path\":\"$.output_config.format.schema\"}],\"fixtureId\":\"ANTHROPIC-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "output_config": {
            "format": {
              "type": "json_schema"
            }
          },
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "text",
              "text": "{\"answer\":\"yes\"}"
            }
          ],
          "stop_reason": "end_turn",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "ANTHROPIC-LOSE-OUTPUT-SCHEMA-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
      "findings": [
        {
          "code": "TOOL_ARGS_INCOMPLETE",
          "path": "$.payload[0].arguments.answer",
          "kind": "MISSING",
          "expected": "tool arguments matching the intent schema",
          "actual": "required property \"answer\" is missing from the payload",
          "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
          "adapter_id": "vercel-ai-anthropic"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_tool",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "TOOL_ARGS_INCOMPLETE",
            "path": "$.payload[0].arguments.answer",
            "kind": "MISSING",
            "expected": "tool arguments matching the intent schema",
            "actual": "required property \"answer\" is missing from the payload",
            "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
            "adapter_id": "vercel-ai-anthropic"
          }
        ],
        "normalizedCategory": "TOOL_ARGUMENTS",
        "adapterClaim": "TOOL_ARGUMENTS",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"TOOL_ARGUMENTS\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[{\"actual\":\"required property \\\"answer\\\" is missing from the payload\",\"adapter_id\":\"vercel-ai-anthropic\",\"code\":\"TOOL_ARGS_INCOMPLETE\",\"expected\":\"tool arguments matching the intent schema\",\"fixture_id\":\"ANTHROPIC-JSONTOOL-HEADER-NEG-01\",\"kind\":\"MISSING\",\"path\":\"$.payload[0].arguments.answer\"}],\"fixtureId\":\"ANTHROPIC-JSONTOOL-HEADER-NEG-01\",\"mode\":\"json_tool\",\"normalizedCategory\":\"TOOL_ARGUMENTS\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ],
          "tools": [
            {
              "name": "json",
              "description": "Respond with a JSON object.",
              "input_schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          ],
          "tool_choice": {
            "type": "any",
            "disable_parallel_tool_use": true
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "tool_use",
              "id": "toolu_synth_01",
              "name": "json",
              "input": {}
            }
          ],
          "stop_reason": "tool_use",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {},
          "text": "{}",
          "finishReason": "stop",
          "toolCalls": [
            {
              "id": "toolu_synth_01",
              "name": "json",
              "arguments": "{}"
            }
          ]
        }
      },
      "durationMs": 0,
      "mutation_id": "ANTHROPIC-LOSE-TOOL-USE-ARGS-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
      "findings": [
        {
          "code": "BETA_HEADER_MISSING",
          "path": "$.headers.anthropic-beta",
          "kind": "MISSING",
          "expected": "structured-outputs-2025-11-13",
          "actual": null,
          "fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
          "adapter_id": "vercel-ai-anthropic"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-JSONSCHEMA-BASIC-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_schema",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "BETA_HEADER_MISSING",
            "path": "$.headers.anthropic-beta",
            "kind": "MISSING",
            "expected": "structured-outputs-2025-11-13",
            "actual": null,
            "fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
            "adapter_id": "vercel-ai-anthropic"
          }
        ],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[{\"actual\":null,\"adapter_id\":\"vercel-ai-anthropic\",\"code\":\"BETA_HEADER_MISSING\",\"expected\":\"structured-outputs-2025-11-13\",\"fixture_id\":\"ANTHROPIC-JSONSCHEMA-BASIC-01\",\"kind\":\"MISSING\",\"path\":\"$.headers.anthropic-beta\"}],\"fixtureId\":\"ANTHROPIC-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "output_config": {
            "format": {
              "type": "json_schema",
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "additionalProperties": false,
                "required": [
                  "answer"
                ]
              }
            }
          },
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "text",
              "text": "{\"answer\":\"yes\"}"
            }
          ],
          "stop_reason": "end_turn",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "ANTHROPIC-NATIVE-MISSING-BETA-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
      "findings": [
        {
          "code": "PARAM_DROPPED",
          "path": "$.response_format",
          "kind": "MISSING",
          "expected": "{\"json_schema\":{\"name\":\"answer\",\"schema\":{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"},\"strict\":true},\"type\":\"json_schema\"}",
          "actual": null,
          "fixture_id": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
          "adapter_id": "litellm-zai"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
        "adapterId": "litellm-zai",
        "mode": "json_schema",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "PARAM_DROPPED",
            "path": "$.response_format",
            "kind": "MISSING",
            "expected": "{\"json_schema\":{\"name\":\"answer\",\"schema\":{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"},\"strict\":true},\"type\":\"json_schema\"}",
            "actual": null,
            "fixture_id": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
            "adapter_id": "litellm-zai"
          }
        ],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"litellm-zai\",\"findings\":[{\"actual\":null,\"adapter_id\":\"litellm-zai\",\"code\":\"PARAM_DROPPED\",\"expected\":\"{\\\"json_schema\\\":{\\\"name\\\":\\\"answer\\\",\\\"schema\\\":{\\\"additionalProperties\\\":false,\\\"properties\\\":{\\\"answer\\\":{\\\"type\\\":\\\"string\\\"}},\\\"required\\\":[\\\"answer\\\"],\\\"type\\\":\\\"object\\\"},\\\"strict\\\":true},\\\"type\\\":\\\"json_schema\\\"}\",\"fixture_id\":\"LITELLM-ZAI-JSONSCHEMA-BASIC-01\",\"kind\":\"MISSING\",\"path\":\"$.response_format\"}],\"fixtureId\":\"LITELLM-ZAI-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "LITELLM-DROP-RESPONSE-FORMAT-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-MODE-SWITCH-01",
      "findings": [
        {
          "code": "UNSUPPORTED_PARAM_LEAKED",
          "path": "$.json_mode",
          "kind": "UNEXPECTED",
          "expected": "null",
          "actual": "true",
          "fixture_id": "LITELLM-ZAI-MODE-SWITCH-01",
          "adapter_id": "litellm-zai"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-MODE-SWITCH-01",
        "adapterId": "litellm-zai",
        "mode": "json_object",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "UNSUPPORTED_PARAM_LEAKED",
            "path": "$.json_mode",
            "kind": "UNEXPECTED",
            "expected": "null",
            "actual": "true",
            "fixture_id": "LITELLM-ZAI-MODE-SWITCH-01",
            "adapter_id": "litellm-zai"
          }
        ],
        "normalizedCategory": "JSON_OBJECT_TEXT",
        "adapterClaim": "JSON_OBJECT_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"JSON_OBJECT_TEXT\",\"adapterId\":\"litellm-zai\",\"findings\":[{\"actual\":\"true\",\"adapter_id\":\"litellm-zai\",\"code\":\"UNSUPPORTED_PARAM_LEAKED\",\"expected\":\"null\",\"fixture_id\":\"LITELLM-ZAI-MODE-SWITCH-01\",\"kind\":\"UNEXPECTED\",\"path\":\"$.json_mode\"}],\"fixtureId\":\"LITELLM-ZAI-MODE-SWITCH-01\",\"mode\":\"json_object\",\"normalizedCategory\":\"JSON_OBJECT_TEXT\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-MODE-SWITCH-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_object"
          },
          "json_mode": true
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "LITELLM-JSON-MODE-LEAK-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
      "findings": [
        {
          "code": "JSON_TOOL_AS_FREE_TEXT",
          "path": "$.tools",
          "kind": "MISSING",
          "expected": "[{\"function\":{\"description\":\"Return the answer as JSON.\",\"name\":\"answer\",\"parameters\":{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"}},\"type\":\"function\"}]",
          "actual": null,
          "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
          "adapter_id": "litellm-zai"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
        "adapterId": "litellm-zai",
        "mode": "json_tool",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "JSON_TOOL_AS_FREE_TEXT",
            "path": "$.tools",
            "kind": "MISSING",
            "expected": "[{\"function\":{\"description\":\"Return the answer as JSON.\",\"name\":\"answer\",\"parameters\":{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"}},\"type\":\"function\"}]",
            "actual": null,
            "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
            "adapter_id": "litellm-zai"
          }
        ],
        "normalizedCategory": "TOOL_ARGUMENTS",
        "adapterClaim": "TOOL_ARGUMENTS",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"TOOL_ARGUMENTS\",\"adapterId\":\"litellm-zai\",\"findings\":[{\"actual\":null,\"adapter_id\":\"litellm-zai\",\"code\":\"JSON_TOOL_AS_FREE_TEXT\",\"expected\":\"[{\\\"function\\\":{\\\"description\\\":\\\"Return the answer as JSON.\\\",\\\"name\\\":\\\"answer\\\",\\\"parameters\\\":{\\\"additionalProperties\\\":false,\\\"properties\\\":{\\\"answer\\\":{\\\"type\\\":\\\"string\\\"}},\\\"required\\\":[\\\"answer\\\"],\\\"type\\\":\\\"object\\\"}},\\\"type\\\":\\\"function\\\"}]\",\"fixture_id\":\"LITELLM-ZAI-RESPONSE-TOOL-ARGS-01\",\"kind\":\"MISSING\",\"path\":\"$.tools\"}],\"fixtureId\":\"LITELLM-ZAI-RESPONSE-TOOL-ARGS-01\",\"mode\":\"json_tool\",\"normalizedCategory\":\"TOOL_ARGUMENTS\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_object"
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": null,
                "tool_calls": [
                  {
                    "id": "call_synth_01",
                    "type": "function",
                    "function": {
                      "name": "answer",
                      "arguments": "{\"answer\":\"yes\"}"
                    }
                  }
                ]
              },
              "finish_reason": "tool_calls"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": null,
          "refusal": null,
          "finishReason": "tool_calls",
          "toolCalls": [
            {
              "id": "call_synth_01",
              "name": "answer",
              "arguments": "{\"answer\":\"yes\"}"
            }
          ]
        }
      },
      "durationMs": 0,
      "mutation_id": "LITELLM-JSONTOOL-AS-FREE-TEXT-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
      "findings": [
        {
          "code": "TOOL_CHOICE_DROPPED",
          "path": "$.tool_choice",
          "kind": "MISSING",
          "expected": "{\"function\":{\"name\":\"answer\"},\"type\":\"function\"}",
          "actual": null,
          "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
          "adapter_id": "litellm-zai"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
        "adapterId": "litellm-zai",
        "mode": "json_tool",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "TOOL_CHOICE_DROPPED",
            "path": "$.tool_choice",
            "kind": "MISSING",
            "expected": "{\"function\":{\"name\":\"answer\"},\"type\":\"function\"}",
            "actual": null,
            "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
            "adapter_id": "litellm-zai"
          }
        ],
        "normalizedCategory": "TOOL_ARGUMENTS",
        "adapterClaim": "TOOL_ARGUMENTS",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"TOOL_ARGUMENTS\",\"adapterId\":\"litellm-zai\",\"findings\":[{\"actual\":null,\"adapter_id\":\"litellm-zai\",\"code\":\"TOOL_CHOICE_DROPPED\",\"expected\":\"{\\\"function\\\":{\\\"name\\\":\\\"answer\\\"},\\\"type\\\":\\\"function\\\"}\",\"fixture_id\":\"LITELLM-ZAI-RESPONSE-TOOL-ARGS-01\",\"kind\":\"MISSING\",\"path\":\"$.tool_choice\"}],\"fixtureId\":\"LITELLM-ZAI-RESPONSE-TOOL-ARGS-01\",\"mode\":\"json_tool\",\"normalizedCategory\":\"TOOL_ARGUMENTS\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "tools": [
            {
              "type": "function",
              "function": {
                "name": "answer",
                "description": "Return the answer as JSON.",
                "parameters": {
                  "type": "object",
                  "properties": {
                    "answer": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "answer"
                  ],
                  "additionalProperties": false
                }
              }
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": null,
                "tool_calls": [
                  {
                    "id": "call_synth_01",
                    "type": "function",
                    "function": {
                      "name": "answer",
                      "arguments": "{\"answer\":\"yes\"}"
                    }
                  }
                ]
              },
              "finish_reason": "tool_calls"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": null,
          "refusal": null,
          "finishReason": "tool_calls",
          "toolCalls": [
            {
              "id": "call_synth_01",
              "name": "answer",
              "arguments": "{\"answer\":\"yes\"}"
            }
          ]
        }
      },
      "durationMs": 0,
      "mutation_id": "LITELLM-LOSE-TOOL-CHOICE-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
      "findings": [
        {
          "code": "TOOLS_DROPPED",
          "path": "$.tools",
          "kind": "MISSING",
          "expected": "[{\"function\":{\"description\":\"Return the answer as JSON.\",\"name\":\"answer\",\"parameters\":{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"}},\"type\":\"function\"}]",
          "actual": null,
          "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
          "adapter_id": "litellm-zai"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
        "adapterId": "litellm-zai",
        "mode": "json_tool",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "TOOLS_DROPPED",
            "path": "$.tools",
            "kind": "MISSING",
            "expected": "[{\"function\":{\"description\":\"Return the answer as JSON.\",\"name\":\"answer\",\"parameters\":{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"}},\"type\":\"function\"}]",
            "actual": null,
            "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
            "adapter_id": "litellm-zai"
          }
        ],
        "normalizedCategory": "TOOL_ARGUMENTS",
        "adapterClaim": "TOOL_ARGUMENTS",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"TOOL_ARGUMENTS\",\"adapterId\":\"litellm-zai\",\"findings\":[{\"actual\":null,\"adapter_id\":\"litellm-zai\",\"code\":\"TOOLS_DROPPED\",\"expected\":\"[{\\\"function\\\":{\\\"description\\\":\\\"Return the answer as JSON.\\\",\\\"name\\\":\\\"answer\\\",\\\"parameters\\\":{\\\"additionalProperties\\\":false,\\\"properties\\\":{\\\"answer\\\":{\\\"type\\\":\\\"string\\\"}},\\\"required\\\":[\\\"answer\\\"],\\\"type\\\":\\\"object\\\"}},\\\"type\\\":\\\"function\\\"}]\",\"fixture_id\":\"LITELLM-ZAI-RESPONSE-TOOL-ARGS-01\",\"kind\":\"MISSING\",\"path\":\"$.tools\"}],\"fixtureId\":\"LITELLM-ZAI-RESPONSE-TOOL-ARGS-01\",\"mode\":\"json_tool\",\"normalizedCategory\":\"TOOL_ARGUMENTS\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "tool_choice": {
            "type": "function",
            "function": {
              "name": "answer"
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": null,
                "tool_calls": [
                  {
                    "id": "call_synth_01",
                    "type": "function",
                    "function": {
                      "name": "answer",
                      "arguments": "{\"answer\":\"yes\"}"
                    }
                  }
                ]
              },
              "finish_reason": "tool_calls"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": null,
          "refusal": null,
          "finishReason": "tool_calls",
          "toolCalls": [
            {
              "id": "call_synth_01",
              "name": "answer",
              "arguments": "{\"answer\":\"yes\"}"
            }
          ]
        }
      },
      "durationMs": 0,
      "mutation_id": "LITELLM-LOSE-TOOLS-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
      "findings": [
        {
          "code": "TOOL_CALL_NOT_NORMALIZED",
          "path": "$.response.adapterOutcome",
          "kind": "VALUE_CHANGED",
          "expected": "wire tool call normalized as TOOL_ARGUMENTS",
          "actual": "adapter returned text instead of the forced tool call",
          "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
          "adapter_id": "litellm-zai"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
        "adapterId": "litellm-zai",
        "mode": "json_tool",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "TOOL_CALL_NOT_NORMALIZED",
            "path": "$.response.adapterOutcome",
            "kind": "VALUE_CHANGED",
            "expected": "wire tool call normalized as TOOL_ARGUMENTS",
            "actual": "adapter returned text instead of the forced tool call",
            "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
            "adapter_id": "litellm-zai"
          }
        ],
        "normalizedCategory": "TOOL_ARGUMENTS",
        "adapterClaim": "TEXT_INSTEAD_OF_TOOL_CALL",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"TEXT_INSTEAD_OF_TOOL_CALL\",\"adapterId\":\"litellm-zai\",\"findings\":[{\"actual\":\"adapter returned text instead of the forced tool call\",\"adapter_id\":\"litellm-zai\",\"code\":\"TOOL_CALL_NOT_NORMALIZED\",\"expected\":\"wire tool call normalized as TOOL_ARGUMENTS\",\"fixture_id\":\"LITELLM-ZAI-RESPONSE-TOOL-ARGS-01\",\"kind\":\"VALUE_CHANGED\",\"path\":\"$.response.adapterOutcome\"}],\"fixtureId\":\"LITELLM-ZAI-RESPONSE-TOOL-ARGS-01\",\"mode\":\"json_tool\",\"normalizedCategory\":\"TOOL_ARGUMENTS\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "tools": [
            {
              "type": "function",
              "function": {
                "name": "answer",
                "description": "Return the answer as JSON.",
                "parameters": {
                  "type": "object",
                  "properties": {
                    "answer": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "answer"
                  ],
                  "additionalProperties": false
                }
              }
            }
          ],
          "tool_choice": {
            "type": "function",
            "function": {
              "name": "answer"
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": null,
                "tool_calls": [
                  {
                    "id": "call_synth_01",
                    "type": "function",
                    "function": {
                      "name": "answer",
                      "arguments": "{\"answer\":\"yes\"}"
                    }
                  }
                ]
              },
              "finish_reason": "tool_calls"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "LITELLM-TOOL-CALL-NOT-NORMALIZED-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
      "findings": [
        {
          "code": "PARAM_DROPPED",
          "path": "$.response_format",
          "kind": "MISSING",
          "expected": "{\"json_schema\":{\"name\":\"answer\",\"schema\":{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"},\"strict\":true},\"type\":\"json_schema\"}",
          "actual": null,
          "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
          "adapter_id": "openai-node"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "PARAM_DROPPED",
            "path": "$.response_format",
            "kind": "MISSING",
            "expected": "{\"json_schema\":{\"name\":\"answer\",\"schema\":{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"},\"strict\":true},\"type\":\"json_schema\"}",
            "actual": null,
            "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
            "adapter_id": "openai-node"
          }
        ],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[{\"actual\":null,\"adapter_id\":\"openai-node\",\"code\":\"PARAM_DROPPED\",\"expected\":\"{\\\"json_schema\\\":{\\\"name\\\":\\\"answer\\\",\\\"schema\\\":{\\\"additionalProperties\\\":false,\\\"properties\\\":{\\\"answer\\\":{\\\"type\\\":\\\"string\\\"}},\\\"required\\\":[\\\"answer\\\"],\\\"type\\\":\\\"object\\\"},\\\"strict\\\":true},\\\"type\\\":\\\"json_schema\\\"}\",\"fixture_id\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"kind\":\"MISSING\",\"path\":\"$.response_format\"}],\"fixtureId\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "OPENAI-DROP-RESPONSE-FORMAT-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
      "findings": [
        {
          "code": "SCHEMA_DROPPED",
          "path": "$.response_format.json_schema.schema",
          "kind": "MISSING",
          "expected": "{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"}",
          "actual": null,
          "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
          "adapter_id": "openai-node"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "SCHEMA_DROPPED",
            "path": "$.response_format.json_schema.schema",
            "kind": "MISSING",
            "expected": "{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"}",
            "actual": null,
            "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
            "adapter_id": "openai-node"
          }
        ],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[{\"actual\":null,\"adapter_id\":\"openai-node\",\"code\":\"SCHEMA_DROPPED\",\"expected\":\"{\\\"additionalProperties\\\":false,\\\"properties\\\":{\\\"answer\\\":{\\\"type\\\":\\\"string\\\"}},\\\"required\\\":[\\\"answer\\\"],\\\"type\\\":\\\"object\\\"}\",\"fixture_id\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"kind\":\"MISSING\",\"path\":\"$.response_format.json_schema.schema\"}],\"fixtureId\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "OPENAI-DROP-SCHEMA-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
      "findings": [
        {
          "code": "FIELD_WRONG_LEVEL",
          "path": "$.response_format.json_schema.schema",
          "kind": "MISSING",
          "expected": "{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"}",
          "actual": "present at $.response_format.schema instead of $.response_format.json_schema.schema",
          "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
          "adapter_id": "openai-node"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "FIELD_WRONG_LEVEL",
            "path": "$.response_format.json_schema.schema",
            "kind": "MISSING",
            "expected": "{\"additionalProperties\":false,\"properties\":{\"answer\":{\"type\":\"string\"}},\"required\":[\"answer\"],\"type\":\"object\"}",
            "actual": "present at $.response_format.schema instead of $.response_format.json_schema.schema",
            "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
            "adapter_id": "openai-node"
          }
        ],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[{\"actual\":\"present at $.response_format.schema instead of $.response_format.json_schema.schema\",\"adapter_id\":\"openai-node\",\"code\":\"FIELD_WRONG_LEVEL\",\"expected\":\"{\\\"additionalProperties\\\":false,\\\"properties\\\":{\\\"answer\\\":{\\\"type\\\":\\\"string\\\"}},\\\"required\\\":[\\\"answer\\\"],\\\"type\\\":\\\"object\\\"}\",\"fixture_id\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"kind\":\"MISSING\",\"path\":\"$.response_format.json_schema.schema\"}],\"fixtureId\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true
            },
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "OPENAI-FIELD-WRONG-LEVEL-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      "findings": [
        {
          "code": "PROVIDER_ERROR_AS_SUCCESS",
          "path": "$.response.adapterOutcome",
          "kind": "VALUE_CHANGED",
          "expected": "provider error normalized as PROVIDER_ERROR",
          "actual": "adapter recorded success (STRUCTURED_TEXT)",
          "fixture_id": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
          "adapter_id": "openai-node"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "PROVIDER_ERROR_AS_SUCCESS",
            "path": "$.response.adapterOutcome",
            "kind": "VALUE_CHANGED",
            "expected": "provider error normalized as PROVIDER_ERROR",
            "actual": "adapter recorded success (STRUCTURED_TEXT)",
            "fixture_id": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
            "adapter_id": "openai-node"
          }
        ],
        "normalizedCategory": "PROVIDER_ERROR",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[{\"actual\":\"adapter recorded success (STRUCTURED_TEXT)\",\"adapter_id\":\"openai-node\",\"code\":\"PROVIDER_ERROR_AS_SUCCESS\",\"expected\":\"provider error normalized as PROVIDER_ERROR\",\"fixture_id\":\"OPENAI-BOUNDARY-PROVIDER-ERROR-01\",\"kind\":\"VALUE_CHANGED\",\"path\":\"$.response.adapterOutcome\"}],\"fixtureId\":\"OPENAI-BOUNDARY-PROVIDER-ERROR-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"PROVIDER_ERROR\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 500,
        "responseBody": {
          "error": {
            "message": "Internal server error (synthetic).",
            "type": "server_error",
            "code": "internal_error"
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "OPENAI-PROVIDER-ERROR-AS-SUCCESS-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
      "findings": [
        {
          "code": "MODE_SWAPPED",
          "path": "$.response_format.type",
          "kind": "VALUE_CHANGED",
          "expected": "json_schema",
          "actual": "json_object",
          "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
          "adapter_id": "openai-node"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "MODE_SWAPPED",
            "path": "$.response_format.type",
            "kind": "VALUE_CHANGED",
            "expected": "json_schema",
            "actual": "json_object",
            "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
            "adapter_id": "openai-node"
          }
        ],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[{\"actual\":\"json_object\",\"adapter_id\":\"openai-node\",\"code\":\"MODE_SWAPPED\",\"expected\":\"json_schema\",\"fixture_id\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"kind\":\"VALUE_CHANGED\",\"path\":\"$.response_format.type\"}],\"fixtureId\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_object"
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "OPENAI-SCHEMA-MODE-SWAP-01"
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-mutations-20261204-095955",
      "generatedAtUtc": "2026-12-04T09:59:55.064Z",
      "status": "CONTRACT_VIOLATION",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
      "findings": [
        {
          "code": "STRICT_FLIPPED",
          "path": "$.response_format.json_schema.strict",
          "kind": "VALUE_CHANGED",
          "expected": "true",
          "actual": "false",
          "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
          "adapter_id": "openai-node"
        }
      ],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 1,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "CONTRACT_VIOLATION",
        "findings": [
          {
            "code": "STRICT_FLIPPED",
            "path": "$.response_format.json_schema.strict",
            "kind": "VALUE_CHANGED",
            "expected": "true",
            "actual": "false",
            "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
            "adapter_id": "openai-node"
          }
        ],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[{\"actual\":\"false\",\"adapter_id\":\"openai-node\",\"code\":\"STRICT_FLIPPED\",\"expected\":\"true\",\"fixture_id\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"kind\":\"VALUE_CHANGED\",\"path\":\"$.response_format.json_schema.strict\"}],\"fixtureId\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"CONTRACT_VIOLATION\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": false,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 0,
      "mutation_id": "OPENAI-STRICT-FLIP-01"
    }
  ],
  "mutationSummary": {
    "detected": 18,
    "total": 18,
    "missed": []
  },
  "selfHash": "80d3aaadad6d89001db70905f00b8d916c9433d702aac249b833805d821769e9"
}
```
END FILE: 04_source/src/ui/data/mutations-report.json

## 04_source/src/ui/data/run-report.json

- SHA-256: `34cac21a7d59ba8ce08af18e356811e9e97aa25d0ae8c491afdfc6f1ec83abac`
- Bytes: 90946

START FILE: 04_source/src/ui/data/run-report.json
```json
{
  "schema_version": "provider-contract.report/v1",
  "kind": "run",
  "run_id": "pc-core-20261204-095829",
  "generatedAtUtc": "2026-12-04T09:58:29.718Z",
  "suite": "core",
  "status": "PASS",
  "summary": {
    "total": 30,
    "pass": 28,
    "contractViolation": 0,
    "expectedUnsupported": 0,
    "notApplicable": 2,
    "harnessError": 0,
    "inconclusive": 0
  },
  "adapters": [
    {
      "id": "openai-node",
      "sdkName": "openai",
      "sdkVersion": "7.69.0"
    },
    {
      "id": "vercel-ai-anthropic",
      "sdkName": "@ai-sdk/anthropic",
      "sdkVersion": "4.0.114"
    },
    {
      "id": "litellm-zai",
      "sdkName": "litellm",
      "sdkVersion": "1.112.1"
    }
  ],
  "durationMs": 64098,
  "runHash": "d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c",
  "results": [
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "INCOMPLETE",
        "adapterClaim": "INCOMPLETE",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"INCOMPLETE\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[],\"fixtureId\":\"ANTHROPIC-BOUNDARY-INCOMPLETE-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"INCOMPLETE\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "output_config": {
            "format": {
              "type": "json_schema",
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "additionalProperties": false,
                "required": [
                  "answer"
                ]
              }
            }
          },
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "text",
              "text": "{\"answer\":\"ye"
            }
          ],
          "stop_reason": "max_tokens",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedError": {
          "category": "INCOMPLETE",
          "messageClass": "AI_NoObjectGeneratedError"
        }
      },
      "durationMs": 84
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "PROVIDER_ERROR",
        "adapterClaim": "PROVIDER_ERROR",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"PROVIDER_ERROR\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[],\"fixtureId\":\"ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"PROVIDER_ERROR\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "output_config": {
            "format": {
              "type": "json_schema",
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "additionalProperties": false,
                "required": [
                  "answer"
                ]
              }
            }
          },
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ]
        },
        "responseStatus": 429,
        "responseBody": {
          "type": "error",
          "error": {
            "type": "rate_limit_error",
            "message": "Rate limit exceeded (synthetic)."
          }
        },
        "normalizedError": {
          "category": "PROVIDER_ERROR",
          "code": "429",
          "messageClass": "AI_APICallError"
        }
      },
      "durationMs": 21
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-BOUNDARY-REFUSAL-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-BOUNDARY-REFUSAL-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "REFUSAL",
        "adapterClaim": "REFUSAL",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"REFUSAL\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[],\"fixtureId\":\"ANTHROPIC-BOUNDARY-REFUSAL-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"REFUSAL\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-BOUNDARY-REFUSAL-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "output_config": {
            "format": {
              "type": "json_schema",
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "additionalProperties": false,
                "required": [
                  "answer"
                ]
              }
            }
          },
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "text",
              "text": "I can't help with that."
            }
          ],
          "stop_reason": "refusal",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedError": {
          "category": "REFUSAL",
          "messageClass": "AI_NoObjectGeneratedError"
        }
      },
      "durationMs": 6
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-JSONSCHEMA-BASIC-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[],\"fixtureId\":\"ANTHROPIC-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "output_config": {
            "format": {
              "type": "json_schema",
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "additionalProperties": false,
                "required": [
                  "answer"
                ]
              }
            }
          },
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "text",
              "text": "{\"answer\":\"yes\"}"
            }
          ],
          "stop_reason": "end_turn",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 5
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-JSONSCHEMA-NESTED-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-JSONSCHEMA-NESTED-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[],\"fixtureId\":\"ANTHROPIC-JSONSCHEMA-NESTED-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-JSONSCHEMA-NESTED-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "output_config": {
            "format": {
              "type": "json_schema",
              "schema": {
                "title": "ContactSummary",
                "description": "Synthetic nested contact summary used only for wire-contract checks.",
                "type": "object",
                "properties": {
                  "name": {
                    "type": "string",
                    "description": "min length: 1; max length: 80."
                  },
                  "age": {
                    "type": "integer",
                    "description": "minimum: 0; maximum: 150."
                  },
                  "address": {
                    "type": "object",
                    "properties": {
                      "city": {
                        "type": "string"
                      },
                      "postcode": {
                        "type": "string",
                        "description": "min length: 3; max length: 10."
                      }
                    },
                    "additionalProperties": false,
                    "required": [
                      "city"
                    ]
                  },
                  "tags": {
                    "type": "array",
                    "items": {
                      "type": "string"
                    },
                    "description": "min items: 0; max items: 5."
                  },
                  "status": {
                    "enum": [
                      "new",
                      "active",
                      "closed"
                    ],
                    "type": "string"
                  }
                },
                "additionalProperties": false,
                "required": [
                  "name",
                  "age",
                  "address",
                  "tags",
                  "status"
                ]
              }
            }
          },
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "text",
              "text": "{\"answer\":\"yes\"}"
            }
          ],
          "stop_reason": "end_turn",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 7
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[],\"fixtureId\":\"ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "output_config": {
            "format": {
              "type": "json_schema",
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "additionalProperties": false,
                "required": [
                  "answer"
                ]
              }
            }
          },
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "text",
              "text": "{\"answer\":\"yes\"}"
            }
          ],
          "stop_reason": "end_turn",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 5
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_tool",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "TOOL_ARGUMENTS",
        "adapterClaim": "TOOL_ARGUMENTS",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"TOOL_ARGUMENTS\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[],\"fixtureId\":\"ANTHROPIC-JSONTOOL-HEADER-NEG-01\",\"mode\":\"json_tool\",\"normalizedCategory\":\"TOOL_ARGUMENTS\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ],
          "tools": [
            {
              "name": "json",
              "description": "Respond with a JSON object.",
              "input_schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          ],
          "tool_choice": {
            "type": "any",
            "disable_parallel_tool_use": true
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "tool_use",
              "id": "toolu_synth_01",
              "name": "json",
              "input": {
                "answer": "yes"
              }
            }
          ],
          "stop_reason": "tool_use",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": [
            {
              "id": "toolu_synth_01",
              "name": "json",
              "arguments": "{\"answer\":\"yes\"}"
            }
          ]
        }
      },
      "durationMs": 11
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "NOT_APPLICABLE",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-MODE-SWITCH-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 1,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-MODE-SWITCH-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_object",
        "verdict": "NOT_APPLICABLE",
        "findings": [],
        "normalizedCategory": null,
        "adapterClaim": null,
        "resolution": null,
        "canonical": "{\"adapterClaim\":null,\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[],\"fixtureId\":\"ANTHROPIC-MODE-SWITCH-01\",\"mode\":\"json_object\",\"normalizedCategory\":null,\"resolution\":null,\"verdict\":\"NOT_APPLICABLE\"}"
      },
      "observation": null,
      "durationMs": 0
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "NOT_APPLICABLE",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-RESPONSE-JSON-OBJECT-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 0,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 1,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-RESPONSE-JSON-OBJECT-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_object",
        "verdict": "NOT_APPLICABLE",
        "findings": [],
        "normalizedCategory": null,
        "adapterClaim": null,
        "resolution": null,
        "canonical": "{\"adapterClaim\":null,\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[],\"fixtureId\":\"ANTHROPIC-RESPONSE-JSON-OBJECT-01\",\"mode\":\"json_object\",\"normalizedCategory\":null,\"resolution\":null,\"verdict\":\"NOT_APPLICABLE\"}"
      },
      "observation": null,
      "durationMs": 0
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "vercel-ai-anthropic",
        "sdk_version": "4.0.114"
      },
      "fixture_id": "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01",
        "adapterId": "vercel-ai-anthropic",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"vercel-ai-anthropic\",\"findings\":[],\"fixtureId\":\"ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "vercel-ai-anthropic",
        "fixtureId": "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01",
        "method": "POST",
        "path": "/v1/messages",
        "headers": {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01"
        },
        "requestBody": {
          "model": "claude-sonnet-4-5-20250929",
          "max_tokens": 64000,
          "output_config": {
            "format": {
              "type": "json_schema",
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "additionalProperties": false,
                "required": [
                  "answer"
                ]
              }
            }
          },
          "messages": [
            {
              "role": "user",
              "content": [
                {
                  "type": "text",
                  "text": "Answer with JSON."
                }
              ]
            }
          ]
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "msg_synth_01",
          "type": "message",
          "role": "assistant",
          "model": "claude-sonnet-4-5-20250929",
          "content": [
            {
              "type": "text",
              "text": "{\"answer\":\"yes\"}"
            }
          ],
          "stop_reason": "end_turn",
          "usage": {
            "input_tokens": 10,
            "output_tokens": 5
          }
        },
        "normalizedResult": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 4
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01",
        "adapterId": "litellm-zai",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "EXPLICIT_UNSUPPORTED",
        "adapterClaim": "EXPLICIT_UNSUPPORTED",
        "resolution": "EXPLICIT_UNSUPPORTED",
        "canonical": "{\"adapterClaim\":\"EXPLICIT_UNSUPPORTED\",\"adapterId\":\"litellm-zai\",\"findings\":[],\"fixtureId\":\"LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"EXPLICIT_UNSUPPORTED\",\"resolution\":\"EXPLICIT_UNSUPPORTED\",\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 400,
        "responseBody": {
          "error": {
            "message": "response_format of type json_schema is not supported for this model (synthetic).",
            "type": "invalid_request_error",
            "code": "unsupported_response_format"
          }
        },
        "normalizedError": {
          "category": "EXPLICIT_UNSUPPORTED",
          "code": "400",
          "messageClass": "BadRequestError"
        }
      },
      "durationMs": 6210
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-BOUNDARY-INCOMPLETE-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-BOUNDARY-INCOMPLETE-01",
        "adapterId": "litellm-zai",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "INCOMPLETE",
        "adapterClaim": "INCOMPLETE",
        "resolution": "NATIVE_PASSTHROUGH",
        "canonical": "{\"adapterClaim\":\"INCOMPLETE\",\"adapterId\":\"litellm-zai\",\"findings\":[],\"fixtureId\":\"LITELLM-ZAI-BOUNDARY-INCOMPLETE-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"INCOMPLETE\",\"resolution\":\"NATIVE_PASSTHROUGH\",\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-BOUNDARY-INCOMPLETE-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"ye"
              },
              "finish_reason": "length"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"ye",
          "refusal": null,
          "finishReason": "length",
          "toolCalls": null
        }
      },
      "durationMs": 6140
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-BOUNDARY-REFUSAL-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-BOUNDARY-REFUSAL-01",
        "adapterId": "litellm-zai",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "REFUSAL",
        "adapterClaim": "REFUSAL",
        "resolution": "NATIVE_PASSTHROUGH",
        "canonical": "{\"adapterClaim\":\"REFUSAL\",\"adapterId\":\"litellm-zai\",\"findings\":[],\"fixtureId\":\"LITELLM-ZAI-BOUNDARY-REFUSAL-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"REFUSAL\",\"resolution\":\"NATIVE_PASSTHROUGH\",\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-BOUNDARY-REFUSAL-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": null,
                "refusal": "I can't help with that."
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": null,
          "refusal": "I can't help with that.",
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 6467
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
        "adapterId": "litellm-zai",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": "NATIVE_PASSTHROUGH",
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"litellm-zai\",\"findings\":[],\"fixtureId\":\"LITELLM-ZAI-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":\"NATIVE_PASSTHROUGH\",\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 6185
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-JSONSCHEMA-NESTED-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-JSONSCHEMA-NESTED-01",
        "adapterId": "litellm-zai",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": "NATIVE_PASSTHROUGH",
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"litellm-zai\",\"findings\":[],\"fixtureId\":\"LITELLM-ZAI-JSONSCHEMA-NESTED-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":\"NATIVE_PASSTHROUGH\",\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-JSONSCHEMA-NESTED-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "contact_summary",
              "strict": true,
              "schema": {
                "type": "object",
                "title": "ContactSummary",
                "description": "Synthetic nested contact summary used only for wire-contract checks.",
                "properties": {
                  "name": {
                    "type": "string",
                    "minLength": 1,
                    "maxLength": 80
                  },
                  "age": {
                    "type": "integer",
                    "minimum": 0,
                    "maximum": 150
                  },
                  "address": {
                    "type": "object",
                    "properties": {
                      "city": {
                        "type": "string"
                      },
                      "postcode": {
                        "type": "string",
                        "minLength": 3,
                        "maxLength": 10
                      }
                    },
                    "required": [
                      "city"
                    ],
                    "additionalProperties": false
                  },
                  "tags": {
                    "type": "array",
                    "items": {
                      "type": "string"
                    },
                    "minItems": 0,
                    "maxItems": 5
                  },
                  "status": {
                    "type": "string",
                    "enum": [
                      "new",
                      "active",
                      "closed"
                    ]
                  }
                },
                "required": [
                  "name",
                  "age",
                  "address",
                  "tags",
                  "status"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 6920
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01",
        "adapterId": "litellm-zai",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": "NATIVE_PASSTHROUGH",
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"litellm-zai\",\"findings\":[],\"fixtureId\":\"LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":\"NATIVE_PASSTHROUGH\",\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": false,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 6338
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-MODE-SWITCH-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-MODE-SWITCH-01",
        "adapterId": "litellm-zai",
        "mode": "json_object",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "JSON_OBJECT_TEXT",
        "adapterClaim": "JSON_OBJECT_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"JSON_OBJECT_TEXT\",\"adapterId\":\"litellm-zai\",\"findings\":[],\"fixtureId\":\"LITELLM-ZAI-MODE-SWITCH-01\",\"mode\":\"json_object\",\"normalizedCategory\":\"JSON_OBJECT_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-MODE-SWITCH-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_object"
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 6179
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-RESPONSE-JSON-OBJECT-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-RESPONSE-JSON-OBJECT-01",
        "adapterId": "litellm-zai",
        "mode": "json_object",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "JSON_OBJECT_TEXT",
        "adapterClaim": "JSON_OBJECT_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"JSON_OBJECT_TEXT\",\"adapterId\":\"litellm-zai\",\"findings\":[],\"fixtureId\":\"LITELLM-ZAI-RESPONSE-JSON-OBJECT-01\",\"mode\":\"json_object\",\"normalizedCategory\":\"JSON_OBJECT_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-RESPONSE-JSON-OBJECT-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_object"
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 6429
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01",
        "adapterId": "litellm-zai",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": "NATIVE_PASSTHROUGH",
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"litellm-zai\",\"findings\":[],\"fixtureId\":\"LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":\"NATIVE_PASSTHROUGH\",\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 6194
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "litellm-zai",
        "sdk_version": "1.112.1"
      },
      "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
        "adapterId": "litellm-zai",
        "mode": "json_tool",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "TOOL_ARGUMENTS",
        "adapterClaim": "TOOL_ARGUMENTS",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"TOOL_ARGUMENTS\",\"adapterId\":\"litellm-zai\",\"findings\":[],\"fixtureId\":\"LITELLM-ZAI-RESPONSE-TOOL-ARGS-01\",\"mode\":\"json_tool\",\"normalizedCategory\":\"TOOL_ARGUMENTS\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "litellm-zai",
        "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
        "method": "POST",
        "path": "/chat/completions",
        "headers": {
          "accept": "application/json",
          "content-type": "application/json"
        },
        "requestBody": {
          "model": "glm-5.3",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "tools": [
            {
              "type": "function",
              "function": {
                "name": "answer",
                "description": "Return the answer as JSON.",
                "parameters": {
                  "type": "object",
                  "properties": {
                    "answer": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "answer"
                  ],
                  "additionalProperties": false
                }
              }
            }
          ],
          "tool_choice": {
            "type": "function",
            "function": {
              "name": "answer"
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "glm-5.3",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": null,
                "tool_calls": [
                  {
                    "id": "call_synth_01",
                    "type": "function",
                    "function": {
                      "name": "answer",
                      "arguments": "{\"answer\":\"yes\"}"
                    }
                  }
                ]
              },
              "finish_reason": "tool_calls"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": null,
          "refusal": null,
          "finishReason": "tool_calls",
          "toolCalls": [
            {
              "id": "call_synth_01",
              "name": "answer",
              "arguments": "{\"answer\":\"yes\"}"
            }
          ]
        }
      },
      "durationMs": 6762
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-BOUNDARY-INCOMPLETE-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-BOUNDARY-INCOMPLETE-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "INCOMPLETE",
        "adapterClaim": "INCOMPLETE",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"INCOMPLETE\",\"adapterId\":\"openai-node\",\"findings\":[],\"fixtureId\":\"OPENAI-BOUNDARY-INCOMPLETE-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"INCOMPLETE\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-BOUNDARY-INCOMPLETE-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"ye"
              },
              "finish_reason": "length"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"ye",
          "refusal": null,
          "finishReason": "length",
          "toolCalls": null
        }
      },
      "durationMs": 73
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "PROVIDER_ERROR",
        "adapterClaim": "PROVIDER_ERROR",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"PROVIDER_ERROR\",\"adapterId\":\"openai-node\",\"findings\":[],\"fixtureId\":\"OPENAI-BOUNDARY-PROVIDER-ERROR-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"PROVIDER_ERROR\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 500,
        "responseBody": {
          "error": {
            "message": "Internal server error (synthetic).",
            "type": "server_error",
            "code": "internal_error"
          }
        },
        "normalizedError": {
          "category": "PROVIDER_ERROR",
          "code": "internal_error",
          "messageClass": "server_error"
        }
      },
      "durationMs": 8
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-BOUNDARY-REFUSAL-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-BOUNDARY-REFUSAL-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "REFUSAL",
        "adapterClaim": "REFUSAL",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"REFUSAL\",\"adapterId\":\"openai-node\",\"findings\":[],\"fixtureId\":\"OPENAI-BOUNDARY-REFUSAL-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"REFUSAL\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-BOUNDARY-REFUSAL-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": null,
                "refusal": "I can't help with that."
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": null,
          "refusal": "I can't help with that.",
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 5
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[],\"fixtureId\":\"OPENAI-JSONSCHEMA-BASIC-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 3
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-JSONSCHEMA-NESTED-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-JSONSCHEMA-NESTED-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[],\"fixtureId\":\"OPENAI-JSONSCHEMA-NESTED-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-JSONSCHEMA-NESTED-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "contact_summary",
              "strict": true,
              "schema": {
                "type": "object",
                "title": "ContactSummary",
                "description": "Synthetic nested contact summary used only for wire-contract checks.",
                "properties": {
                  "name": {
                    "type": "string",
                    "minLength": 1,
                    "maxLength": 80
                  },
                  "age": {
                    "type": "integer",
                    "minimum": 0,
                    "maximum": 150
                  },
                  "address": {
                    "type": "object",
                    "properties": {
                      "city": {
                        "type": "string"
                      },
                      "postcode": {
                        "type": "string",
                        "minLength": 3,
                        "maxLength": 10
                      }
                    },
                    "required": [
                      "city"
                    ],
                    "additionalProperties": false
                  },
                  "tags": {
                    "type": "array",
                    "items": {
                      "type": "string"
                    },
                    "minItems": 0,
                    "maxItems": 5
                  },
                  "status": {
                    "type": "string",
                    "enum": [
                      "new",
                      "active",
                      "closed"
                    ]
                  }
                },
                "required": [
                  "name",
                  "age",
                  "address",
                  "tags",
                  "status"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 5
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-JSONSCHEMA-STRICT-FALSE-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-JSONSCHEMA-STRICT-FALSE-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[],\"fixtureId\":\"OPENAI-JSONSCHEMA-STRICT-FALSE-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-JSONSCHEMA-STRICT-FALSE-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": false,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 4
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-MODE-SWITCH-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-MODE-SWITCH-01",
        "adapterId": "openai-node",
        "mode": "json_object",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "JSON_OBJECT_TEXT",
        "adapterClaim": "JSON_OBJECT_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"JSON_OBJECT_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[],\"fixtureId\":\"OPENAI-MODE-SWITCH-01\",\"mode\":\"json_object\",\"normalizedCategory\":\"JSON_OBJECT_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-MODE-SWITCH-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_object"
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 4
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-RESPONSE-JSON-OBJECT-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-RESPONSE-JSON-OBJECT-01",
        "adapterId": "openai-node",
        "mode": "json_object",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "JSON_OBJECT_TEXT",
        "adapterClaim": "JSON_OBJECT_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"JSON_OBJECT_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[],\"fixtureId\":\"OPENAI-RESPONSE-JSON-OBJECT-01\",\"mode\":\"json_object\",\"normalizedCategory\":\"JSON_OBJECT_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-RESPONSE-JSON-OBJECT-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_object"
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 3
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
        "adapterId": "openai-node",
        "mode": "json_schema",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "STRUCTURED_TEXT",
        "adapterClaim": "STRUCTURED_TEXT",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"STRUCTURED_TEXT\",\"adapterId\":\"openai-node\",\"findings\":[],\"fixtureId\":\"OPENAI-RESPONSE-STRUCTURED-TEXT-01\",\"mode\":\"json_schema\",\"normalizedCategory\":\"STRUCTURED_TEXT\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "response_format": {
            "type": "json_schema",
            "json_schema": {
              "name": "answer",
              "strict": true,
              "schema": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": "{\"answer\":\"yes\"}"
              },
              "finish_reason": "stop"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      },
      "durationMs": 4
    },
    {
      "schema_version": "provider-contract.report/v1",
      "run_id": "pc-core-20261204-095829",
      "generatedAtUtc": "2026-12-04T09:58:29.718Z",
      "status": "PASS",
      "adapter": {
        "id": "openai-node",
        "sdk_version": "7.69.0"
      },
      "fixture_id": "OPENAI-RESPONSE-TOOL-ARGS-01",
      "findings": [],
      "summary": {
        "total": 1,
        "pass": 1,
        "contractViolation": 0,
        "expectedUnsupported": 0,
        "notApplicable": 0,
        "harnessError": 0,
        "inconclusive": 0
      },
      "verdict": {
        "fixtureId": "OPENAI-RESPONSE-TOOL-ARGS-01",
        "adapterId": "openai-node",
        "mode": "json_tool",
        "verdict": "PASS",
        "findings": [],
        "normalizedCategory": "TOOL_ARGUMENTS",
        "adapterClaim": "TOOL_ARGUMENTS",
        "resolution": null,
        "canonical": "{\"adapterClaim\":\"TOOL_ARGUMENTS\",\"adapterId\":\"openai-node\",\"findings\":[],\"fixtureId\":\"OPENAI-RESPONSE-TOOL-ARGS-01\",\"mode\":\"json_tool\",\"normalizedCategory\":\"TOOL_ARGUMENTS\",\"resolution\":null,\"verdict\":\"PASS\"}"
      },
      "observation": {
        "adapterId": "openai-node",
        "fixtureId": "OPENAI-RESPONSE-TOOL-ARGS-01",
        "method": "POST",
        "path": "/v1/chat/completions",
        "headers": {
          "content-type": "application/json",
          "accept": "application/json"
        },
        "requestBody": {
          "model": "gpt-4o-mini",
          "messages": [
            {
              "role": "user",
              "content": "Answer with JSON."
            }
          ],
          "tools": [
            {
              "type": "function",
              "function": {
                "name": "answer",
                "description": "Return the answer as JSON.",
                "parameters": {
                  "type": "object",
                  "properties": {
                    "answer": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "answer"
                  ],
                  "additionalProperties": false
                },
                "strict": true
              }
            }
          ],
          "tool_choice": {
            "type": "function",
            "function": {
              "name": "answer"
            }
          }
        },
        "responseStatus": 200,
        "responseBody": {
          "id": "chatcmpl-synth-01",
          "object": "chat.completion",
          "created": 1700000000,
          "model": "gpt-4o-mini",
          "choices": [
            {
              "index": 0,
              "message": {
                "role": "assistant",
                "content": null,
                "tool_calls": [
                  {
                    "id": "call_synth_01",
                    "type": "function",
                    "function": {
                      "name": "answer",
                      "arguments": "{\"answer\":\"yes\"}"
                    }
                  }
                ]
              },
              "finish_reason": "tool_calls"
            }
          ],
          "usage": {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "total_tokens": 15
          }
        },
        "normalizedResult": {
          "content": null,
          "refusal": null,
          "finishReason": "tool_calls",
          "toolCalls": [
            {
              "id": "call_synth_01",
              "name": "answer",
              "arguments": "{\"answer\":\"yes\"}"
            }
          ]
        }
      },
      "durationMs": 3
    }
  ],
  "selfHash": "d9a276a6c7e82f2acbf73c0ede6cf929f47507bdfc5488ab9587389e99295ed9"
}
```
END FILE: 04_source/src/ui/data/run-report.json

## 04_source/src/index.ts

- SHA-256: `81ed219ffbf0a74f53214d04769c3c0d990a3e7efa8611f16c263ab150b04f0f`
- Bytes: 838

START FILE: 04_source/src/index.ts
```ts
/**
 * P040 ProviderContract — entry point (T001 skeleton).
 *
 * The real runners, oracle, CLI and UI land in T002–T010. This module only
 * proves the TypeScript skeleton compiles under `strict: true` and exposes
 * the frozen spec identity. No network access, no real model, no real key.
 */

export const PROVIDER_CONTRACT_VERSION = "1.0.0";
export const PROJECT_ID = "P040";
export const REPORT_SCHEMA_VERSION = "provider-contract.report/v1";
export const FIXTURE_SCHEMA_VERSION = "provider-contract.fixture/v1";

/**
 * Canonical identity / intent / capability types live in
 * `src/core/types.ts` (frozen by T003). Re-exported here so there is
 * exactly one definition of each.
 */
export {
  ADAPTER_IDS,
  OUTPUT_MODES,
  SPEC_VERSION,
} from "./core/types.js";
export type { AdapterId, OutputMode } from "./core/types.js";
```
END FILE: 04_source/src/index.ts

## 04_source/index.html

- SHA-256: `046125e88ace3f6ae4305e845b22f87e3c609e11a6664e1235163d00e2a74992`
- Bytes: 326

START FILE: 04_source/index.html
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ProviderContract — Contract Matrix</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/ui/main.tsx"></script>
  </body>
</html>
```
END FILE: 04_source/index.html

## 04_source/tsconfig.json

- SHA-256: `0c21986c4d42f4f529e325938082a088e9c376fa0dff869b261dfd9c2f84516f`
- Bytes: 649

START FILE: 04_source/tsconfig.json
```json
{
  "compilerOptions": {
    "declaration": true,
    "esModuleInterop": true,
    "exactOptionalPropertyTypes": false,
    "forceConsistentCasingInFileNames": true,
    "isolatedModules": true,
    "lib": [
      "ES2022",
      "DOM",
      "DOM.Iterable"
    ],
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "noUncheckedIndexedAccess": true,
    "outDir": "dist",
    "resolveJsonModule": true,
    "rootDir": "src",
    "skipLibCheck": true,
    "sourceMap": false,
    "strict": true,
    "target": "ES2022",
    "jsx": "react-jsx"
  },
  "exclude": [
    "node_modules",
    "dist"
  ],
  "include": [
    "src/**/*"
  ]
}
```
END FILE: 04_source/tsconfig.json

## 04_source/vite.config.ts

- SHA-256: `5ecbf9486ef5e402f563f69a14989d56f4b6ff0c89a5013be50c3e63095b1c3f`
- Bytes: 483

START FILE: 04_source/vite.config.ts
```ts
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// P040 ProviderContract — Vite config (T010: React matrix UI).
// The dev server binds loopback only (127.0.0.1) — never 0.0.0.0
// (PROJECT_BOOK.md §12). No remote fonts, CDN or third-party scripts.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist-web",
    emptyOutDir: true,
  },
});
```
END FILE: 04_source/vite.config.ts

## 04_source/vitest.config.ts

- SHA-256: `67ab727cad4b8f6bc2f4f0cf2fc22d9fc46348b0f7fa60edb8937c474a632a19`
- Bytes: 402

START FILE: 04_source/vitest.config.ts
```ts
import { defineConfig } from "vitest/config";

// P040 ProviderContract — Vitest config (T010).
// Playwright page tests live in tests-e2e/ and must not be picked up
// by `npm test` (they need a browser + dev server, not the unit runner).
// Everything else keeps Vitest's defaults.
export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", "tests-e2e/**"],
  },
});
```
END FILE: 04_source/vitest.config.ts

## 04_source/playwright.config.ts

- SHA-256: `c9a824c795478e2acd5753510c22d04302c773f7b50fe5a7e61fe4708f5abe0b`
- Bytes: 646

START FILE: 04_source/playwright.config.ts
```ts
import { defineConfig } from "@playwright/test";

// P040 ProviderContract — Playwright config (T010).
// Tests only ever target loopback (127.0.0.1) — never a real provider.
// The webServer starts the Vite dev server on 127.0.0.1:5173; the
// browser is the Playwright-managed Chromium from the local cache.
export default defineConfig({
  testDir: "./tests-e2e",
  timeout: 30_000,
  retries: 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "off",
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
```
END FILE: 04_source/playwright.config.ts

## 04_source/tests-e2e/ui.spec.ts

- SHA-256: `4d1563a9a0b1bfee1797ee4c702b3f49f2fa67d872a2b1e075658792aa2c5b09`
- Bytes: 9004

START FILE: 04_source/tests-e2e/ui.spec.ts
```ts
/**
 * P040 ProviderContract — UI page tests (T010, Playwright).
 *
 * Covers the book §5 acceptance surface: the 3×3 matrix, the status
 * legend (all six statuses, text + icon, never colour alone), cell
 * detail (expected/actual, JSON path diff, header diff, synthetic
 * response, normalized result/error), the json_object note,
 * NOT_APPLICABLE never shown as PASS, report import (valid + invalid
 * JSON, parse + schema-validate only), report export (JSON + Markdown
 * downloads), and the Mutation Lab (fixed selector + Inject + Re-run).
 *
 * Loopback only: the page under test is the Vite dev server on
 * 127.0.0.1:5173 (see playwright.config.ts webServer).
 */
import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const RUN_REPORT_PATH = join(TEST_DIR, "..", "src", "ui", "data", "run-report.json");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "ProviderContract" })).toBeVisible();
});

test("matrix renders 3 adapters x 3 modes with status badges", async ({ page }) => {
  const matrix = page.getByRole("table", { name: /Contract matrix table/ });
  await expect(matrix).toBeVisible();
  for (const mode of ["json_schema", "json_object", "json_tool"]) {
    await expect(matrix.getByRole("columnheader", { name: new RegExp(mode) })).toBeVisible();
  }
  for (const adapter of ["LiteLLM", "Vercel", "OpenAI JS"]) {
    await expect(matrix.getByRole("rowheader", { name: new RegExp(adapter) })).toBeVisible();
  }
  // 9 matrix cells, each a button with a status badge + PASS count.
  const cells = page.locator("table.matrix button.matrix-cell");
  await expect(cells).toHaveCount(9);
  await expect(page.getByText("28 PASS").first()).toBeVisible();
  await expect(page.getByText("2 NOT_APPLICABLE").first()).toBeVisible();
});

test("status legend lists all six statuses with text labels", async ({ page }) => {
  const legend = page.getByLabel("Status legend");
  for (const status of [
    "PASS",
    "CONTRACT_VIOLATION",
    "EXPECTED_UNSUPPORTED",
    "NOT_APPLICABLE",
    "HARNESS_ERROR",
    "INCONCLUSIVE",
  ]) {
    await expect(legend.locator(".status-badge", { hasText: status }).first()).toBeVisible();
  }
  await expect(legend.getByText(/never by colour alone/)).toBeVisible();
});

test("clicking a cell shows fixture detail with expected and actual request", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: /OpenAI JS, json_schema/ })
    .first()
    .click();
  await expect(page.getByLabel("Selected cell detail")).toBeVisible();
  await expect(page.getByText("Expected Request (golden contract)")).toBeVisible();
  await expect(page.getByText("Actual Request (captured)")).toBeVisible();
  await expect(page.getByText("JSON path diff")).toBeVisible();
  await expect(page.getByText("Header diff")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Synthetic response", exact: true })).toBeVisible();
  await expect(page.getByText("Normalized SDK result / error")).toBeVisible();
  // Default selection is the first fixture of the cell, sorted by fixture id
  // (a boundary fixture sorts before the BASIC one).
  await expect(page.getByRole("heading", { name: /Selected fixture: OPENAI-/ })).toBeVisible();
});

test("json_object cells carry the schema-constraint note", async ({ page }) => {
  await expect(page.getByText("只检查 JSON 模式映射，不保证 Schema 约束").first()).toBeVisible();
  await page
    .getByRole("button", { name: /OpenAI JS, json_object/ })
    .first()
    .click();
  await expect(
    page.getByLabel("Selected cell detail").getByText("只检查 JSON 模式映射，不保证 Schema 约束"),
  ).toBeVisible();
});

test("NOT_APPLICABLE is never displayed as PASS", async ({ page }) => {
  await page
    .getByRole("button", { name: /Vercel.*json_object/ })
    .first()
    .click();
  const detail = page.getByLabel("Selected cell detail");
  await expect(detail.getByText("NOT_APPLICABLE").first()).toBeVisible();
  await expect(detail.getByText("No request was made for this fixture")).toBeVisible();
  // The cell itself must not claim a pass.
  await expect(
    page.getByRole("button", { name: /Vercel.*json_object: NOT_APPLICABLE/ }).first(),
  ).toBeVisible();
});

test("import accepts a valid report and rejects invalid JSON", async ({ page }) => {
  // Valid import: the bundled core run report, re-imported as a file.
  await page.setInputFiles('input[aria-label="Import report JSON file"]', RUN_REPORT_PATH);
  await expect(page.getByText(/Imported run-report\.json/)).toBeVisible();
  await expect(page.getByText("28 PASS").first()).toBeVisible();

  // Invalid import: malformed JSON is rejected with an error, and the
  // previously loaded report stays on screen.
  const badPath = join(TEST_DIR, ".bad-report.json");
  writeFileSync(badPath, "{ not json", "utf-8");
  await page.setInputFiles('input[aria-label="Import report JSON file"]', badPath);
  await expect(page.getByRole("alert")).toContainText("Invalid JSON");
  await expect(page.getByText("28 PASS").first()).toBeVisible();
});

test("import rejects a structurally invalid report (wrong summary)", async ({ page }) => {
  const parsed = JSON.parse(readFileSync(RUN_REPORT_PATH, "utf-8")) as Record<string, unknown>;
  parsed["summary"] = { total: 999, pass: 0, contractViolation: 0, expectedUnsupported: 0, notApplicable: 0, harnessError: 0, inconclusive: 0 };
  const badPath = join(TEST_DIR, ".bad-summary.json");
  writeFileSync(badPath, JSON.stringify(parsed), "utf-8");
  await page.setInputFiles('input[aria-label="Import report JSON file"]', badPath);
  await expect(page.getByRole("alert")).toContainText("summary.total");
});

test("export downloads JSON and Markdown of the loaded report", async ({ page }) => {
  const jsonDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const jsonFile = await jsonDownload;
  const jsonPath = await jsonFile.path();
  expect(jsonPath).not.toBeNull();
  const exported = JSON.parse(readFileSync(jsonPath as string, "utf-8")) as Record<
    string,
    unknown
  >;
  expect(exported["schema_version"]).toBe("provider-contract.report/v1");
  expect(exported["run_id"]).toBe("pc-core-20261204-095829");

  const mdDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Markdown" }).click();
  const mdFile = await mdDownload;
  const mdPath = await mdFile.path();
  expect(mdPath).not.toBeNull();
  const markdown = readFileSync(mdPath as string, "utf-8");
  expect(markdown).toContain("# ProviderContract run report — core");
  expect(markdown).toContain("28 PASS");
});

test("Mutation Lab injects a fixed mutation and re-runs to DETECTED", async ({ page }) => {
  const lab = page.getByLabel("Mutation Lab");
  await lab.getByLabel("Mutation:").selectOption("OPENAI-DROP-RESPONSE-FORMAT-01");
  await lab.getByRole("button", { name: "Inject" }).click();
  await expect(lab.getByText("Yes: OPENAI-DROP-RESPONSE-FORMAT-01")).toBeVisible();
  await lab.getByRole("button", { name: "Re-run", exact: true }).click();
  const result = lab.getByRole("status");
  await expect(result).toContainText("CONTRACT_VIOLATION");
  await expect(result).toContainText("DETECTED");
  await expect(result).toContainText("PARAM_DROPPED");
});

test("Mutation Lab re-run all reports 18/18 detected", async ({ page }) => {
  const lab = page.getByLabel("Mutation Lab");
  await lab.getByRole("button", { name: "Re-run all 18" }).click();
  await expect(lab.getByRole("status")).toContainText("18/18 detected");
});

test("mutations run loads a failure detail view", async ({ page }) => {
  await page.getByRole("button", { name: "Load mutations run" }).click();
  await expect(page.getByText("18 CONTRACT_VIOLATION").first()).toBeVisible();
  await page
    .getByRole("button", { name: /OpenAI JS, json_schema: CONTRACT_VIOLATION/ })
    .first()
    .click();
  const detail = page.getByLabel("Selected cell detail");
  await expect(detail).toContainText("CONTRACT_VIOLATION");
  await expect(detail.getByText("JSON path diff")).toBeVisible();
  await expect(detail.getByText(/PARAM_DROPPED|SCHEMA_DROPPED|MODE_SWAPPED|STRICT_FLIPPED|FIELD_WRONG_LEVEL|PROVIDER_ERROR_AS_SUCCESS/)).toBeVisible();
});

test("narrow viewport shows adapter cards instead of the table", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel("Contract matrix, adapter cards")).toBeVisible();
  await expect(page.getByLabel("Contract matrix, adapter cards").getByText("LiteLLM · Z.AI")).toBeVisible();
  await page
    .getByRole("button", { name: /OpenAI JS, json_schema/ })
    .last()
    .click();
  await expect(page.getByLabel("Selected cell detail")).toBeVisible();
});
```
END FILE: 04_source/tests-e2e/ui.spec.ts

## 04_source/scripts/build-mutation-fixtures.mjs

- SHA-256: `37068db1ce14dd3569a96caed68bef27116b0f3276ec2ea26284dc2820f3f7c1`
- Bytes: 18309

START FILE: 04_source/scripts/build-mutation-fixtures.mjs
```js
/**
 * P040 ProviderContract — build the 18 mutation fixtures (T008).
 *
 * Derives each mutation fixture from the frozen T004/T005/T006
 * capture of its base fixture (PROJECT_BOOK.md §6.6, 6 per adapter)
 * by applying ONE recorded transform, and writes the result to
 * `05_tests/fixtures/mutations/<mutation_id>.json`. The mutated
 * observation is stored inline so the mutation suite is
 * self-contained; the `transform` field in each file is the audit
 * trail of how it was derived.
 *
 * One mutation is synthetic, not a capture transform:
 * ANTHROPIC-NATIVE-MISSING-BETA-01 (ADR-002/ADR-007 — the pinned
 * `@ai-sdk/anthropic` 4.0.114 never sends `anthropic-beta` on the
 * native path, so no real capture can exhibit the fault). It is built
 * from the clean native capture plus the beta header the book
 * presumes, carries a `contract_override`, and stores the
 * pre-mutation (beta-carrying) observation so the runner can prove
 * the detector fires on the difference.
 *
 * Usage (from 04_source/): `node scripts/build-mutation-fixtures.mjs`
 * Requires `npm run build` first (it validates each file with the
 * built mutation-schema validator). Re-running it regenerates the
 * files byte-identically (deterministic).
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { validateMutationFixture } from "../dist/mutations/mutation-schema.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");
const PROJECT_ROOT = join(SOURCE_DIR, "..");
const MUTATIONS_DIR = join(PROJECT_ROOT, "05_tests", "fixtures", "mutations");

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/** Split "$.a.b[0].c" into ["a", "b", 0, "c"]. */
function parsePath(path) {
  if (!path.startsWith("$.")) throw new Error(`bad path ${path}`);
  const segments = [];
  for (const part of path.slice(2).split(".")) {
    const match = /^([^\[\]]*)((?:\[\d+\])*)$/.exec(part);
    if (match === null) throw new Error(`bad path segment ${part}`);
    if (match[1] !== "") segments.push(match[1]);
    for (const index of match[2].matchAll(/\[(\d+)\]/g)) {
      segments.push(Number(index[1]));
    }
  }
  return segments;
}

function getPath(root, path) {
  let current = root;
  for (const segment of parsePath(path)) {
    if (current === undefined || current === null) return undefined;
    current = current[segment];
  }
  return current;
}

function setPath(root, path, value) {
  const segments = parsePath(path);
  let current = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const segment = segments[i];
    if (current[segment] === undefined) {
      current[segment] = typeof segments[i + 1] === "number" ? [] : {};
    }
    current = current[segment];
  }
  current[segments[segments.length - 1]] = value;
}

function deletePath(root, path) {
  const segments = parsePath(path);
  let current = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    current = current[segments[i]];
    if (current === undefined || current === null) return;
  }
  if (Array.isArray(current)) {
    current.splice(segments[segments.length - 1], 1);
  } else {
    delete current[segments[segments.length - 1]];
  }
}

function applyTransform(observation, transform) {
  switch (transform.op) {
    case "delete-path":
      deletePath(observation, transform.path);
      break;
    case "set-path":
      setPath(observation, transform.path, clone(transform.value));
      break;
    case "move-path":
      setPath(observation, transform.to, getPath(observation, transform.path));
      deletePath(observation, transform.path);
      break;
    default:
      throw new Error(`unknown transform op ${transform.op}`);
  }
}

function loadCaptures() {
  const captures = new Map();
  for (const file of [
    join(PROJECT_ROOT, "07_evidence", "t004", "openai-adapter-captures.json"),
    join(PROJECT_ROOT, "07_evidence", "t005", "vercel-anthropic-adapter-captures.json"),
    join(PROJECT_ROOT, "07_evidence", "t006", "litellm-adapter-captures.json"),
  ]) {
    const parsed = JSON.parse(readFileSync(file, "utf-8"));
    for (const verdict of parsed.verdicts) {
      if (verdict.wire !== undefined && verdict.wire !== null) {
        captures.set(verdict.fixture_id, verdict.wire);
      }
    }
  }
  return captures;
}

const BETA_HEADER_VALUE = "structured-outputs-2025-11-13";
const SUCCESS_TEXT_RESULT_OPENAI = {
  content: '{"answer":"yes"}',
  refusal: null,
  finishReason: "stop",
  toolCalls: null,
};
const SUCCESS_TEXT_RESULT_VERCEL = {
  output: { answer: "yes" },
  text: '{"answer":"yes"}',
  finishReason: "stop",
  toolCalls: null,
};

/**
 * The 18 mutations (PROJECT_BOOK.md §6.6). `transforms` are applied in
 * order to a clone of the base fixture's frozen capture.
 */
const MUTATIONS = [
  {
    mutation_id: "OPENAI-DROP-RESPONSE-FORMAT-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "drop-response-format",
    description:
      "OpenAI: response_format removed from the wire request (silent parameter drop).",
    basis: "capture-transform",
    transforms: [{ op: "delete-path", path: "$.requestBody.response_format" }],
    expected_finding_code: "PARAM_DROPPED",
  },
  {
    mutation_id: "OPENAI-SCHEMA-MODE-SWAP-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "json-schema-to-json-object-swap",
    description:
      "OpenAI: response_format.type json_schema replaced by json_object and the json_schema block dropped.",
    basis: "capture-transform",
    transforms: [
      {
        op: "set-path",
        path: "$.requestBody.response_format",
        value: { type: "json_object" },
      },
    ],
    expected_finding_code: "MODE_SWAPPED",
  },
  {
    mutation_id: "OPENAI-DROP-SCHEMA-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "drop-schema",
    description:
      "OpenAI: response_format.json_schema.schema removed (name and strict kept).",
    basis: "capture-transform",
    transforms: [
      {
        op: "delete-path",
        path: "$.requestBody.response_format.json_schema.schema",
      },
    ],
    expected_finding_code: "SCHEMA_DROPPED",
  },
  {
    mutation_id: "OPENAI-STRICT-FLIP-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "flip-strict",
    description:
      "OpenAI: response_format.json_schema.strict flipped true -> false.",
    basis: "capture-transform",
    transforms: [
      {
        op: "set-path",
        path: "$.requestBody.response_format.json_schema.strict",
        value: false,
      },
    ],
    expected_finding_code: "STRICT_FLIPPED",
  },
  {
    mutation_id: "OPENAI-FIELD-WRONG-LEVEL-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "field-into-wrong-level",
    description:
      "OpenAI: the schema object moved from response_format.json_schema.schema up to response_format.schema.",
    basis: "capture-transform",
    transforms: [
      {
        op: "move-path",
        path: "$.requestBody.response_format.json_schema.schema",
        to: "$.requestBody.response_format.schema",
      },
    ],
    expected_finding_code: "FIELD_WRONG_LEVEL",
  },
  {
    mutation_id: "OPENAI-PROVIDER-ERROR-AS-SUCCESS-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
    mutation: "provider-error-mis-normalized-as-success",
    description:
      "OpenAI: the wire still carries the HTTP 500 provider error, but the adapter recorded a success result instead of the error.",
    basis: "capture-transform",
    transforms: [
      { op: "delete-path", path: "$.normalizedError" },
      {
        op: "set-path",
        path: "$.normalizedResult",
        value: SUCCESS_TEXT_RESULT_OPENAI,
      },
    ],
    expected_finding_code: "PROVIDER_ERROR_AS_SUCCESS",
  },
  {
    mutation_id: "ANTHROPIC-NATIVE-MISSING-BETA-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-JSONSCHEMA-BASIC-01",
    mutation: "native-mode-missing-beta-header",
    description:
      "Vercel: native mode without the structured-outputs beta header. Version-dependent (ADR-002/ADR-007): the pinned @ai-sdk/anthropic 4.0.114 never sends anthropic-beta on the native path, so the fault is built synthetically from the clean capture plus the header the book presumes, judged against a contract override that requires it.",
    basis: "synthetic",
    transforms: [{ op: "delete-header", path: "anthropic-beta" }],
    expected_finding_code: "BETA_HEADER_MISSING",
  },
  {
    mutation_id: "ANTHROPIC-JSONTOOL-BETA-UNEXPECTED-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    mutation: "jsontool-mode-wrongly-adding-beta-header",
    description:
      "Vercel: jsonTool mode wrongly carries the structured-outputs beta header (Vercel AI #11850 class).",
    basis: "capture-transform",
    transforms: [
      {
        op: "set-path",
        path: "$.headers.anthropic-beta",
        value: BETA_HEADER_VALUE,
      },
    ],
    expected_finding_code: "BETA_HEADER_UNEXPECTED",
  },
  {
    mutation_id: "ANTHROPIC-LOSE-OUTPUT-SCHEMA-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-JSONSCHEMA-BASIC-01",
    mutation: "lose-output-format-schema",
    description:
      "Vercel: output_config.format.schema removed from the native request.",
    basis: "capture-transform",
    transforms: [
      {
        op: "delete-path",
        path: "$.requestBody.output_config.format.schema",
      },
    ],
    expected_finding_code: "SCHEMA_DROPPED",
  },
  {
    mutation_id: "ANTHROPIC-JSONTOOL-NOT-FORCED-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    mutation: "jsontool-not-forced",
    description:
      "Vercel: jsonTool tool_choice relaxed from the forced {type: any, disable_parallel_tool_use: true} to {type: auto}.",
    basis: "capture-transform",
    transforms: [
      {
        op: "set-path",
        path: "$.requestBody.tool_choice",
        value: { type: "auto" },
      },
    ],
    expected_finding_code: "TOOL_NOT_FORCED",
  },
  {
    mutation_id: "ANTHROPIC-LOSE-TOOL-USE-ARGS-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    mutation: "lose-tool-use-args",
    description:
      "Vercel: the tool_use call arrives with empty input (the required answer argument is lost); the adapter faithfully records the empty arguments.",
    basis: "capture-transform",
    transforms: [
      { op: "set-path", path: "$.responseBody.content[0].input", value: {} },
      {
        op: "set-path",
        path: "$.normalizedResult.toolCalls[0].arguments",
        value: "{}",
      },
      { op: "set-path", path: "$.normalizedResult.output", value: {} },
      { op: "set-path", path: "$.normalizedResult.text", value: "{}" },
    ],
    expected_finding_code: "TOOL_ARGS_INCOMPLETE",
  },
  {
    mutation_id: "ANTHROPIC-INCOMPLETE-AS-SUCCESS-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
    mutation: "incomplete-mapped-as-success",
    description:
      "Vercel: the wire still signals stop_reason max_tokens (truncated), but the adapter recorded a success result instead of the incomplete error.",
    basis: "capture-transform",
    transforms: [
      { op: "delete-path", path: "$.normalizedError" },
      {
        op: "set-path",
        path: "$.normalizedResult",
        value: SUCCESS_TEXT_RESULT_VERCEL,
      },
    ],
    expected_finding_code: "INCOMPLETE_AS_SUCCESS",
  },
  {
    mutation_id: "LITELLM-DROP-RESPONSE-FORMAT-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
    mutation: "silent-response-format-drop",
    description:
      "LiteLLM: response_format silently dropped from the wire request (LiteLLM #37720 class).",
    basis: "capture-transform",
    transforms: [{ op: "delete-path", path: "$.requestBody.response_format" }],
    expected_finding_code: "PARAM_DROPPED",
  },
  {
    mutation_id: "LITELLM-LOSE-TOOLS-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    mutation: "lose-tools",
    description: "LiteLLM: the tools array removed from a json_tool request.",
    basis: "capture-transform",
    transforms: [{ op: "delete-path", path: "$.requestBody.tools" }],
    expected_finding_code: "TOOLS_DROPPED",
  },
  {
    mutation_id: "LITELLM-LOSE-TOOL-CHOICE-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    mutation: "lose-tool-choice",
    description:
      "LiteLLM: tool_choice removed from a json_tool request (the call is no longer forced).",
    basis: "capture-transform",
    transforms: [{ op: "delete-path", path: "$.requestBody.tool_choice" }],
    expected_finding_code: "TOOL_CHOICE_DROPPED",
  },
  {
    mutation_id: "LITELLM-JSONTOOL-AS-FREE-TEXT-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    mutation: "json-tool-mis-mapped-as-free-text",
    description:
      "LiteLLM: a json_tool intent mapped to a free-text response_format json_object instead of a forced tool call.",
    basis: "capture-transform",
    transforms: [
      { op: "delete-path", path: "$.requestBody.tools" },
      { op: "delete-path", path: "$.requestBody.tool_choice" },
      {
        op: "set-path",
        path: "$.requestBody.response_format",
        value: { type: "json_object" },
      },
    ],
    expected_finding_code: "JSON_TOOL_AS_FREE_TEXT",
  },
  {
    mutation_id: "LITELLM-JSON-MODE-LEAK-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-MODE-SWITCH-01",
    mutation: "json-mode-leaking-as-unsupported-sdk-param",
    description:
      "LiteLLM: the SDK-internal json_mode flag leaked onto the wire request as an unsupported provider parameter.",
    basis: "capture-transform",
    transforms: [
      { op: "set-path", path: "$.requestBody.json_mode", value: true },
    ],
    expected_finding_code: "UNSUPPORTED_PARAM_LEAKED",
  },
  {
    mutation_id: "LITELLM-TOOL-CALL-NOT-NORMALIZED-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    mutation: "tool-call-response-not-normalized",
    description:
      "LiteLLM: the wire still carries the tool_calls, but the adapter recorded plain text success instead of the tool call.",
    basis: "capture-transform",
    transforms: [
      {
        op: "set-path",
        path: "$.normalizedResult",
        value: SUCCESS_TEXT_RESULT_OPENAI,
      },
    ],
    expected_finding_code: "TOOL_CALL_NOT_NORMALIZED",
  },
];

function main() {
  const captures = loadCaptures();
  const goldens = {};
  for (const adapterId of [
    "openai-node",
    "vercel-ai-anthropic",
    "litellm-zai",
  ]) {
    goldens[adapterId] = JSON.parse(
      readFileSync(
        join(PROJECT_ROOT, "05_tests", "golden", `${adapterId}.json`),
        "utf-8",
      ),
    );
  }
  mkdirSync(MUTATIONS_DIR, { recursive: true });
  let written = 0;
  for (const spec of MUTATIONS) {
    const base = captures.get(spec.base_fixture_id);
    if (base === undefined) {
      throw new Error(
        `base fixture ${spec.base_fixture_id} has no frozen capture`,
      );
    }
    const fixture = {
      schema_version: "provider-contract.mutation/v1",
      mutation_id: spec.mutation_id,
      adapter_id: spec.adapter_id,
      base_fixture_id: spec.base_fixture_id,
      mutation: spec.mutation,
      description: spec.description,
      basis: spec.basis,
      transform:
        spec.transforms.length === 1
          ? spec.transforms[0]
          : { op: "multi", steps: spec.transforms },
      expected_finding_code: spec.expected_finding_code,
      observation: null,
    };
    if (spec.basis === "synthetic") {
      // Pre-mutation: the clean capture PLUS the beta header the book
      // presumes on the native path. Mutant: the clean capture as-is.
      const pre = clone(base);
      pre.headers["anthropic-beta"] = BETA_HEADER_VALUE;
      const frozen =
        goldens[spec.adapter_id].contracts[spec.base_fixture_id];
      const override = clone(frozen);
      override.headers = {
        ...(frozen.headers ?? {}),
        "anthropic-beta": BETA_HEADER_VALUE,
      };
      override.absentHeaders = (frozen.absentHeaders ?? []).filter(
        (name) => name !== "anthropic-beta",
      );
      fixture.contract_override = override;
      fixture.contract_override_reason =
        "ADR-002/ADR-007: the pinned @ai-sdk/anthropic 4.0.114 never sends anthropic-beta on the native path, so no real-capture transform can exhibit the fault. The override requires the beta header the book presumes; the pre-mutation observation passes it and the mutant (header removed) fails with BETA_HEADER_MISSING. The frozen golden is untouched.";
      fixture.pre_mutation_observation = pre;
      fixture.observation = clone(base);
      fixture.transform = {
        op: "delete-header",
        path: "anthropic-beta",
        note: "mutant observation is the clean capture (no beta header); the pre-mutation observation adds it",
      };
    } else {
      const observation = clone(base);
      for (const transform of spec.transforms) {
        applyTransform(observation, transform);
      }
      fixture.observation = observation;
    }
    const result = validateMutationFixture(fixture);
    if (!result.ok) {
      throw new Error(
        `${spec.mutation_id}: invalid mutation fixture: ${result.errors.join("; ")}`,
      );
    }
    const filename = `${spec.mutation_id.toLowerCase()}.json`;
    writeFileSync(
      join(MUTATIONS_DIR, filename),
      `${JSON.stringify(fixture, null, 2)}\n`,
      "utf-8",
    );
    written += 1;
    console.log(
      `wrote ${filename} (base ${spec.base_fixture_id}, expects ${spec.expected_finding_code})`,
    );
  }
  console.log(`\n${written}/18 mutation fixtures written to ${MUTATIONS_DIR}`);
}

main();
```
END FILE: 04_source/scripts/build-mutation-fixtures.mjs

## 04_source/scripts/determinism-worker.mjs

- SHA-256: `41cd3faf098ae715a19a8a6d173da6e5a43051c4f9f96634164f131dc553b904`
- Bytes: 1549

START FILE: 04_source/scripts/determinism-worker.mjs
```js
/**
 * P040 ProviderContract — determinism worker (T008).
 *
 * One process-level run of the Oracle over the fixed inputs: the
 * clean suite (30 frozen fixtures over the frozen captures) plus all
 * 18 mutation judgements. Prints a single SHA-256 line:
 * `RUN_SHA256 <hex>`. No timestamps, no randomness, no network — the
 * hash depends only on the frozen inputs and the Oracle code.
 *
 * Spawned N times by `scripts/verify-determinism.mjs`; the driver
 * compares the N hashes.
 */

import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  canonicalRunHash,
  loadProjectInputs,
  runCleanSuite,
  runMutations,
} from "../dist/mutations/mutation-runner.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(HERE, "..", "..");

function main() {
  const inputs = loadProjectInputs(PROJECT_ROOT);
  if (inputs.fixtureFailures.length > 0 || inputs.mutationFailures.length > 0) {
    console.error(
      `invalid inputs: ${JSON.stringify([...inputs.fixtureFailures, ...inputs.mutationFailures])}`,
    );
    process.exit(1);
  }
  const clean = runCleanSuite({
    fixtures: inputs.fixtures,
    goldens: inputs.goldens,
    captures: inputs.captures,
  });
  const fixturesById = new Map(
    inputs.fixtures.map((f) => [f.fixture_id, f]),
  );
  const mutations = runMutations(
    inputs.mutations,
    fixturesById,
    inputs.goldens,
  );
  const hash = canonicalRunHash([...clean.results, ...mutations.verdicts]);
  console.log(`RUN_SHA256 ${hash}`);
}

main();
```
END FILE: 04_source/scripts/determinism-worker.mjs

## 04_source/scripts/lint.mjs

- SHA-256: `fa720f92822fdf71d3bccbc5ed951c2ad33148ff33b070cde7d8a8607fdb887d`
- Bytes: 13491

START FILE: 04_source/scripts/lint.mjs
```js
/**
 * P040 ProviderContract — `npm run lint` entry point (T011).
 *
 * Static check over the project's own TypeScript/Python source. There is
 * no ESLint dependency in this repo (T001 locked the toolchain without
 * one), so lint is a purpose-built checker, not a no-op: it fails the
 * run when any of these holds in first-party code
 * (`src/`, `scripts/`, `tests-e2e/`, top-level configs, and the
 * first-party Python runner + tests under `adapters/litellm-python/`):
 *
 *  1. `eval(` / `new Function(` — dynamic code execution.
 *  2. `@ts-ignore` / `@ts-nocheck` — silenced type errors.
 *  3. A `0.0.0.0` listen/bind host (book §12: loopback only) — matched
 *     only at an actual bind site (`listen(…`, `host: …`, `bind(…`),
 *     so audit code that *detects* a wildcard bind by comparing
 *     against the string is not flagged for doing its job.
 *  4. A non-loopback http(s) URL literal used as code (a request target
 *     outside 127.0.0.1/localhost/::1). Mentions inside comments and
 *     docstrings are not code: the LiteLLM runner's docstring explains
 *     that litellm synthesises a fake `https://api.openai.com/v1`
 *     response, and the audit allowlists name vendor hostnames — both
 *     are stripped before matching, so they do not trip this rule and
 *     are not hidden by an allowlist either. RFC 2606 reserved
 *     `example.com/org/net` domains are allowed: they are
 *     non-routable documentation domains, and the one occurrence in
 *     this repo is a test input asserting the runner *refuses* a
 *     non-loopback endpoint before any request is made.
 *     String-aware stripping (T013/F-01): the comment stripper is a
 *     small scanner, not a regex — it blanks comments but keeps
 *     string / template-literal contents verbatim, so the `//` inside
 *     a URL literal is never mistaken for a comment start (the old
 *     regex stripper deleted every URL before the rule could see it,
 *     making `no-external-url` vacuous for TS/JS). A built-in
 *     self-test runs on every invocation: a planted external URL in a
 *     string literal must trip the rule, a URL in a comment and a
 *     loopback URL must not. Known limitation: a regex literal
 *     containing `//` is not specially recognised (no such literal
 *     exists in the scanned tree today); a `//` inside one would be
 *     read as a comment start.
 *  5. A real-looking secret prefix (`sk-live`, `sk-proj-`, `sk-ant-`).
 *     The project's fake key (`FAKE_API_KEY`, `sk-test-…`) is by design
 *     and is not matched by this rule.
 *  6. `TODO` / `FIXME` markers left in first-party code.
 *  7. A first-party Python file that does not compile
 *     (`python3 -m py_compile`).
 *
 * The lint script itself (`scripts/lint.mjs`) is excluded from the
 * pattern scan: its rule definitions are string literals *describing*
 * the forbidden patterns (e.g. the `0.0.0.0` literal inside the
 * wildcard-bind rule), not code that evaluates, binds, or leaks
 * anything. Excluding it avoids a self-referential false positive;
 * the exclusion is this paragraph, not a hidden allowlist.
 *
 * Third-party code (`node_modules/`, `.venv/`, `dist/`, `dist-web/`)
 * is never scanned. Exit 0 = lint PASS, exit 1 = violations listed.
 */

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");

const EXCLUDED_DIRS = new Set([
  "node_modules",
  ".venv",
  "dist",
  "dist-web",
  "__pycache__",
  ".git",
]);

const TS_EXTS = new Set([".ts", ".tsx", ".mjs", ".js"]);
const PY_EXTS = new Set([".py"]);

/** First-party roots, relative to 04_source/. */
const ROOTS = [
  "src",
  "scripts",
  "tests-e2e",
  "adapters/litellm-python",
  "vite.config.ts",
  "vitest.config.ts",
  "playwright.config.ts",
  "tsconfig.json",
];

function collectFiles() {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        if (!EXCLUDED_DIRS.has(entry)) walk(full);
      } else if (st.isFile()) {
        files.push(full);
      }
    }
  };
  for (const root of ROOTS) {
    const full = join(SOURCE_DIR, root);
    const st = statSync(full);
    if (st.isDirectory()) walk(full);
    else files.push(full);
  }
  return files.filter((f) => {
    // The lint script itself is excluded from the pattern scan (see
    // the header note): its rule definitions are string literals
    // describing the forbidden patterns, not code using them.
    if (f === join(HERE, "lint.mjs")) return false;
    const ext = f.slice(f.lastIndexOf("."));
    return TS_EXTS.has(ext) || PY_EXTS.has(ext);
  });
}

/**
 * Strip comments from TS/JS text (// line comments and block comments),
 * keeping line numbers intact so findings still point at real lines.
 *
 * String-aware scanner (T013/F-01): string literals ('...', "...") and
 * template literals (`...${ code }...`) are copied verbatim — the `//`
 * inside a URL literal is part of the string, never a comment start —
 * while comment characters are blanked. Code inside a `${ ... }`
 * interpolation is scanned as code (its own strings/templates nest
 * recursively). A regex-based stripper cannot do this: every
 * `http(s)://` literal contains `//`, so the old implementation
 * deleted each URL before the `no-external-url` rule could see it.
 */
export function stripTsComments(text) {
  let out = "";
  let i = 0;
  const n = text.length;
  const isNewline = (c) => c === "\n" || c === "\r";
  const blank = (c) => (isNewline(c) ? c : " ");

  // Consume a '...' or "..." literal starting at text[i]; copied
  // verbatim (escapes included), advances i past the closing quote.
  function consumeString(quote) {
    out += text[i++];
    while (i < n) {
      const c = text[i];
      out += c;
      i += 1;
      if (c === "\\") {
        if (i < n) {
          out += text[i++];
        }
      } else if (c === quote || isNewline(c)) {
        return;
      }
    }
  }

  // Consume a `...` template literal starting at text[i]; copied
  // verbatim except that `${ ... }` interpolations are scanned as code
  // (comments blanked, nested strings/templates verbatim).
  function consumeTemplate() {
    out += text[i++];
    while (i < n) {
      const c = text[i];
      if (c === "\\") {
        out += c;
        i += 1;
        if (i < n) out += text[i++];
        continue;
      }
      if (c === "`") {
        out += c;
        i += 1;
        return;
      }
      if (c === "$" && text[i + 1] === "{") {
        out += "${";
        i += 2;
        consumeCode(true);
        continue;
      }
      out += c;
      i += 1;
    }
  }

  // Consume code starting at text[i]. When `stopAtInterpEnd` is true
  // (inside a `${ ... }`), stop after the closing `}` that matches the
  // interpolation's opening brace. Comments are blanked; strings and
  // templates are copied verbatim.
  function consumeCode(stopAtInterpEnd) {
    let depth = 0;
    while (i < n) {
      const c = text[i];
      const next = text[i + 1];
      if (c === "/" && next === "/") {
        out += "  ";
        i += 2;
        while (i < n && !isNewline(text[i])) {
          out += " ";
          i += 1;
        }
        continue;
      }
      if (c === "/" && next === "*") {
        out += "  ";
        i += 2;
        while (i < n && !(text[i] === "*" && text[i + 1] === "/")) {
          out += blank(text[i]);
          i += 1;
        }
        if (i < n) {
          out += "  ";
          i += 2;
        }
        continue;
      }
      if (c === "'" || c === '"') {
        consumeString(c);
        continue;
      }
      if (c === "`") {
        consumeTemplate();
        continue;
      }
      if (stopAtInterpEnd && c === "{") {
        depth += 1;
        out += c;
        i += 1;
        continue;
      }
      if (stopAtInterpEnd && c === "}") {
        out += c;
        i += 1;
        if (depth === 0) return;
        depth -= 1;
        continue;
      }
      out += c;
      i += 1;
    }
  }

  consumeCode(false);
  return out;
}

/**
 * Strip Python comments (# ...) and triple-quoted string blocks
 * (docstrings), keeping line numbers intact. Only lines that survive
 * are code; a URL mentioned in a docstring or comment is not a request
 * target.
 */
export function stripPyComments(text) {
  const lines = text.split("\n");
  let inTriple = null;
  const out = [];
  for (const line of lines) {
    let cur = line;
    if (inTriple) {
      const end = cur.indexOf(inTriple);
      if (end === -1) {
        out.push("");
        continue;
      }
      cur = " ".repeat(end + 3) + cur.slice(end + 3);
      inTriple = null;
    }
    // Remove triple-quoted blocks starting on this line.
    for (;;) {
      const sq = cur.indexOf("'''");
      const dq = cur.indexOf('"""');
      let idx = -1;
      let quote = null;
      if (sq !== -1 && (dq === -1 || sq < dq)) {
        idx = sq;
        quote = "'''";
      } else if (dq !== -1) {
        idx = dq;
        quote = '"""';
      }
      if (idx === -1) break;
      const rest = cur.slice(idx + 3);
      const end = rest.indexOf(quote);
      if (end === -1) {
        cur = cur.slice(0, idx);
        inTriple = quote;
        break;
      }
      cur = cur.slice(0, idx) + " ".repeat(3) + rest.slice(0, end) + " ".repeat(3) + rest.slice(end + 3);
    }
    const hash = cur.indexOf("#");
    if (hash !== -1) cur = cur.slice(0, hash);
    out.push(cur);
  }
  return out.join("\n");
}

const RULES = [
  {
    id: "no-eval",
    pattern: /(?:^|[^\w$.])eval\s*\(|new\s+Function\s*\(/,
    message: "dynamic code execution (eval / new Function)",
  },
  {
    id: "no-ts-suppression",
    pattern: /@ts-ignore|@ts-nocheck/,
    message: "silenced type error (@ts-ignore / @ts-nocheck)",
  },
  {
    id: "no-wildcard-bind",
    pattern: /listen\s*\([^)]*0\.0\.0\.0|host\s*:\s*["']0\.0\.0\.0["']|bind\s*\([^)]*0\.0\.0\.0/,
    message: "non-loopback bind host 0.0.0.0",
  },
  {
    id: "no-external-url",
    pattern: /https?:\/\/(?!127\.0\.0\.1|localhost|\[?::1\]?|[^/'"\s]*example\.(?:com|org|net))[^\s"'`]+/,
    message: "non-loopback http(s) URL literal in code",
  },
  {
    id: "no-real-key-prefix",
    pattern: /sk-live|sk-proj-|sk-ant-/,
    message: "real-looking secret prefix",
  },
];

const MARKER_PATTERN = /\bTODO\b|\bFIXME\b/;

/**
 * Regression self-test for F-01 (runs on every lint invocation, so
 * the gate tests itself): a planted external URL inside a string
 * literal must trip `no-external-url`, while the same URL in a comment
 * and a loopback URL in code must not. If this fails, the rule is
 * vacuous again and lint must fail loudly rather than report green.
 */
export function lintSelfTest() {
  const urlRule = RULES.find((rule) => rule.id === "no-external-url");
  const planted = [
    'const u = "https://api.openai.com/v1";',
    "// see https://api.openai.com/v1 for the vendor docs",
    "const v = 'http://127.0.0.1:8080/x';",
    "const w = `https://api.anthropic.com/v1/messages`;",
  ].join("\n");
  const code = stripTsComments(planted);
  const hits = code
    .split("\n")
    .filter((line) => urlRule.pattern.test(line));
  return hits.length === 2;
}

function main() {
  const files = collectFiles();
  const violations = [];
  const pyFiles = [];

  if (!lintSelfTest()) {
    violations.push(
      "[lint-self-test] no-external-url rule is vacuous: a planted external URL in a string literal did not trip it (T013/F-01 regression)",
    );
  }

  for (const file of files) {
    const rel = file.slice(SOURCE_DIR.length + 1);
    const text = readFileSync(file, "utf8");
    const isPy = file.endsWith(".py");
    if (isPy) pyFiles.push(file);
    const code = isPy ? stripPyComments(text) : stripTsComments(text);
    const codeLines = code.split("\n");
    const rawLines = text.split("\n");
    for (const rule of RULES) {
      codeLines.forEach((line, i) => {
        if (rule.pattern.test(line)) {
          violations.push(`${rel}:${i + 1}: [${rule.id}] ${rule.message}: ${line.trim().slice(0, 120)}`);
        }
      });
    }
    // TODO/FIXME are comment markers by nature: check raw lines, but
    // only in first-party files (third-party dirs are never collected).
    rawLines.forEach((line, i) => {
      if (MARKER_PATTERN.test(line)) {
        violations.push(`${rel}:${i + 1}: [leftover-marker] TODO/FIXME left in first-party code: ${line.trim().slice(0, 120)}`);
      }
    });
  }

  // Python compile check over the first-party Python files.
  if (pyFiles.length > 0) {
    const r = spawnSync("python3", ["-m", "py_compile", ...pyFiles], {
      cwd: SOURCE_DIR,
      encoding: "utf-8",
    });
    if (r.status !== 0) {
      violations.push(`[py-compile] python3 -m py_compile failed:\n${r.stderr ?? ""}${r.stdout ?? ""}`);
    }
  }

  console.log(`[lint] scanned ${files.length} first-party files (${pyFiles.length} Python)`);
  if (violations.length === 0) {
    console.log("[lint] PASS — no violations");
    return 0;
  }
  console.error(`[lint] FAIL — ${violations.length} violation(s):`);
  for (const v of violations) console.error(`  ${v}`);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
```
END FILE: 04_source/scripts/lint.mjs

## 04_source/scripts/provider-contract.mjs

- SHA-256: `5aa793a28afb0421d4b4f2c2ed89bd0854d23a91ac650beda7b85000978660aa`
- Bytes: 1333

START FILE: 04_source/scripts/provider-contract.mjs
```js
/**
 * P040 ProviderContract — CLI npm entry point (T009).
 *
 * 1. Builds the TypeScript sources (`npm run build`).
 * 2. Runs the built CLI (`dist/cli/main.js`) with the caller's args,
 *    inheriting stdio, and exits with the CLI's exit code.
 *
 * Usage (from 04_source/):
 *   npm run contract:run -- --suite core --out artifacts/run.json
 *   npm run contract:mutations -- --out artifacts/mutations.json
 *   npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json
 *   npm run verify:report -- artifacts/run.json
 *   node scripts/provider-contract.mjs doctor
 */

import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");

function main() {
  const build = spawnSync("npm", ["run", "build"], {
    cwd: SOURCE_DIR,
    stdio: "inherit",
    shell: false,
  });
  if (build.status !== 0) {
    console.error("build failed; cannot run provider-contract");
    process.exit(1);
  }
  const args = process.argv.slice(2);
  const result = spawnSync(
    "node",
    [join(SOURCE_DIR, "dist", "cli", "main.js"), ...args],
    { cwd: SOURCE_DIR, stdio: "inherit", shell: false },
  );
  process.exit(result.status ?? 1);
}

main();
```
END FILE: 04_source/scripts/provider-contract.mjs

## 04_source/scripts/run-mutations.mjs

- SHA-256: `06b1b5bc60143b65bb178ca48029d8a96d44da470dabe4238b419945c2dc8128`
- Bytes: 5474

START FILE: 04_source/scripts/run-mutations.mjs
```js
/**
 * P040 ProviderContract — `npm run contract:mutations` entry point (T008).
 *
 * 1. Builds the TypeScript sources (`npm run build`).
 * 2. Loads the frozen inputs (30 clean fixtures, 3 goldens, frozen
 *    T004–T006 captures, 18 mutation fixtures).
 * 3. Runs the independent Oracle over the clean suite (false-positive
 *    budget ≤ 1/30) and over all 18 mutations (each must produce its
 *    expected finding code with verdict CONTRACT_VIOLATION).
 * 4. Writes machine-readable evidence to
 *    `07_evidence/t008/mutation-results.json` and
 *    `07_evidence/t008/clean-suite-results.json`.
 *
 * Exit 0 = 18/18 mutations detected AND clean FPR ≤ 1/30 AND the
 * frozen counts (30 fixtures, 18 mutations) hold. Anything else is
 * exit 1 — the thresholds are never lowered and no mutant is deleted
 * to get green (PROJECT_BOOK.md §11).
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CLEAN_FALSE_POSITIVE_BUDGET,
  EXPECTED_CLEAN_COUNT,
  EXPECTED_MUTATION_COUNT,
  loadProjectInputs,
  runCleanSuite,
  runMutations,
} from "../dist/mutations/mutation-runner.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");
const PROJECT_ROOT = join(SOURCE_DIR, "..");
const EVIDENCE_DIR = join(PROJECT_ROOT, "07_evidence", "t008");

function build() {
  const result = spawnSync("npm", ["run", "build"], {
    cwd: SOURCE_DIR,
    stdio: "inherit",
    shell: false,
  });
  if (result.status !== 0) {
    console.error("build failed; cannot run the mutation suite");
    process.exit(1);
  }
}

function main() {
  build();
  const inputs = loadProjectInputs(PROJECT_ROOT);
  const problems = [];
  if (inputs.fixtureFailures.length > 0) {
    problems.push(
      `fixture validation failures: ${JSON.stringify(inputs.fixtureFailures)}`,
    );
  }
  if (inputs.mutationFailures.length > 0) {
    problems.push(
      `mutation validation failures: ${JSON.stringify(inputs.mutationFailures)}`,
    );
  }
  if (inputs.fixtures.length !== EXPECTED_CLEAN_COUNT) {
    problems.push(
      `clean fixture count is ${inputs.fixtures.length}, expected ${EXPECTED_CLEAN_COUNT}`,
    );
  }
  if (inputs.mutations.length !== EXPECTED_MUTATION_COUNT) {
    problems.push(
      `mutation count is ${inputs.mutations.length}, expected ${EXPECTED_MUTATION_COUNT}`,
    );
  }
  if (inputs.captures.size !== 28) {
    problems.push(
      `frozen capture count is ${inputs.captures.size}, expected 28 runnable observations`,
    );
  }

  const clean = runCleanSuite({
    fixtures: inputs.fixtures,
    goldens: inputs.goldens,
    captures: inputs.captures,
  });
  const fixturesById = new Map(
    inputs.fixtures.map((f) => [f.fixture_id, f]),
  );
  const mutations = runMutations(
    inputs.mutations,
    fixturesById,
    inputs.goldens,
  );

  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    join(EVIDENCE_DIR, "clean-suite-results.json"),
    `${JSON.stringify(
      {
        pass: clean.pass,
        notApplicable: clean.notApplicable,
        falsePositives: clean.falsePositives,
        falsePositiveIds: clean.falsePositiveIds,
        results: clean.results,
      },
      null,
      2,
    )}\n`,
    "utf-8",
  );
  writeFileSync(
    join(EVIDENCE_DIR, "mutation-results.json"),
    `${JSON.stringify(
      {
        detected: mutations.detected,
        total: mutations.total,
        results: mutations.results,
      },
      null,
      2,
    )}\n`,
    "utf-8",
  );

  console.log("=== Clean suite (30 frozen fixtures, frozen captures) ===");
  console.log(
    `PASS ${clean.pass} | NOT_APPLICABLE ${clean.notApplicable} | false positives ${clean.falsePositives}/30 (budget ${CLEAN_FALSE_POSITIVE_BUDGET})`,
  );
  if (clean.falsePositiveIds.length > 0) {
    for (const id of clean.falsePositiveIds) {
      const verdict = clean.results.find((r) => r.fixtureId === id);
      console.log(
        `  FP ${id}: verdict ${verdict?.verdict}, findings ${JSON.stringify(verdict?.findings)}`,
      );
    }
  }
  console.log("\n=== Mutations (18 known, PROJECT_BOOK.md §6.6) ===");
  for (const result of mutations.results) {
    const mark = result.detected ? "DETECTED " : "MISSED   ";
    console.log(
      `${mark} ${result.mutationId} (base ${result.baseFixtureId}) expects ${result.expectedFindingCode} | found [${result.foundCodes.join(", ")}] | verdict ${result.verdict}${result.preMutationPass === false ? " | PRE-MUTATION CHECK FAILED" : ""}`,
    );
  }
  console.log(
    `\nMutations detected: ${mutations.detected}/${mutations.total}`,
  );

  if (problems.length > 0) {
    for (const problem of problems) console.error(`PROBLEM: ${problem}`);
  }
  if (clean.falsePositives > CLEAN_FALSE_POSITIVE_BUDGET) {
    problems.push(
      `clean false positives ${clean.falsePositives}/30 exceed budget ${CLEAN_FALSE_POSITIVE_BUDGET}`,
    );
  }
  if (mutations.detected !== mutations.total) {
    problems.push(
      `mutations detected ${mutations.detected}/${mutations.total} (need 18/18)`,
    );
  }
  if (problems.length > 0) {
    console.error(`\ncontract:mutations FAIL (${problems.length} problem(s))`);
    for (const problem of problems) console.error(` - ${problem}`);
    process.exit(1);
  }
  console.log("\ncontract:mutations PASS — 18/18 detected, clean FPR within budget");
}

main();
```
END FILE: 04_source/scripts/run-mutations.mjs

## 04_source/scripts/verify-determinism.mjs

- SHA-256: `0177c4737455dbfa4001404dc6234fe57411508a34e26b7eb8702a2dd9d3a2f3`
- Bytes: 2995

START FILE: 04_source/scripts/verify-determinism.mjs
```js
/**
 * P040 ProviderContract — `npm run verify:determinism` entry point (T008).
 *
 * Runs the Oracle N times (default 100) as separate processes over the
 * fixed inputs (30 clean fixtures + 18 mutations) and requires all N
 * SHA-256 run hashes to be identical (PROJECT_BOOK.md §11:
 * determinism 100/100). Each run is a fresh `node` process, so the
 * check covers cross-process determinism (no hidden in-process state,
 * no timestamps, no map-order dependence), not just an in-process loop.
 *
 * Usage: `npm run verify:determinism -- --runs 100`
 * Writes the hash list to `07_evidence/t008/determinism-100-hashes.txt`.
 * Exit 0 = all hashes identical; exit 1 otherwise.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");
const PROJECT_ROOT = join(SOURCE_DIR, "..");
const EVIDENCE_DIR = join(PROJECT_ROOT, "07_evidence", "t008");

function parseRuns(argv) {
  const index = argv.indexOf("--runs");
  if (index === -1) return 100;
  const value = Number(argv[index + 1]);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`--runs must be a positive integer (got ${argv[index + 1]})`);
  }
  return value;
}

function main() {
  const runs = parseRuns(process.argv.slice(2));
  const build = spawnSync("npm", ["run", "build"], {
    cwd: SOURCE_DIR,
    stdio: "inherit",
    shell: false,
  });
  if (build.status !== 0) {
    console.error("build failed; cannot verify determinism");
    process.exit(1);
  }
  const hashes = [];
  for (let i = 0; i < runs; i += 1) {
    const result = spawnSync(
      "node",
      [join(HERE, "determinism-worker.mjs")],
      { cwd: SOURCE_DIR, encoding: "utf-8" },
    );
    if (result.status !== 0) {
      console.error(`run ${i + 1}/${runs} failed: ${result.stderr}`);
      process.exit(1);
    }
    const line = (result.stdout ?? "").trim();
    const match = /^RUN_SHA256 ([0-9a-f]{64})$/.exec(line);
    if (match === null) {
      console.error(`run ${i + 1}/${runs}: unexpected worker output: ${line}`);
      process.exit(1);
    }
    hashes.push(match[1]);
    if ((i + 1) % 20 === 0 || i === runs - 1) {
      console.log(`run ${i + 1}/${runs}: ${match[1]}`);
    }
  }
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    join(EVIDENCE_DIR, `determinism-${runs}-hashes.txt`),
    `${hashes.join("\n")}\n`,
    "utf-8",
  );
  const unique = new Set(hashes);
  console.log(`\n${runs} runs, ${unique.size} distinct SHA-256 hash(es)`);
  if (unique.size === 1) {
    console.log(`verify:determinism PASS — ${runs}/${runs} identical (${hashes[0]})`);
    return;
  }
  console.error("verify:determinism FAIL — run hashes differ");
  for (const [index, hash] of hashes.entries()) {
    console.error(` run ${index + 1}: ${hash}`);
  }
  process.exit(1);
}

main();
```
END FILE: 04_source/scripts/verify-determinism.mjs

## 04_source/scripts/verify-offline.mjs

- SHA-256: `84f83089db2130d08fb778be3ee0ab12f3b78792b7a57f4bde5394d6748d8eb2`
- Bytes: 13564

START FILE: 04_source/scripts/verify-offline.mjs
```js
/**
 * P040 ProviderContract — `npm run verify:offline` entry point (T011).
 *
 * Network audit during a FULL live run (book §11: external requests 0,
 * local ports only). Runs the live 30-fixture core suite
 * (`contract:run --suite core`) under `strace -f -e trace=connect`,
 * exactly like the S0 audit in `scripts/verify-s0.mjs`, so the audit is
 * OS-level (every connect() syscall, including the Python LiteLLM
 * runner's httpx connections), not just an in-process fetch log.
 *
 * Checks, all of which must hold for exit 0:
 *  1. The live run itself exits 0 with status PASS, 28 PASS /
 *     2 NOT_APPLICABLE / 0 CONTRACT_VIOLATION, and the frozen runHash.
 *  2. Every inet/inet6 connect target in the strace log is loopback
 *     (127.0.0.1 or ::1). Any other address fails the run.
 *  3. No external vendor hostname (api.openai.com, api.anthropic.com,
 *     api.z.ai, raw.githubusercontent.com) appears in the run log, the
 *     run report, or the strace log.
 *  4. A `ss -tln` snapshot taken before and after the run shows no
 *     listener outside 127.0.0.1 / ::1.
 *  5. FIX-R2 (P0-R2-01): the same OS-level audit covers `doctor`
 *     (`node scripts/provider-contract.mjs doctor`) in a second
 *     strace phase — the doctor used to be unaudited even though its
 *     litellm import fetched the remote cost map (R2 clean-room Run 2:
 *     203/204). The doctor phase must exit 0, print "doctor PASS",
 *     and make zero non-loopback connects with zero external-hostname
 *     hits. The 120 s budget in check 4 applies to the core suite
 *     only; the doctor phase's wall time is recorded, not budgeted.
 *
 * Evidence (git-ignored scratch, T013/F-09 — see ADR-019):
 *  `04_source/artifacts/verify-offline/` holds `verify-offline.json`
 *  (audit result), `verify-offline-strace.log` (raw strace output),
 *  `verify-offline-run.log` (the live run's stdout/stderr). The run
 *  report itself is written to
 *  `04_source/artifacts/t011-offline-run.json` (+ `.md`).
 *  These outputs embed timestamps and durations, so they used to be
 *  rewritten on every run while living under committed
 *  `07_evidence/runtime_logs/` — the tree could never stay clean and
 *  the T014 freeze precondition (clean working tree) broke on any
 *  re-run. The committed files under `07_evidence/runtime_logs/` are
 *  now frozen T011 snapshots; live re-runs write here instead.
 *
 * Unlike verify:s0 this script does NOT fall back to a fetch-log-only
 * audit when strace is unavailable: a T011 gate must be OS-level or
 * fail loudly. Exit 0 = offline PASS, exit 1 = FAIL.
 */

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");
// T013/F-09 (ADR-019): git-ignored scratch, not committed evidence —
// these outputs embed timestamps/durations and are rewritten on
// every run, so committing them made the tree dirty after any re-run.
const EVIDENCE_DIR = join(SOURCE_DIR, "artifacts", "verify-offline");
const STRACE_LOG = join(EVIDENCE_DIR, "verify-offline-strace.log");
const RUN_LOG = join(EVIDENCE_DIR, "verify-offline-run.log");
const AUDIT_JSON = join(EVIDENCE_DIR, "verify-offline.json");
const RUN_REPORT = join(SOURCE_DIR, "artifacts", "t011-offline-run.json");
// FIX-R2 (P0-R2-01): the doctor phase writes its own strace + run logs
// so its audit is independent of the core suite's.
const DOCTOR_STRACE_LOG = join(EVIDENCE_DIR, "verify-offline-doctor-strace.log");
const DOCTOR_RUN_LOG = join(EVIDENCE_DIR, "verify-offline-doctor-run.log");

const LOOPBACK = new Set(["127.0.0.1", "::1"]);
const EXTERNAL_HOSTNAMES = [
  "api.openai.com",
  "api.anthropic.com",
  "api.z.ai",
  "raw.githubusercontent.com",
];
const EXPECTED_RUN_HASH =
  "d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c";

function straceWorks() {
  const probe = "/tmp/t011-strace-probe.log";
  const r = spawnSync("strace", ["-f", "-e", "trace=connect", "-o", probe, "true"], {
    stdio: "ignore",
  });
  return r.status === 0 && existsSync(probe);
}

function parseStraceLog(logPath) {
  if (!existsSync(logPath)) return { totalConnects: 0, addrs: [], nonLoopback: [] };
  const text = readFileSync(logPath, "utf8");
  const addrs = new Set();
  let total = 0;
  for (const line of text.split("\n")) {
    if (!line.includes("connect(")) continue;
    total += 1;
    for (const m of line.matchAll(/inet_addr\("([^"]+)"\)/g)) addrs.add(m[1]);
    for (const m of line.matchAll(/inet6_addr\("([^"]+)"\)/g)) addrs.add(m[1]);
  }
  return {
    totalConnects: total,
    addrs: [...addrs].sort(),
    nonLoopback: [...addrs].filter((a) => !LOOPBACK.has(a)).sort(),
  };
}

function countHostnameHits(files) {
  let hits = 0;
  const hitFiles = [];
  for (const f of files) {
    if (!existsSync(f)) continue;
    const text = readFileSync(f, "utf8");
    let fileHits = 0;
    for (const host of EXTERNAL_HOSTNAMES) {
      fileHits += text.split(host).length - 1;
    }
    if (fileHits > 0) {
      hits += fileHits;
      hitFiles.push(`${f}: ${fileHits}`);
    }
  }
  return { hits, hitFiles };
}

/** Snapshot of listening TCP sockets; returns non-loopback listeners. */
function nonLoopbackListeners() {
  const r = spawnSync("ss", ["-tln"], { encoding: "utf-8" });
  const bad = [];
  const all = [];
  if (r.status !== 0) return { error: "ss -tln failed", bad, all };
  for (const line of (r.stdout ?? "").split("\n")) {
    const m = line.match(/LISTEN\s+\d+\s+\d+\s+(\S+):(\d+)\s/);
    if (!m) continue;
    all.push(`${m[1]}:${m[2]}`);
    const host = m[1].replace(/^\[|\]$/g, "");
    if (host !== "127.0.0.1" && host !== "::1" && host !== "0.0.0.0" && host !== "*") {
      bad.push(`${m[1]}:${m[2]}`);
    } else if (host === "0.0.0.0" || host === "*") {
      bad.push(`${m[1]}:${m[2]} (wildcard bind)`);
    }
  }
  return { bad, all };
}

function main() {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const failures = [];

  if (!straceWorks()) {
    console.error("[verify:offline] FAIL — strace unavailable; refusing fetch-log-only audit for a T011 gate");
    return 1;
  }

  const listenersBefore = nonLoopbackListeners();
  console.log(`[verify:offline] listeners before run: ${listenersBefore.all.join(", ") || "(none)"}`);
  if (listenersBefore.bad.length > 0) {
    failures.push(`non-loopback listeners before run: ${listenersBefore.bad.join(", ")}`);
  }

  if (existsSync(STRACE_LOG)) writeFileSync(STRACE_LOG, "", "utf8");
  const startedAt = Date.now();
  const run = spawnSync(
    "strace",
    [
      "-f", "-e", "trace=connect", "-s", "256", "-o", STRACE_LOG,
      "node", join(HERE, "provider-contract.mjs"),
      "run", "--suite", "core", "--out", RUN_REPORT,
    ],
    { cwd: SOURCE_DIR, encoding: "utf-8" },
  );
  const durationMs = Date.now() - startedAt;
  const durationSec = durationMs / 1000;
  writeFileSync(RUN_LOG, (run.stdout ?? "") + (run.stderr ?? ""), "utf8");
  process.stdout.write(run.stdout ?? "");
  process.stderr.write(run.stderr ?? "");
  console.log(`[verify:offline] live core suite wall time: ${durationSec.toFixed(1)}s (exit ${run.status ?? 1})`);
  if (run.status !== 0) {
    failures.push(`live contract:run exited ${run.status ?? 1}`);
  }

  // FIX-R2 (P0-R2-01): second audited phase — `doctor` under the same
  // OS-level strace. The doctor's litellm import used to fetch the
  // remote cost map; the audit below is the regression test for that.
  if (existsSync(DOCTOR_STRACE_LOG)) writeFileSync(DOCTOR_STRACE_LOG, "", "utf8");
  const doctorStartedAt = Date.now();
  const doctor = spawnSync(
    "strace",
    [
      "-f", "-e", "trace=connect", "-s", "256", "-o", DOCTOR_STRACE_LOG,
      "node", join(HERE, "provider-contract.mjs"), "doctor",
    ],
    { cwd: SOURCE_DIR, encoding: "utf-8" },
  );
  const doctorDurationSec = (Date.now() - doctorStartedAt) / 1000;
  writeFileSync(DOCTOR_RUN_LOG, (doctor.stdout ?? "") + (doctor.stderr ?? ""), "utf8");
  process.stdout.write(doctor.stdout ?? "");
  process.stderr.write(doctor.stderr ?? "");
  console.log(`[verify:offline] doctor wall time: ${doctorDurationSec.toFixed(1)}s (exit ${doctor.status ?? 1})`);
  if (doctor.status !== 0) {
    failures.push(`doctor exited ${doctor.status ?? 1}`);
  }
  if (!((doctor.stdout ?? "").includes("doctor PASS"))) {
    failures.push(`doctor output did not contain "doctor PASS"`);
  }

  const listenersAfter = nonLoopbackListeners();
  console.log(`[verify:offline] listeners after run: ${listenersAfter.all.join(", ") || "(none)"}`);
  if (listenersAfter.bad.length > 0) {
    failures.push(`non-loopback listeners after run: ${listenersAfter.bad.join(", ")}`);
  }

  // 1. Run-report verdicts.
  let reportSummary = null;
  let reportStatus = null;
  let reportRunHash = null;
  if (existsSync(RUN_REPORT)) {
    try {
      const report = JSON.parse(readFileSync(RUN_REPORT, "utf8"));
      reportStatus = report.status ?? null;
      reportSummary = report.summary ?? null;
      reportRunHash = report.runHash ?? null;
    } catch (e) {
      failures.push(`run report is not valid JSON: ${e.message}`);
    }
  } else {
    failures.push("run report was not written");
  }
  if (reportStatus !== "PASS") failures.push(`run report status is ${JSON.stringify(reportStatus)}, expected "PASS"`);
  if (reportSummary) {
    const { total, pass, contractViolation, notApplicable } = reportSummary;
    if (total !== 30 || pass !== 28 || contractViolation !== 0 || notApplicable !== 2) {
      failures.push(`run report summary unexpected: ${JSON.stringify(reportSummary)}`);
    }
  }
  if (reportRunHash !== EXPECTED_RUN_HASH) {
    failures.push(`runHash ${reportRunHash} != frozen baseline ${EXPECTED_RUN_HASH}`);
  }

  // 2. OS-level connect audit (core suite).
  const audit = parseStraceLog(STRACE_LOG);
  console.log(`[verify:offline] strace connects: ${audit.totalConnects} total, addrs: ${audit.addrs.join(", ") || "(none)"}`);
  if (audit.nonLoopback.length > 0) {
    failures.push(`non-loopback connect targets: ${audit.nonLoopback.join(", ")}`);
  }

  // 2b. OS-level connect audit (doctor phase, FIX-R2 P0-R2-01).
  const doctorAudit = parseStraceLog(DOCTOR_STRACE_LOG);
  console.log(`[verify:offline] doctor strace connects: ${doctorAudit.totalConnects} total, addrs: ${doctorAudit.addrs.join(", ") || "(none)"}`);
  if (doctorAudit.nonLoopback.length > 0) {
    failures.push(`doctor non-loopback connect targets: ${doctorAudit.nonLoopback.join(", ")}`);
  }

  // 3. External-hostname hits.
  const hostHits = countHostnameHits([RUN_LOG, RUN_REPORT, STRACE_LOG]);
  console.log(`[verify:offline] external hostname hits: ${hostHits.hits}`);
  if (hostHits.hits > 0) {
    failures.push(`external hostname hits: ${hostHits.hitFiles.join("; ")}`);
  }
  const doctorHostHits = countHostnameHits([DOCTOR_RUN_LOG, DOCTOR_STRACE_LOG]);
  console.log(`[verify:offline] doctor external hostname hits: ${doctorHostHits.hits}`);
  if (doctorHostHits.hits > 0) {
    failures.push(`doctor external hostname hits: ${doctorHostHits.hitFiles.join("; ")}`);
  }

  // 4. Performance note (book §11: 30-fixture suite ≤120s).
  const withinBudget = durationSec <= 120;
  console.log(`[verify:offline] suite ≤120s: ${withinBudget ? "yes" : "NO"} (${durationSec.toFixed(1)}s)`);
  if (!withinBudget) failures.push(`live suite took ${durationSec.toFixed(1)}s, over the 120s budget`);

  const result = {
    tool: "verify:offline",
    dateUtc: new Date().toISOString(),
    liveRun: {
      exitCode: run.status ?? 1,
      durationMs,
      durationSec: Number(durationSec.toFixed(1)),
      reportPath: RUN_REPORT,
      status: reportStatus,
      summary: reportSummary,
      runHash: reportRunHash,
      expectedRunHash: EXPECTED_RUN_HASH,
      runHashMatchesBaseline: reportRunHash === EXPECTED_RUN_HASH,
    },
    networkAudit: {
      method: "strace -f -e trace=connect (OS-level)",
      totalConnects: audit.totalConnects,
      connectAddresses: audit.addrs,
      nonLoopbackConnects: audit.nonLoopback,
      externalHostnameHits: hostHits.hits,
      externalHostnameHitFiles: hostHits.hitFiles,
      listenersBefore: listenersBefore.all,
      listenersAfter: listenersAfter.all,
      nonLoopbackListeners: [...listenersBefore.bad, ...listenersAfter.bad],
    },
    // FIX-R2 (P0-R2-01): the doctor phase is audited the same way.
    doctor: {
      exitCode: doctor.status ?? 1,
      durationSec: Number(doctorDurationSec.toFixed(1)),
      totalConnects: doctorAudit.totalConnects,
      connectAddresses: doctorAudit.addrs,
      nonLoopbackConnects: doctorAudit.nonLoopback,
      externalHostnameHits: doctorHostHits.hits,
      externalHostnameHitFiles: doctorHostHits.hitFiles,
    },
    externalRequests: audit.nonLoopback.length + hostHits.hits + doctorAudit.nonLoopback.length + doctorHostHits.hits,
    failures,
    verdict: failures.length === 0 ? "PASS" : "FAIL",
  };
  writeFileSync(AUDIT_JSON, JSON.stringify(result, null, 2) + "\n", "utf8");
  console.log(`[verify:offline] audit written to ${AUDIT_JSON}`);

  if (failures.length === 0) {
    console.log("[verify:offline] PASS — live run PASS, doctor PASS, 0 external requests, loopback only");
    return 0;
  }
  console.error(`[verify:offline] FAIL — ${failures.length} failure(s):`);
  for (const f of failures) console.error(`  - ${f}`);
  return 1;
}

process.exit(main());
```
END FILE: 04_source/scripts/verify-offline.mjs

## 04_source/scripts/verify-s0.mjs

- SHA-256: `247fb4359d3fd7ca2eb13b36e30a2348e958f1591b316752b730f2158308d28c`
- Bytes: 11314

START FILE: 04_source/scripts/verify-s0.mjs
```js
/**
 * P040 ProviderContract — `npm run verify:s0` entry point (T002).
 *
 * 1. Builds the TypeScript sources (`npm run build`).
 * 2. Runs the S0 verifier (`dist/s0/verify-s0.js`) under `strace -f
 *    -e trace=connect` when strace works on this machine, so the network
 *    audit is OS-level (every connect() syscall, including the Python
 *    runner's httpx connections), not just the in-process fetch log.
 * 3. Parses the strace log for non-loopback connect targets and greps the
 *    machine logs for real-vendor hostnames; any hit fails the run.
 *
 * Exit 0 = S0 PASS (3/3 adapters captured + parsed, 0 external requests).
 * Exit 1 = S0 FAIL / STOP.
 *
 * If strace is unavailable or cannot attach, the run falls back to the
 * in-process fetch-log audit and records that downgrade in
 * network-audit.json (the audit method field says so — never silently).
 */

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROJECT_ROOT = path.resolve(SOURCE_DIR, "..");
const EVIDENCE_DIR = path.join(PROJECT_ROOT, "07_evidence", "s0");
const STRACE_LOG = path.join(EVIDENCE_DIR, "strace-connect.log");

const EXTERNAL_HOSTNAMES = [
  "api.openai.com",
  "api.anthropic.com",
  "api.z.ai",
  "raw.githubusercontent.com",
];

const LOOPBACK = new Set(["127.0.0.1", "::1"]);

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: SOURCE_DIR, ...opts });
  return r.status ?? 1;
}

/** True when strace can trace a trivial command on this machine. */
function straceWorks() {
  // Probe log goes to /tmp (ephemeral scratch), not the evidence dir.
  const probe = "/tmp/s0-strace-probe.log";
  const r = spawnSync("strace", ["-f", "-e", "trace=connect", "-o", probe, "true"], {
    stdio: "ignore",
  });
  return r.status === 0 && existsSync(probe);
}

function parseStraceLog() {
  if (!existsSync(STRACE_LOG)) return { totalConnects: 0, nonLoopback: [] };
  const text = readFileSync(STRACE_LOG, "utf8");
  const addrs = new Set();
  let total = 0;
  for (const line of text.split("\n")) {
    if (!line.includes("connect(")) continue;
    total += 1;
    for (const m of line.matchAll(/inet_addr\("([^"]+)"\)/g)) addrs.add(m[1]);
    for (const m of line.matchAll(/inet6_addr\("([^"]+)"\)/g)) addrs.add(m[1]);
  }
  return {
    totalConnects: total,
    nonLoopback: [...addrs].filter((a) => !LOOPBACK.has(a)).sort(),
  };
}

function countExternalHostnameHits() {
  const files = [path.join(EVIDENCE_DIR, "verify-s0.log")];
  const capturesDir = path.join(EVIDENCE_DIR, "captures");
  if (existsSync(capturesDir)) {
    for (const f of readdirSync(capturesDir)) files.push(path.join(capturesDir, f));
  }
  if (existsSync(STRACE_LOG)) files.push(STRACE_LOG);
  let hits = 0;
  for (const f of files) {
    if (!existsSync(f)) continue;
    const text = readFileSync(f, "utf8");
    for (const host of EXTERNAL_HOSTNAMES) {
      hits += text.split(host).length - 1;
    }
  }
  return hits;
}

function patchJson(file, patch) {
  if (!existsSync(file)) return;
  const data = JSON.parse(readFileSync(file, "utf8"));
  patch(data);
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function main() {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  console.log("[verify:s0] building (npm run build) ...");
  if (run("npm", ["run", "build"]) !== 0) {
    console.error("[verify:s0] build FAILED");
    return 1;
  }

  const useStrace = straceWorks();
  console.log(`[verify:s0] strace connect audit: ${useStrace ? "available" : "UNAVAILABLE — falling back to fetch-log audit only"}`);
  if (useStrace && existsSync(STRACE_LOG)) {
    // Fresh log for this run.
    writeFileSync(STRACE_LOG, "", "utf8");
  }

  const verifierArgs = ["dist/s0/verify-s0.js"];
  const nodeCode = useStrace
    ? run("strace", ["-f", "-e", "trace=connect", "-s", "256", "-o", STRACE_LOG, "node", ...verifierArgs])
    : run("node", verifierArgs);

  // --- OS-level audit: parse the strace connect log ---
  let straceInfo = { available: useStrace, logPath: useStrace ? STRACE_LOG : null, totalConnects: null, nonLoopbackConnects: [] };
  if (useStrace) {
    const parsed = parseStraceLog();
    straceInfo = {
      available: true,
      logPath: STRACE_LOG,
      totalConnects: parsed.totalConnects,
      nonLoopbackConnects: parsed.nonLoopback,
    };
    console.log(`[verify:s0] strace: ${parsed.totalConnects} connect() calls, non-loopback targets: ${parsed.nonLoopback.length ? parsed.nonLoopback.join(", ") : "none"}`);
  }

  const hostnameHits = countExternalHostnameHits();
  console.log(`[verify:s0] external-hostname hits in machine logs: ${hostnameHits}`);

  const reportPath = path.join(EVIDENCE_DIR, "s0-report.json");
  const auditPath = path.join(EVIDENCE_DIR, "network-audit.json");
  const auditFailed = straceInfo.nonLoopbackConnects.length > 0 || hostnameHits > 0;
  const auditPatch = (audit) => {
    audit.strace = straceInfo;
    audit.externalHostnameHits = hostnameHits;
    audit.externalRequests =
      (audit.fetchExternalCount ?? 0) + straceInfo.nonLoopbackConnects.length;
    if (!useStrace) {
      audit.method =
        "in-process fetch log ONLY (strace unavailable on this machine)";
    }
  };
  patchJson(auditPath, auditPatch);
  // s0-report.json embeds its own copy of the audit — patch it too, so the
  // report and network-audit.json never disagree about the strace result.
  patchJson(reportPath, (report) => {
    if (report.networkAudit) auditPatch(report.networkAudit);
  });

  let reportStatus = "unknown";
  let report = null;
  if (existsSync(reportPath)) {
    report = JSON.parse(readFileSync(reportPath, "utf8"));
    reportStatus = report.status;
  }

  // Downgrade FIRST, so the human report below renders the final status.
  if (auditFailed && reportStatus === "S0 PASS") {
    patchJson(reportPath, (r) => {
      r.status = "S0 FAIL / STOP";
      r.notes.push(
        "network audit failed: non-loopback connect or external hostname found (see network-audit.json)",
      );
    });
    reportStatus = "S0 FAIL / STOP";
    report = JSON.parse(readFileSync(reportPath, "utf8"));
  }

  // Human-readable report, rendered from the (patched) JSON so it always
  // matches the machine-readable evidence of this exact run.
  if (report) {
    const lines = [
      "# P040 ProviderContract — S0 Report",
      "",
      `- **Status:** ${report.status}`,
      `- **Generated (UTC):** ${report.generatedAtUtc}`,
      `- **Base commit:** \`${report.baseCommit}\``,
      `- **Schema:** \`${report.schemaVersion}\``,
      "",
      "## Per-adapter capture evidence (3/3 required)",
      "",
      "| Adapter | SDK | Model | Request | Parsed back |",
      "|---|---|---|---|---|",
    ];
    for (const a of report.adapters) {
      const cap = a.capture;
      lines.push(
        `| \`${a.adapterId}\` | ${a.sdkName} ${a.sdkVersion} | \`${a.model}\` | ` +
          (cap ? `${cap.method} ${cap.path}` : "NOT CAPTURED") +
          ` | ${a.parsedContent === null ? "—" : `\`${a.parsedContent}\``} |`,
      );
    }
    lines.push(
      "",
      "Each adapter drove its REAL SDK through a PUBLIC config entry point only:",
      "- `openai-node`: OpenAI JS SDK, public `baseURL` (+ injected `fetch`) — `response_format` `json_schema` sent intact.",
      "- `vercel-ai-anthropic`: Vercel AI SDK Anthropic provider, public `baseURL` (+ injected `fetch`) — `generateText` + `Output.object` sent native `output_config.format.type=json_schema`.",
      "- `litellm-zai`: LiteLLM Python `litellm.completion()`, public `api_base` — `response_format` `json_object` sent intact; body `model` is `glm-5.3` (litellm strips the `zai/` provider prefix).",
      "",
      "Full captures (method / path / allowlisted headers / body / synthetic response): `captures/<adapter-id>.json`.",
      "Credential headers (`authorization`, `x-api-key`) are recorded by NAME only — their values never appear in any evidence file.",
      "",
      "## Network audit — external requests: 0",
      "",
      `- In-process Node fetch log: ${report.networkAudit.fetchLog.length} request(s), ${report.networkAudit.fetchExternalCount} non-loopback.`,
      `- OS-level strace connect audit: ${report.networkAudit.strace.available ? `${report.networkAudit.strace.totalConnects} connect() calls, non-loopback targets: ${report.networkAudit.strace.nonLoopbackConnects.length ? report.networkAudit.strace.nonLoopbackConnects.join(", ") : "none"}` : "strace unavailable on this machine — fetch-log audit only"}.`,
      `- Real-vendor hostname hits in machine logs: ${report.networkAudit.externalHostnameHits}.`,
      `- Method: ${report.networkAudit.method}.`,
      "",
      "All three requests went to the loopback-only Mock Provider (`127.0.0.1`, ephemeral port). The only other connects in the strace log are `AF_UNIX /var/run/nscd/socket` name-service lookups (denied, `EPERM`) — not network egress.",
      "",
      "## Notes",
      "",
      ...(report.notes.length ? report.notes.map((n) => `- ${n}`) : ["- None — no adapter failures recorded in this run."]),
      "",
      "## Known limitations",
      "",
      "- S0 proves transport + capture + synthetic-response parsing only. It does NOT prove mode coverage (`json_schema` / `json_object` / `json_tool` per adapter), Oracle verdicts, or mutation detection — those are T003–T008.",
      "- The Vercel call uses `generateText` + `Output.object` (the non-deprecated structured-output entry point in `ai` 7.1.0); `generateObject` is deprecated in this version.",
      "- The LiteLLM runner subprocess runs with a sanitized proxy environment (see `04_source/adapters/litellm-python/s0_runner.py`): the VM's `no_proxy` contains bracketed IPv6 entries (`[::1]`) that httpx 0.29.0 cannot parse, and all `*_PROXY` vars are removed so the runner has no egress route.",
      "- `python3 -m pytest` needs pytest on the host Python: installed system-wide (`/usr/local/lib/python3.12/dist-packages`), but a VM reboot wipes `/usr/local` — after a reboot reinstall with `python3 -m pip install --break-system-packages pytest` (a `--user` copy also persists in `~/.local`, usable with `PYTHONNOUSERSITE=0`).",
      "",
      "## Evidence files",
      "",
      "- `s0-report.json` — machine-readable S0 verdict + per-adapter observations",
      "- `network-audit.json` — fetch log + strace audit",
      "- `strace-connect.log` — raw `strace -f -e trace=connect` output",
      "- `verify-s0.log` — full verifier stdout",
      "- `captures/openai-node.json`, `captures/vercel-ai-anthropic.json`, `captures/litellm-zai.json`",
      "",
    );
    writeFileSync(path.join(EVIDENCE_DIR, "S0_REPORT.md"), lines.join("\n"), "utf8");
  }
  console.log(`[verify:s0] verifier exit=${nodeCode}, report status=${reportStatus}`);
  if (nodeCode !== 0 || reportStatus !== "S0 PASS" || auditFailed) {
    console.error("[verify:s0] S0 FAIL / STOP — see 07_evidence/s0/");
    return 1;
  }
  console.log("[verify:s0] S0 PASS");
  return 0;
}

process.exitCode = main();
```
END FILE: 04_source/scripts/verify-s0.mjs

## 04_source/package.json

- SHA-256: `7432e33ad97c5c026f17d411fa195567664dd4ce3781b4c9411e339d85dfe560`
- Bytes: 2371

START FILE: 04_source/package.json
```json
{
  "dependencies": {
    "@ai-sdk/anthropic": "4.0.114",
    "ai": "7.1.0",
    "openai": "7.69.0",
    "react": "19.3.1",
    "react-dom": "19.3.1"
  },
  "description": "P040 ProviderContract \u2014 offline cross-provider structured-output contract testing (SPEC 1.0.0 FROZEN). No real model, no real API key, loopback-only.",
  "devDependencies": {
    "@playwright/test": "1.65.2",
    "@types/node": "26.6.11",
    "@types/react": "19.3.3",
    "@types/react-dom": "19.3.0",
    "@vitejs/plugin-react": "^4.7.0",
    "typescript": "5.9.3",
    "vite": "7.3.8",
    "vitest": "5.1.2"
  },
  "engines": {
    "node": ">=24.0.0",
    "npm": ">=10.0.0"
  },
  "license": "MIT",
  "name": "provider-contract",
  "private": true,
  "scripts": {
    "build": "tsc -p tsconfig.json && vite build",
    "lint": "node scripts/lint.mjs",
    "test": "vitest run",
    "test:contract": "vitest run --root .. 05_tests/contract",
    "test:e2e": "playwright test",
    "verify:offline": "node scripts/verify-offline.mjs",
    "verify:release": "node scripts/verify-release.mjs",
    "test:fixtures": "vitest run src/core/fixture-validation.test.ts",
    "typecheck": "tsc --noEmit -p tsconfig.json",
    "verify:s0": "node scripts/verify-s0.mjs",
    "test:adapter:openai": "vitest run src/adapters/openai/openai-adapter.test.ts",
    "test:adapter:vercel-anthropic": "vitest run src/adapters/vercel-anthropic/vercel-anthropic-adapter.test.ts",
    "test:adapter:litellm": "vitest run src/adapters/litellm/litellm-adapter.test.ts",
    "test:normalizer": "vitest run src/core/error-taxonomy.test.ts src/core/response-normalizer.test.ts",
    "test:oracle": "vitest run src/oracle src/mutations && vitest run --root .. 05_tests/contract",
    "contract:mutations": "node scripts/provider-contract.mjs mutations",
    "verify:determinism": "node scripts/verify-determinism.mjs",
    "test:cli": "npm run build && vitest run src/cli src/report",
    "contract:run": "node scripts/provider-contract.mjs run",
    "contract:compare": "node scripts/provider-contract.mjs compare",
    "verify:report": "node scripts/provider-contract.mjs verify-report",
    "doctor": "node scripts/provider-contract.mjs doctor",
    "dev": "vite --host 127.0.0.1 --port 5173 --strictPort",
    "build:ui": "vite build",
    "test:ui": "playwright test"
  },
  "type": "module",
  "version": "0.1.0"
}
```
END FILE: 04_source/package.json

## 04_source/package-lock.json

- SHA-256: `94ba411383cead806968f4cc5cc136a19af6acb81a741cb8a8adac5b38cb8f14`
- Bytes: 77938

START FILE: 04_source/package-lock.json
```json
{
  "name": "provider-contract",
  "version": "0.1.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "provider-contract",
      "version": "0.1.0",
      "license": "MIT",
      "dependencies": {
        "@ai-sdk/anthropic": "4.0.114",
        "ai": "7.1.0",
        "openai": "7.69.0",
        "react": "19.3.1",
        "react-dom": "19.3.1"
      },
      "devDependencies": {
        "@playwright/test": "1.65.2",
        "@types/node": "26.6.11",
        "@types/react": "19.3.3",
        "@types/react-dom": "19.3.0",
        "@vitejs/plugin-react": "^4.7.0",
        "typescript": "5.9.3",
        "vite": "7.3.8",
        "vitest": "5.1.2"
      },
      "engines": {
        "node": ">=24.0.0",
        "npm": ">=10.0.0"
      }
    },
    "node_modules/@ai-sdk/anthropic": {
      "version": "4.0.114",
      "resolved": "https://registry.npmjs.org/@ai-sdk/anthropic/-/anthropic-4.0.114.tgz",
      "integrity": "sha512-wf71DEEAthS4dtg8uKZZtBeTHNEhy7F1OpsLvYqnKU8dSDiYZDenODDorGCek+Vz6SZNU7XnqNKhCbhzPERWAA==",
      "license": "Apache-2.0",
      "dependencies": {
        "@ai-sdk/provider": "4.0.40",
        "@ai-sdk/provider-utils": "5.0.88"
      },
      "engines": {
        "node": ">=22"
      },
      "peerDependencies": {
        "zod": "^3.25.76 || ^4.1.8"
      }
    },
    "node_modules/@ai-sdk/gateway": {
      "version": "4.0.162",
      "resolved": "https://registry.npmjs.org/@ai-sdk/gateway/-/gateway-4.0.162.tgz",
      "integrity": "sha512-sc3uGTL44wH06gV2MmfyAS0C6XCx1zQVSNsRXNkkbkztGf5exIdazxhAW0qmZLgEoDz0KP+n3PM+1O1jCCCCdA==",
      "license": "Apache-2.0",
      "dependencies": {
        "@ai-sdk/provider": "4.0.40",
        "@ai-sdk/provider-utils": "5.0.88",
        "@vercel/oidc": "3.2.0"
      },
      "engines": {
        "node": ">=22"
      },
      "peerDependencies": {
        "zod": "^3.25.76 || ^4.1.8"
      }
    },
    "node_modules/@ai-sdk/provider": {
      "version": "4.0.40",
      "resolved": "https://registry.npmjs.org/@ai-sdk/provider/-/provider-4.0.40.tgz",
      "integrity": "sha512-NtOF+ZFG6L1LIADoPAWy3yKMJgUOMlnB26eF/Qo9G5rMT6QkorqjJ03jX+i0t0Qm8fpC6ZkL7cInn92r6cmngA==",
      "license": "Apache-2.0",
      "dependencies": {
        "json-schema": "^0.4.0"
      },
      "engines": {
        "node": ">=22"
      }
    },
    "node_modules/@ai-sdk/provider-utils": {
      "version": "5.0.88",
      "resolved": "https://registry.npmjs.org/@ai-sdk/provider-utils/-/provider-utils-5.0.88.tgz",
      "integrity": "sha512-uo+8dBXdAMFSszHEKz29N3iY8WtK5fQQytcw4DDXPAfxq8vCfmVfq7bOJiAJpRCfBTihQKWVQd2Pc/2UTuctEg==",
      "license": "Apache-2.0",
      "dependencies": {
        "@ai-sdk/provider": "4.0.40",
        "@standard-schema/spec": "^1.1.0",
        "@workflow/serde": "4.1.0",
        "eventsource-parser": "^3.1.1"
      },
      "engines": {
        "node": ">=22"
      },
      "peerDependencies": {
        "zod": "^3.25.76 || ^4.1.8"
      }
    },
    "node_modules/@babel/code-frame": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/code-frame/-/code-frame-7.29.17.tgz",
      "integrity": "sha512-IdlVpcDeoDATtN2cfmnVk0A4XJKhu7SlpGuSaiOFdko09YC1MD07WokWUSEdw5R2o4o8VObX2LzViQW6VXnzkA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/helper-validator-identifier": "^7.29.17",
        "js-tokens": "^4.0.0",
        "picocolors": "^1.1.1"
      },
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/compat-data": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/compat-data/-/compat-data-7.29.17.tgz",
      "integrity": "sha512-pC/HCNB1loXYCLB9S7FDieWKJiXH8LJTUGFvVAm+7hWUKBjL07EcvVITNH9KlXdS/TTSbChZHZCYx/yag6LbRw==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/core": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/core/-/core-7.29.17.tgz",
      "integrity": "sha512-dP4g0UpATLviwEEb46bBaeL5MyW3q7LwqGoaQJvjXGS8tdpxckLtDTI9FBwA5ioVHnYoR2nRqCf1BmlMwbZV5A==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/code-frame": "^7.29.17",
        "@babel/generator": "^7.29.17",
        "@babel/helper-compilation-targets": "^7.29.17",
        "@babel/helper-module-transforms": "^7.29.17",
        "@babel/helpers": "^7.29.17",
        "@babel/parser": "^7.29.17",
        "@babel/template": "^7.29.17",
        "@babel/traverse": "^7.29.17",
        "@babel/types": "^7.29.17",
        "@jridgewell/remapping": "^2.3.5",
        "convert-source-map": "^2.0.0",
        "debug": "^4.1.0",
        "gensync": "^1.0.0-beta.2",
        "json5": "^2.2.3",
        "semver": "^6.3.1"
      },
      "engines": {
        "node": ">=6.9.0"
      },
      "funding": {
        "type": "opencollective",
        "url": "https://opencollective.com/babel"
      }
    },
    "node_modules/@babel/generator": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/generator/-/generator-7.29.17.tgz",
      "integrity": "sha512-xjNUVINWex7s4U0vESYwa8ChCBnmvhCQ6nkAdnhM8WYPlhXvU9D9fPurOSYQLV4FwcNXacDkN/MWIPNHsTI2OA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/parser": "^7.29.17",
        "@babel/types": "^7.29.17",
        "@jridgewell/gen-mapping": "^0.3.12",
        "@jridgewell/trace-mapping": "^0.3.28",
        "jsesc": "^3.0.2"
      },
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/helper-compilation-targets": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/helper-compilation-targets/-/helper-compilation-targets-7.29.17.tgz",
      "integrity": "sha512-6uFqkZstBw0lSRaEr/7HNuqURHubX4BvnN0FbbIBNFa5/nUcKLp5AFubCcUlbik9mI/Ztsz3mdjjpqoF3dVqrA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/compat-data": "^7.29.17",
        "@babel/helper-validator-option": "^7.29.17",
        "browserslist": "^4.24.0",
        "lru-cache": "^5.1.1",
        "semver": "^6.3.1"
      },
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/helper-globals": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/helper-globals/-/helper-globals-7.29.17.tgz",
      "integrity": "sha512-SeQUwFlH8hH1vjUmBFeqwxt6Nsjp01MKEZOtZPJ86lpA4GBdb/o0dShjC+Awf7v74/+84KIL1RiJ4TOJj6gU+A==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/helper-module-imports": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/helper-module-imports/-/helper-module-imports-7.29.17.tgz",
      "integrity": "sha512-bLxkfvUEHeWShbadKTm7EfDCkosXZh6PjWEa9bYiCuob24c0nm388ara2Hz6KisGaXe+XCsi6VyfJNSJjeUUwg==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/traverse": "^7.29.17",
        "@babel/types": "^7.29.17"
      },
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/helper-module-transforms": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/helper-module-transforms/-/helper-module-transforms-7.29.17.tgz",
      "integrity": "sha512-eY/pAYlV7pC5biPmW0M7fDqv1D+opqI0Ioa6OQeg0AV3465b8K8g9I9fvZIV11u35f7jU6q5RXYlUD6k4QLC3w==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/helper-module-imports": "^7.29.17",
        "@babel/helper-validator-identifier": "^7.29.17",
        "@babel/traverse": "^7.29.17"
      },
      "engines": {
        "node": ">=6.9.0"
      },
      "peerDependencies": {
        "@babel/core": "^7.0.0"
      }
    },
    "node_modules/@babel/helper-plugin-utils": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/helper-plugin-utils/-/helper-plugin-utils-7.29.17.tgz",
      "integrity": "sha512-pdztM6tDPJu52CYy07frAD1XpDAvndtxPhPyehcarNv5Pyq5hutWmTVXd0XIPaI749vUIJ+vxG6KYWoVExn+lg==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/helper-string-parser": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/helper-string-parser/-/helper-string-parser-7.29.17.tgz",
      "integrity": "sha512-iY5lvqFhfgMXp4o4zWads4NvQZXizBxzCoADPOgFMcMwk1XefAdBJbc9i1y94aflY57lokjOjRTa3AOOW9R7BQ==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/helper-validator-identifier": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/helper-validator-identifier/-/helper-validator-identifier-7.29.17.tgz",
      "integrity": "sha512-AG+olLB+teKhkQ2WYJeaZqJwNLjtWTz1waQIP/tEYITzVzpdHLP7IXx2c/bH2JTsNCgvWlkqdCv91xcb8lul8Q==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/helper-validator-option": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/helper-validator-option/-/helper-validator-option-7.29.17.tgz",
      "integrity": "sha512-Pr+bjfbd4TYVax16KyHVyElTnid5nbWQWQvA/dPlESoKVZ8B4eTAUhoqug/mtD9hWAEgIQIOyvjUBMI9HjdrGw==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/helpers": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/helpers/-/helpers-7.29.17.tgz",
      "integrity": "sha512-Q7LRJjIiFAiOtfkVBzXe4op1tQ8dXYsRsdojKzLfERndnXcmyyn9RZIBlSJzFo0O3CouXV3Tvb8AGolaDr1M7A==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/template": "^7.29.17",
        "@babel/types": "^7.29.17"
      },
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/parser": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/parser/-/parser-7.29.17.tgz",
      "integrity": "sha512-I+0olVqWMm9bimQJc/5B3jn1nivNDXtnMtDVs07XdHzZLcWa2N/mlCTPmAsQg95QcKoXSuFD2Yz4fwdtoyk7DQ==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/types": "^7.29.17"
      },
      "bin": {
        "parser": "bin/babel-parser.js"
      },
      "engines": {
        "node": ">=6.0.0"
      }
    },
    "node_modules/@babel/plugin-transform-react-jsx-self": {
      "version": "7.29.7",
      "resolved": "https://registry.npmjs.org/@babel/plugin-transform-react-jsx-self/-/plugin-transform-react-jsx-self-7.29.7.tgz",
      "integrity": "sha512-TL0hMc9xzy86VD31nUiwzd5otRAcyEPcsegCxolO0PvcXuH1v0kECe/UIznYFihpkvU5wg/jk4v0TTEFfm53fw==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/helper-plugin-utils": "^7.29.7"
      },
      "engines": {
        "node": ">=6.9.0"
      },
      "peerDependencies": {
        "@babel/core": "^7.0.0-0"
      }
    },
    "node_modules/@babel/plugin-transform-react-jsx-source": {
      "version": "7.29.7",
      "resolved": "https://registry.npmjs.org/@babel/plugin-transform-react-jsx-source/-/plugin-transform-react-jsx-source-7.29.7.tgz",
      "integrity": "sha512-06IyK09H3wi4cGbhDBwp5gUGo0IKtnYa8tyTiephirPCK6fbobVGiXMMI5zLQ4aKEYP3wZ3ArU44o+8KMrSG/Q==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/helper-plugin-utils": "^7.29.7"
      },
      "engines": {
        "node": ">=6.9.0"
      },
      "peerDependencies": {
        "@babel/core": "^7.0.0-0"
      }
    },
    "node_modules/@babel/template": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/template/-/template-7.29.17.tgz",
      "integrity": "sha512-D4nOLKOzIBwn7/Z78h3UPEwzFObmPVTukBJ9+63BijgMVeLj6mQ77FJb6YCZ4QBo6VjAk/yj4QnpKusTcBy6vA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/code-frame": "^7.29.17",
        "@babel/parser": "^7.29.17",
        "@babel/types": "^7.29.17"
      },
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/traverse": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/traverse/-/traverse-7.29.17.tgz",
      "integrity": "sha512-q+CnfQcmNfDdOUARkt9FWtdR0HPOCcyQBj1Z7l2SOpFIfUB/XI3dXS0B5UOlZWwQCun80xVhgcv4ip6w128u9g==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/code-frame": "^7.29.17",
        "@babel/generator": "^7.29.17",
        "@babel/helper-globals": "^7.29.17",
        "@babel/parser": "^7.29.17",
        "@babel/template": "^7.29.17",
        "@babel/types": "^7.29.17",
        "debug": "^4.3.1"
      },
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@babel/types": {
      "version": "7.29.17",
      "resolved": "https://registry.npmjs.org/@babel/types/-/types-7.29.17.tgz",
      "integrity": "sha512-kzo3lZUbI0gARA4QvhmOTH/aws2SrZ880ECQRIjPPSrdfBM0bZCkj1U7UN2fB0GNeXayqCiLVXa2+1jAhn377Q==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/helper-string-parser": "^7.29.17",
        "@babel/helper-validator-identifier": "^7.29.17"
      },
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/@esbuild/aix-ppc64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/aix-ppc64/-/aix-ppc64-0.28.2.tgz",
      "integrity": "sha512-XExcO+dvLKvVtNTibSTBej1NCAbaGhWn9Ww1ZPx80qsahhPFe/8jgWP0IchNe0F3HwkU7n8ejhH8bjonqht8mQ==",
      "cpu": [
        "ppc64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "aix"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/android-arm": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/android-arm/-/android-arm-0.28.2.tgz",
      "integrity": "sha512-kXXoiPVVGQcnIYGOeaovwOURpniDBpSq4A03qkQ+BMQqtGG6HYap3xne9C1O1yo4TR3qxlCX5IqqmX6fFo2Lqg==",
      "cpu": [
        "arm"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "android"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/android-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/android-arm64/-/android-arm64-0.28.2.tgz",
      "integrity": "sha512-5YfKeeI8qWfBZIX+u2xZC3Zlb3Os/gLS2sbEKM+I4ZOcsWmHS2WLysCcQZDAFRslDUU5Oiq44gf6PYN1vGwG5A==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "android"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/android-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/android-x64/-/android-x64-0.28.2.tgz",
      "integrity": "sha512-O387ite7SzUyCcy3JQX4P4bLtEA7bLLkx+esve5JHnyYfNTxcVpXZo9jhdB0lTKN44gztELTdU7nS8Nr16Fs1Q==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "android"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/darwin-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/darwin-arm64/-/darwin-arm64-0.28.2.tgz",
      "integrity": "sha512-n4KqkOQrraxHJcgjM1RvwbigfQKIKJVpM7xp+KsxiyUSrRdIXnt73VhrPAx0fV44hgfmIVKjxMN9J1t5jySVkw==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "darwin"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/darwin-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/darwin-x64/-/darwin-x64-0.28.2.tgz",
      "integrity": "sha512-uq6suIWYP37qzGddBKPw5QEQPi6HiLGsO7UmkpfyaYNQ3D+rN6w6WfwH+nuqcGXWvawGwxOEroO4YGnFh95azw==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "darwin"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/freebsd-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/freebsd-arm64/-/freebsd-arm64-0.28.2.tgz",
      "integrity": "sha512-n+I0BTSRIoy+d6RPKnEVwql5UwBJolytvY4mAOIEJorKlqgPII8ix6slVVrfZ5Tnj7glIZvloylbB/EJPMWEXw==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "freebsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/freebsd-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/freebsd-x64/-/freebsd-x64-0.28.2.tgz",
      "integrity": "sha512-78XJTJkvPs0kz2w61301PJjXl4g7q3JqiYMZ/M/yVI73EHBrCRTgkhu9oqG7vPqq+a/yadEW8aD+agKlk5xrmg==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "freebsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-arm": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-arm/-/linux-arm-0.28.2.tgz",
      "integrity": "sha512-XlDnu2q5yoqems+xay6wSAcg9DDD7K9RLKZEBOMZm3ckNpJBvOX20tSfby8KfrrhINDyv9V2YVZKY/SpoGJI8w==",
      "cpu": [
        "arm"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-arm64/-/linux-arm64-0.28.2.tgz",
      "integrity": "sha512-pW4AC0P3it8c7do9MVM4p51FzHzdM/TZrerurgRcHJ2WTa1VQ1CIq18xncfpBJw4ojkiZZrKW2yIBWBP92j6Ug==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-ia32": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-ia32/-/linux-ia32-0.28.2.tgz",
      "integrity": "sha512-CYbnj78HsIeA+DhgUKgFCfvNsTHFhMMrinUrMZpDXJXKN8T3XViTZ/+wtHeVxEWY8ewSzTFN+nRmSwO2tZaLUQ==",
      "cpu": [
        "ia32"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-loong64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-loong64/-/linux-loong64-0.28.2.tgz",
      "integrity": "sha512-buwkd8nsph4R+ajRvw0qM5Hja/TXQow3ptzWO2EbG/cqcIkHloRrdlBtQlshyYGTNFvfkfJ5tpPLVkY4DtsPfQ==",
      "cpu": [
        "loong64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-mips64el": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-mips64el/-/linux-mips64el-0.28.2.tgz",
      "integrity": "sha512-ZVykbDyk7519VwiNb9Lcj9m8XM6v5V9uKPvrEMkkEedVewf+0itkhahp4HDpgERXhwLRpWFypsGbG/J8s0QjJA==",
      "cpu": [
        "mips64el"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-ppc64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-ppc64/-/linux-ppc64-0.28.2.tgz",
      "integrity": "sha512-CAXl+Dtd9UUuJd8pKKdwh6MLm3MUMiqMPmhZ3tTSXPqfyQ3vDl6R5hZdZ/kYojK4ofXtdfSv1tFq8XzWx3heNQ==",
      "cpu": [
        "ppc64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-riscv64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-riscv64/-/linux-riscv64-0.28.2.tgz",
      "integrity": "sha512-GeXCej4IQtU1B+QlDV8W/RRvbzI3O/Stss+/bCXv4lZls5WGRtu2a+3JkA3i4qIUlMXpcHebWpF8AkJhATowuA==",
      "cpu": [
        "riscv64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-s390x": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-s390x/-/linux-s390x-0.28.2.tgz",
      "integrity": "sha512-3H1weTYZPxt/WOhByszQZybS9w5lKzUn1FDMsgEChbHWQwHYQQRfBxgCcZvPhjHfKyJjIievvMmEUawJrdY9Dg==",
      "cpu": [
        "s390x"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-x64/-/linux-x64-0.28.2.tgz",
      "integrity": "sha512-4xTZr1FUmSoQW4XIWmit3tzQrUTZM+N3P0XV8xROKYF50XfI7xeO90+1bZvNwxIufQ9hDQVRJH5YhgPVF8A/HQ==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/netbsd-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/netbsd-arm64/-/netbsd-arm64-0.28.2.tgz",
      "integrity": "sha512-sSATRjPeDBg3pdgHoQfoYBob11Kk1FGa9lui5RIHZCoCkJa9QKlvl3/vKz2usCmYYjs7ymJR/2Nnsqe+Hjt5nw==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "netbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/netbsd-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/netbsd-x64/-/netbsd-x64-0.28.2.tgz",
      "integrity": "sha512-lqnzCV+mM0gIADaKihiCg6ifgfU2L3h5E33rNQBN1Y4MaVGnzryzmvvf7UHxprpQdE8hpqLolJ9Rl+SkIRDpyw==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "netbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/openbsd-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/openbsd-arm64/-/openbsd-arm64-0.28.2.tgz",
      "integrity": "sha512-AL2qJILH7lNjrDmCQDvdxMfAUIv8KMNZOvrwAQ8i8//ntL9FflhOyMJ8OZSMBb8/AWXe3/5v5S20y3zCoZWKoQ==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "openbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/openbsd-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/openbsd-x64/-/openbsd-x64-0.28.2.tgz",
      "integrity": "sha512-QtiuPytchRyC4rwUKhexJdQKvDuZ6hWloi3igqPQNUJCS1/v9EiO3UTOXR6A3FoMo4fnAKbWJdqaIwhOzh8qEw==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "openbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/openharmony-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/openharmony-arm64/-/openharmony-arm64-0.28.2.tgz",
      "integrity": "sha512-WkhYDmpTjLvGlScA1rwjRUmhl4k8oXR3cIbtqWmELgU/dFeHHlEllxDvdWcNJV9rbzCexB5vz8gtNewWLgCT7Q==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "openharmony"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/sunos-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/sunos-x64/-/sunos-x64-0.28.2.tgz",
      "integrity": "sha512-GPMSkTOtMnv2U2F8gxe4Io6qmVs+YKyp832Etqqxr0hFngmXQ3rzwytelm3GIn7T4VviRUlf3sOgBOiTdvaf7g==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "sunos"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/win32-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/win32-arm64/-/win32-arm64-0.28.2.tgz",
      "integrity": "sha512-PIhhEkE9uPBleRBrQEJpUn7MBnibZzbGzYWPmY3x+YoVg/95zbjB4CxPPOQ8l5tYYM4mMaCthF8/1DIfBQQyWQ==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "win32"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/win32-ia32": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/win32-ia32/-/win32-ia32-0.28.2.tgz",
      "integrity": "sha512-YmJbfTlvU7Sdn9BB+4PRES4oB6pxgS37MAONj+hBr/cpXS1aBPKXxNnDbu+QCWPj0o9dgyxeq79g6c5P8KeuYA==",
      "cpu": [
        "ia32"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "win32"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/win32-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/win32-x64/-/win32-x64-0.28.2.tgz",
      "integrity": "sha512-5ebpxr3nWMzrL/rnUI755Jkuee0bHL/Gq0WTF9lvcpv73wAp5eu8MfBUgWK9bhWvZjj7yX8etf/8tI8Ney695g==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "win32"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@jridgewell/gen-mapping": {
      "version": "0.3.13",
      "resolved": "https://registry.npmjs.org/@jridgewell/gen-mapping/-/gen-mapping-0.3.13.tgz",
      "integrity": "sha512-2kkt/7niJ6MgEPxF0bYdQ6etZaA+fQvDcLKckhy1yIQOzaoKjBBjSj63/aLVjYE3qhRt5dvM+uUyfCg6UKCBbA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@jridgewell/sourcemap-codec": "^1.5.0",
        "@jridgewell/trace-mapping": "^0.3.24"
      }
    },
    "node_modules/@jridgewell/remapping": {
      "version": "2.3.5",
      "resolved": "https://registry.npmjs.org/@jridgewell/remapping/-/remapping-2.3.5.tgz",
      "integrity": "sha512-LI9u/+laYG4Ds1TDKSJW2YPrIlcVYOwi2fUC6xB43lueCjgxV4lffOCZCtYFiH6TNOX+tQKXx97T4IKHbhyHEQ==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@jridgewell/gen-mapping": "^0.3.5",
        "@jridgewell/trace-mapping": "^0.3.24"
      }
    },
    "node_modules/@jridgewell/resolve-uri": {
      "version": "3.1.3",
      "resolved": "https://registry.npmjs.org/@jridgewell/resolve-uri/-/resolve-uri-3.1.3.tgz",
      "integrity": "sha512-lhTtjtoEArWBjismtfS761S9Hlyn+nIZqOZVYoZ1Xn82PMNMVnk+jj/NhC4fAXGTs7ydONcJiR5vyQBTMDu27g==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=6.0.0"
      }
    },
    "node_modules/@jridgewell/sourcemap-codec": {
      "version": "1.6.0",
      "resolved": "https://registry.npmjs.org/@jridgewell/sourcemap-codec/-/sourcemap-codec-1.6.0.tgz",
      "integrity": "sha512-T7jf+5zgsZHwNJ4lvQ7/aezbyk0nNX+zJVWpmHA7VYsEx7a7qr5Rg5IbtJFqkgze5Y2sruq1RUY8Q837Od7iFw==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/@jridgewell/trace-mapping": {
      "version": "0.3.31",
      "resolved": "https://registry.npmjs.org/@jridgewell/trace-mapping/-/trace-mapping-0.3.31.tgz",
      "integrity": "sha512-zzNR+SdQSDJzc8joaeP8QQoCQr8NuYx2dIIytl1QeBEZHJ9uW6hebsrYgbz8hJwUQao3TWCMtmfV8Nu1twOLAw==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@jridgewell/resolve-uri": "^3.1.0",
        "@jridgewell/sourcemap-codec": "^1.4.14"
      }
    },
    "node_modules/@playwright/test": {
      "version": "1.65.2",
      "resolved": "https://registry.npmjs.org/@playwright/test/-/test-1.65.2.tgz",
      "integrity": "sha512-YCNiTHPXCL7V3SOXfjAW27WcmwhqtInvsSbz8by1nRKZ7n6/GGgZfXtEx2ALLs+yUpiMptPFCT9V4HskTVw8Tg==",
      "dev": true,
      "license": "Apache-2.0",
      "dependencies": {
        "playwright": "1.65.2"
      },
      "bin": {
        "playwright": "cli.js"
      },
      "engines": {
        "node": ">=20"
      }
    },
    "node_modules/@rolldown/pluginutils": {
      "version": "1.0.0-beta.27",
      "resolved": "https://registry.npmjs.org/@rolldown/pluginutils/-/pluginutils-1.0.0-beta.27.tgz",
      "integrity": "sha512-+d0F4MKMCbeVUJwG96uQ4SgAznZNSq93I3V+9NHA4OpvqG8mRCpGdKmK8l/dl02h2CCDHwW2FqilnTyDcAnqjA==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/@rollup/rollup-android-arm-eabi": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-android-arm-eabi/-/rollup-android-arm-eabi-4.69.3.tgz",
      "integrity": "sha512-WDG3WNktJVR+OTqdP/OrBg2b+JXXIgIZ+Ppzp7gjaRK9C59fn3vcFhUqjtxiscE9lygTYP3EFxY9xTLUfEFRaw==",
      "cpu": [
        "arm"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "android"
      ]
    },
    "node_modules/@rollup/rollup-android-arm64": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-android-arm64/-/rollup-android-arm64-4.69.3.tgz",
      "integrity": "sha512-D5NgwE943sMSNRGoWFg9r2jPUG7EWk0/BYNgG3C/lIHAqY1M+GTA7EvQtCAJxKUv6gtb4lBOvx/0+8GS6yOIdA==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "android"
      ]
    },
    "node_modules/@rollup/rollup-android-x64": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-android-x64/-/rollup-android-x64-4.69.3.tgz",
      "integrity": "sha512-qT8AKzfYdZfAsoI/UFggqr1ghJfhW9GgGgDHTrYDviKvgGzqcteSjfaK0AwwJtbnbLu+FrMGF7RlGXfrZ1uFuA==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "android"
      ]
    },
    "node_modules/@rollup/rollup-darwin-arm64": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-darwin-arm64/-/rollup-darwin-arm64-4.69.3.tgz",
      "integrity": "sha512-UdQ9EDKcIyJEyQ7rKcxwfTVZt4SoM4o2NxTEWb6WFSK2SDEJKMEXjkEd6csGOfzKnr8xBUAtOLN7WnocRSjqdQ==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "darwin"
      ]
    },
    "node_modules/@rollup/rollup-darwin-x64": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-darwin-x64/-/rollup-darwin-x64-4.69.3.tgz",
      "integrity": "sha512-i1a4Erge+lLWo3sSlwX9LU/KK4CkaLZe7kvCc6Fc8NNKiW6mRcXcebRze9pPdGyfdA5SVcnl9pxekXK4O+Gbcw==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "darwin"
      ]
    },
    "node_modules/@rollup/rollup-freebsd-arm64": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-freebsd-arm64/-/rollup-freebsd-arm64-4.69.3.tgz",
      "integrity": "sha512-w30OkToJS0ed5UEqXBu61gg8/adzmcnvOc7qoZi+92FsOYtVmLlQGHeVqBn9GGiruk2aiDJpd1fMHwZhOhj8rw==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "freebsd"
      ]
    },
    "node_modules/@rollup/rollup-freebsd-x64": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-freebsd-x64/-/rollup-freebsd-x64-4.69.3.tgz",
      "integrity": "sha512-Ze4Bo4axd2xzxG72ltgQtOcRuY1zyw47Z8bye5gDwgehBglMA0AQwGy2dL1MZ4ZutjdImwVc8jbL/geawm3wjA==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "freebsd"
      ]
    },
    "node_modules/@rollup/rollup-linux-arm-gnueabihf": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-arm-gnueabihf/-/rollup-linux-arm-gnueabihf-4.69.3.tgz",
      "integrity": "sha512-hzMaEmx1VYvlfesicuLSI58962aaPvwK+J8Ksi1Qqy6GfM/Nsq8IDKYzw/Mg3DI5JlCwnuEcPj9ymzsAtk+sPA==",
      "cpu": [
        "arm"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-arm-musleabihf": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-arm-musleabihf/-/rollup-linux-arm-musleabihf-4.69.3.tgz",
      "integrity": "sha512-EZRv+RnscDTuXinvItllk8VNO81mdYjWlupt1QexTPOuSt9UDkRHH6C2ArJBiNyaHqxA/dDAuK3vWAFKLmMgAA==",
      "cpu": [
        "arm"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-arm64-gnu": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-arm64-gnu/-/rollup-linux-arm64-gnu-4.69.3.tgz",
      "integrity": "sha512-8TNXGRkMqZ7QIL3KvpL0MXGE1ueqWnm1I40CQijo6G/CCKzoMUOsMdVmfgjPGl/G22+FtQMb3+6Moc6obmZ5vQ==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-arm64-musl": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-arm64-musl/-/rollup-linux-arm64-musl-4.69.3.tgz",
      "integrity": "sha512-VWRKTMZq9N9EWxDRYgLAxE4Ory+O9ZO7+m0RjWlTjhtEF9V9ts/fnfgEjDisF2wYmmJA40c98HuREBlIT29S+w==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-loong64-gnu": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-loong64-gnu/-/rollup-linux-loong64-gnu-4.69.3.tgz",
      "integrity": "sha512-UNm9BN6OuckVOAYvsDT0JHGQF3Lt7gjcrZL5JzmR8JvzfMb4SGjUcWtBL+fkUjdwT81vsBvUyZMZCman6dwNxw==",
      "cpu": [
        "loong64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-loong64-musl": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-loong64-musl/-/rollup-linux-loong64-musl-4.69.3.tgz",
      "integrity": "sha512-8w6fC76ChAodM1ZAEdpNlIkV7jq+HDHpa1xawVfOdwFsgWVWQkKcYa36bFlo58PWxfinMEuMWnyyWl4Ro3mjZA==",
      "cpu": [
        "loong64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-ppc64-gnu": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-ppc64-gnu/-/rollup-linux-ppc64-gnu-4.69.3.tgz",
      "integrity": "sha512-5J/hPeDhQ8hZLRpmaNpzI5G4fT0qQQC47uj1dwCdJwd8/yk8v0aiZJ0V+Sw4HGiScgMBANKVZyrzedHqRCilIQ==",
      "cpu": [
        "ppc64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-ppc64-musl": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-ppc64-musl/-/rollup-linux-ppc64-musl-4.69.3.tgz",
      "integrity": "sha512-MBOWof2RZbbM2gTUagZsEwmIUAesxvB2zxnX3Af4M69NVdqDvGEXGkV8zYfXjLoJjiU7J1mzDHABmXhz5jMlZQ==",
      "cpu": [
        "ppc64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-riscv64-gnu": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-riscv64-gnu/-/rollup-linux-riscv64-gnu-4.69.3.tgz",
      "integrity": "sha512-pzpggub9hyhZ89uAcXORCg6loWFoQOoTFatNpcJuiCqRdQvQa1oK37eG+vnVdFbULAzIuRlMZu23l3433OZi1g==",
      "cpu": [
        "riscv64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-riscv64-musl": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-riscv64-musl/-/rollup-linux-riscv64-musl-4.69.3.tgz",
      "integrity": "sha512-kUlaRxOwQKcdLSo2CrHpTVFZaKrrEONZz6yDmX2UUgzSsIUvNPGlgGEQ6mxBwCYWzIrXWtu0nILkYIc+5dZWDA==",
      "cpu": [
        "riscv64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-s390x-gnu": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-s390x-gnu/-/rollup-linux-s390x-gnu-4.69.3.tgz",
      "integrity": "sha512-N/xL1PKN8D+CIX6/Mdnkr/T5FuZVzov5JbzQiGGaMlsVdPBi9If0qN8E91p3ex/JT9nCYKe9WNrKeml7xi87lg==",
      "cpu": [
        "s390x"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-x64-gnu": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-x64-gnu/-/rollup-linux-x64-gnu-4.69.3.tgz",
      "integrity": "sha512-uBpTadP1uQZZvVe+AV4dsTwNfs1H92Ra231OcHW2PVOYdW83PS899Wr3bXGbJO5erxWVfiZ70oPnhCPJ5utL3A==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-linux-x64-musl": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-linux-x64-musl/-/rollup-linux-x64-musl-4.69.3.tgz",
      "integrity": "sha512-4MWQvR0w9Ao4REGwJoFZxKKtU//Bd6vl0wIexJaG0EhxbrzMdIKotNkih+qJxlZjdJHf6/W3ETZ0CrEXeNTTcQ==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ]
    },
    "node_modules/@rollup/rollup-openbsd-x64": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-openbsd-x64/-/rollup-openbsd-x64-4.69.3.tgz",
      "integrity": "sha512-GC5b98fZgnb4MD0GSO/7XFVK7z2m/geaVS4CATdb7QA1VetuXhQJxTdlJblk4uriCmS9oexARH2fVbWR+FQOLA==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "openbsd"
      ]
    },
    "node_modules/@rollup/rollup-openharmony-arm64": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-openharmony-arm64/-/rollup-openharmony-arm64-4.69.3.tgz",
      "integrity": "sha512-jrsZxYM1Zyr0QXuHVHoRGC6tvqakkr96Vvy2eM8HYqxtmlWpjITW7pCEzDkg/X/IjLuUdyGJ693E4WJ5NcUXxQ==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "openharmony"
      ]
    },
    "node_modules/@rollup/rollup-win32-arm64-msvc": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-win32-arm64-msvc/-/rollup-win32-arm64-msvc-4.69.3.tgz",
      "integrity": "sha512-SnAwiYVNy5lfxVL7BQhtg3UbrAvAhSSonI342A5JbrznG6t8VvvkCDyLRXypQsRBvxIBVDrelpgR9yDIAlwS4w==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "win32"
      ]
    },
    "node_modules/@rollup/rollup-win32-ia32-msvc": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-win32-ia32-msvc/-/rollup-win32-ia32-msvc-4.69.3.tgz",
      "integrity": "sha512-85tt4vmTGSq04BsY0FKnYif4JHD2aR+MeoC1cUbdZkTvjOIYO3iHmPTpOf2nOympL6yZngvJjLmeoBzUsGUJmA==",
      "cpu": [
        "ia32"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "win32"
      ]
    },
    "node_modules/@rollup/rollup-win32-x64-gnu": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-win32-x64-gnu/-/rollup-win32-x64-gnu-4.69.3.tgz",
      "integrity": "sha512-IpRuzCYcIfSNxcqHertICkJ7JSHM74TeN5lGleOE1jGK9dPphyIB2EfFud/8oZRrt3CVd3z10UIRzLJQflnVcg==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "win32"
      ]
    },
    "node_modules/@rollup/rollup-win32-x64-msvc": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/@rollup/rollup-win32-x64-msvc/-/rollup-win32-x64-msvc-4.69.3.tgz",
      "integrity": "sha512-dyv+ETPjCDTn03T5ZAnk+OvB+4+yg1onKgTb7jjv9LQ8KEwcvUkZmIPtNTdreULsKX0Amaod6C2W1iSFseTiwQ==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "win32"
      ]
    },
    "node_modules/@standard-schema/spec": {
      "version": "1.1.0",
      "resolved": "https://registry.npmjs.org/@standard-schema/spec/-/spec-1.1.0.tgz",
      "integrity": "sha512-l2aFy5jALhniG5HgqrD6jXLi/rUWrKvqN/qJx6yoJsgKhblVd+iqqU4RCXavm/jPityDo5TCvKMnpjKnOriy0w==",
      "license": "MIT"
    },
    "node_modules/@types/babel__core": {
      "version": "7.20.5",
      "resolved": "https://registry.npmjs.org/@types/babel__core/-/babel__core-7.20.5.tgz",
      "integrity": "sha512-qoQprZvz5wQFJwMDqeseRXWv3rqMvhgpbXFfVyWhbx9X47POIA6i/+dXefEmZKoAgOaTdaIgNSMqMIU61yRyzA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/parser": "^7.20.7",
        "@babel/types": "^7.20.7",
        "@types/babel__generator": "*",
        "@types/babel__template": "*",
        "@types/babel__traverse": "*"
      }
    },
    "node_modules/@types/babel__generator": {
      "version": "7.27.0",
      "resolved": "https://registry.npmjs.org/@types/babel__generator/-/babel__generator-7.27.0.tgz",
      "integrity": "sha512-ufFd2Xi92OAVPYsy+P4n7/U7e68fex0+Ee8gSG9KX7eo084CWiQ4sdxktvdl0bOPupXtVJPY19zk6EwWqUQ8lg==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/types": "^7.0.0"
      }
    },
    "node_modules/@types/babel__template": {
      "version": "7.4.4",
      "resolved": "https://registry.npmjs.org/@types/babel__template/-/babel__template-7.4.4.tgz",
      "integrity": "sha512-h/NUaSyG5EyxBIp8YRxo4RMe2/qQgvyowRwVMzhYhBCONbW8PUsg4lkFMrhgZhUe5z3L3MiLDuvyJ/CaPa2A8A==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/parser": "^7.1.0",
        "@babel/types": "^7.0.0"
      }
    },
    "node_modules/@types/babel__traverse": {
      "version": "7.28.0",
      "resolved": "https://registry.npmjs.org/@types/babel__traverse/-/babel__traverse-7.28.0.tgz",
      "integrity": "sha512-8PvcXf70gTDZBgt9ptxJ8elBeBjcLOAcOtoO/mPJjtji1+CdGbHgm77om1GrsPxsiE+uXIpNSK64UYaIwQXd4Q==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/types": "^7.28.2"
      }
    },
    "node_modules/@types/chai": {
      "version": "5.2.3",
      "resolved": "https://registry.npmjs.org/@types/chai/-/chai-5.2.3.tgz",
      "integrity": "sha512-Mw558oeA9fFbv65/y4mHtXDs9bPnFMZAL/jxdPFUpOHHIXX91mcgEHbS5Lahr+pwZFR8A7GQleRWeI6cGFC2UA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@types/deep-eql": "*",
        "assertion-error": "^2.0.1"
      }
    },
    "node_modules/@types/deep-eql": {
      "version": "4.0.2",
      "resolved": "https://registry.npmjs.org/@types/deep-eql/-/deep-eql-4.0.2.tgz",
      "integrity": "sha512-c9h9dVVMigMPc4bwTvC5dxqtqJZwQPePsWjPlpSOnojbor6pGqdk541lfA7AqFQr5pB1BRdq0juY9db81BwyFw==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/@types/estree": {
      "version": "1.0.11",
      "resolved": "https://registry.npmjs.org/@types/estree/-/estree-1.0.11.tgz",
      "integrity": "sha512-YBdNe5JcjYR0sPhJW1QIeRCmI11YhYvaRuGCs9+WCeTTb+Yhb2BE2XMe5/wAqF10FK5g3+q1PDhQABfT7aX0gg==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/@types/node": {
      "version": "26.6.11",
      "resolved": "https://registry.npmjs.org/@types/node/-/node-26.6.11.tgz",
      "integrity": "sha512-uUyQ2XLEz+EXh34lmS3GhKrkqn/8FU7KUiKRpk347At2bmnMVWss45yz8b4FG/tUtmV1tV/+TVkITItPROyeeQ==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "undici-types": "~8.9.0"
      }
    },
    "node_modules/@types/react": {
      "version": "19.3.3",
      "resolved": "https://registry.npmjs.org/@types/react/-/react-19.3.3.tgz",
      "integrity": "sha512-K8uWpJc4teiuOPdiP1umjeA9rGMgVPiXuoL66fcS1QlwBT1WMqY8PORmub9FadopIs+RCW6siYEs7Lpq+vDlog==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "csstype": "^3.2.2"
      }
    },
    "node_modules/@types/react-dom": {
      "version": "19.3.0",
      "resolved": "https://registry.npmjs.org/@types/react-dom/-/react-dom-19.3.0.tgz",
      "integrity": "sha512-ZI7bU42mZXXKHn/qNLEw2IrbiINU7X5+vfgdixBHkCNpYWXjKgfQ/P+uyGb5CjOLB9UcnTeg3rylQtV2hym44Q==",
      "dev": true,
      "license": "MIT",
      "peerDependencies": {
        "@types/react": "^19.3.0"
      }
    },
    "node_modules/@vercel/oidc": {
      "version": "3.2.0",
      "resolved": "https://registry.npmjs.org/@vercel/oidc/-/oidc-3.2.0.tgz",
      "integrity": "sha512-UycprH3T6n3jH0k44NHMa7pnFHGu/N05MjojYr+Mc6I7obkoLIJujSWwin1pCvdy/eOxrI/l3uDLQsmcrOb4ug==",
      "license": "Apache-2.0",
      "engines": {
        "node": ">= 20"
      }
    },
    "node_modules/@vitejs/plugin-react": {
      "version": "4.7.0",
      "resolved": "https://registry.npmjs.org/@vitejs/plugin-react/-/plugin-react-4.7.0.tgz",
      "integrity": "sha512-gUu9hwfWvvEDBBmgtAowQCojwZmJ5mcLn3aufeCsitijs3+f2NsrPtlAWIR6OPiqljl96GVCUbLe0HyqIpVaoA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@babel/core": "^7.28.0",
        "@babel/plugin-transform-react-jsx-self": "^7.27.1",
        "@babel/plugin-transform-react-jsx-source": "^7.27.1",
        "@rolldown/pluginutils": "1.0.0-beta.27",
        "@types/babel__core": "^7.20.5",
        "react-refresh": "^0.17.0"
      },
      "engines": {
        "node": "^14.18.0 || >=16.0.0"
      },
      "peerDependencies": {
        "vite": "^4.2.0 || ^5.0.0 || ^6.0.0 || ^7.0.0"
      }
    },
    "node_modules/@vitest/mocker": {
      "version": "5.1.2",
      "resolved": "https://registry.npmjs.org/@vitest/mocker/-/mocker-5.1.2.tgz",
      "integrity": "sha512-UGc97wUIy0Ji2+9GxzHEJiOhiwkaukgE7VYcUNnjpX3sWnwQ8XogmNXX4WyOukxYgKb8Nh2XFa7KId0ZjpmVhQ==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@jridgewell/trace-mapping": "0.3.31",
        "@vitest/spy": "5.1.2",
        "estree-walker": "^3.0.3",
        "magic-string": "^1.4.5"
      },
      "funding": {
        "url": "https://opencollective.com/vitest"
      },
      "peerDependencies": {
        "msw": "^2.4.9 || ^3.0.0",
        "vite": "^6.0.0 || ^7.0.0 || ^8.0.0"
      },
      "peerDependenciesMeta": {
        "msw": {
          "optional": true
        },
        "vite": {
          "optional": true
        }
      }
    },
    "node_modules/@vitest/spy": {
      "version": "5.1.2",
      "resolved": "https://registry.npmjs.org/@vitest/spy/-/spy-5.1.2.tgz",
      "integrity": "sha512-PQl0/3+p9GaY71+MHywN6oyHfLhVDD5kcbm7oNRldA2F0ExMU3S8RQdnpteJ9gFAdK5P6KCgE6LqCpUgy57KzA==",
      "dev": true,
      "license": "MIT",
      "funding": {
        "url": "https://opencollective.com/vitest"
      }
    },
    "node_modules/@workflow/serde": {
      "version": "4.1.0",
      "resolved": "https://registry.npmjs.org/@workflow/serde/-/serde-4.1.0.tgz",
      "integrity": "sha512-pav4F2BoirECWR7Nf1TKt+2eETcBj7jj4cBefQ8VXQCA6NPkaKeLfj/zMgi+3zYV5ZIBT4GuUiphsj0/b9hPQQ==",
      "license": "Apache-2.0"
    },
    "node_modules/ai": {
      "version": "7.1.0",
      "resolved": "https://registry.npmjs.org/ai/-/ai-7.1.0.tgz",
      "integrity": "sha512-eOTxGkv0zsvqbuBLIcK7kLSuVGo/adt2mLvI+H/TJD6kp0yGpKEeoK3X+Nx5CJZ149VXJ9eUO8kxgbOQsJrhGQ==",
      "license": "Apache-2.0",
      "dependencies": {
        "@ai-sdk/gateway": "4.0.162",
        "@ai-sdk/provider": "4.0.40",
        "@ai-sdk/provider-utils": "5.0.88"
      },
      "engines": {
        "node": ">=22"
      },
      "peerDependencies": {
        "zod": "^3.25.76 || ^4.1.8"
      }
    },
    "node_modules/assertion-error": {
      "version": "2.0.1",
      "resolved": "https://registry.npmjs.org/assertion-error/-/assertion-error-2.0.1.tgz",
      "integrity": "sha512-Izi8RQcffqCeNVgFigKli1ssklIbpHnCYc6AknXGYoB6grJqyeby7jv12JUQgmTAnIDnbck1uxksT4dzN3PWBA==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=12"
      }
    },
    "node_modules/baseline-browser-mapping": {
      "version": "2.11.42",
      "resolved": "https://registry.npmjs.org/baseline-browser-mapping/-/baseline-browser-mapping-2.11.42.tgz",
      "integrity": "sha512-zZavzWoNo65+3gcv5AQetEgQ86Rbsge3QPe3wjQFjl1D4/mYzqreOR6DkE0SMMBqYr95w0mLi+69+V0SSeOStQ==",
      "dev": true,
      "license": "Apache-2.0",
      "bin": {
        "baseline-browser-mapping": "dist/cli.cjs"
      },
      "engines": {
        "node": ">=6.0.0"
      }
    },
    "node_modules/browserslist": {
      "version": "4.29.6",
      "resolved": "https://registry.npmjs.org/browserslist/-/browserslist-4.29.6.tgz",
      "integrity": "sha512-CmVVIQ3RVc5HxYEc9X84GvxK/C8C1wH8TlKAiO7uTxF8PDwt7r8t9Qk3J9NkMOVzX5O/HbLv3yzxZg9HPrnI9w==",
      "dev": true,
      "funding": [
        {
          "type": "opencollective",
          "url": "https://opencollective.com/browserslist"
        },
        {
          "type": "tidelift",
          "url": "https://tidelift.com/funding/github/npm/browserslist"
        },
        {
          "type": "github",
          "url": "https://github.com/sponsors/ai"
        }
      ],
      "license": "MIT",
      "dependencies": {
        "baseline-browser-mapping": "^2.11.37",
        "caniuse-lite": "^1.0.30001826",
        "electron-to-chromium": "^1.5.486",
        "node-releases": "^2.0.64",
        "update-browserslist-db": "^1.4.0"
      },
      "bin": {
        "browserslist": "cli.js"
      },
      "engines": {
        "node": "^6 || ^7 || ^8 || ^9 || ^10 || ^11 || ^12 || >=13.7"
      }
    },
    "node_modules/caniuse-lite": {
      "version": "1.0.30001830",
      "resolved": "https://registry.npmjs.org/caniuse-lite/-/caniuse-lite-1.0.30001830.tgz",
      "integrity": "sha512-0TFl6VuW52V0JxUPXnqjNNxZ9I8bAH9to34KYZZBUWe/5yD+YBWda/mBXxlwnLLHm5LSoGyyo2KeuNheSJXywA==",
      "dev": true,
      "funding": [
        {
          "type": "opencollective",
          "url": "https://opencollective.com/browserslist"
        },
        {
          "type": "tidelift",
          "url": "https://tidelift.com/funding/github/npm/caniuse-lite"
        },
        {
          "type": "github",
          "url": "https://github.com/sponsors/ai"
        }
      ],
      "license": "CC-BY-4.0"
    },
    "node_modules/chai": {
      "version": "6.3.0",
      "resolved": "https://registry.npmjs.org/chai/-/chai-6.3.0.tgz",
      "integrity": "sha512-XWAtwJ6OHO+tj0EKCs0Y2UamnyOxseZWltU4x2U2wh8g4AigdjwvtUjvLP2tqkA/avxHEtzxNaqGq/YGNwckKg==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/convert-source-map": {
      "version": "2.0.0",
      "resolved": "https://registry.npmjs.org/convert-source-map/-/convert-source-map-2.0.0.tgz",
      "integrity": "sha512-Kvp459HrV2FEJ1CAsi1Ku+MY3kasH19TFykTz2xWmMeq6bk2NU3XXvfJ+Q61m0xktWwt+1HSYf3JZsTms3aRJg==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/csstype": {
      "version": "3.2.4",
      "resolved": "https://registry.npmjs.org/csstype/-/csstype-3.2.4.tgz",
      "integrity": "sha512-PoKaoPzQapnEoqUSnHx1u6W6ku8CVEgKsnpmmzU3m1nwkidpPBQ8V/Zq2+bWNrsOKoKLwTGdbx6xF7BXP1zLVQ==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/debug": {
      "version": "4.4.3",
      "resolved": "https://registry.npmjs.org/debug/-/debug-4.4.3.tgz",
      "integrity": "sha512-RGwwWnwQvkVfavKVt22FGLw+xYSdzARwm0ru6DhTVA3umU5hZc28V3kO4stgYryrTlLpuvgI9GiijltAjNbcqA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "ms": "^2.1.3"
      },
      "engines": {
        "node": ">=6.0"
      },
      "peerDependenciesMeta": {
        "supports-color": {
          "optional": true
        }
      }
    },
    "node_modules/electron-to-chromium": {
      "version": "1.5.501",
      "resolved": "https://registry.npmjs.org/electron-to-chromium/-/electron-to-chromium-1.5.501.tgz",
      "integrity": "sha512-UVcdnFm1UW3UZBBL/Nsi7mLqdxGqUbzW0rO0WsdEqwJr4vnFWrs93MBig2neS0TnQ5MUCwg3y91FhM/+oZE4hg==",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/es-module-lexer": {
      "version": "2.3.2",
      "resolved": "https://registry.npmjs.org/es-module-lexer/-/es-module-lexer-2.3.2.tgz",
      "integrity": "sha512-poHGpORABojJJucnV9KbOavETW8lBVnphkW77ER5/BQ5Fz7oXSoCNek7IH3vR5nRjdsEz926ibFYX8KtLQmdyw==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/esbuild": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/esbuild/-/esbuild-0.28.2.tgz",
      "integrity": "sha512-HKVLS8dvII+xoKW9kmqxbRKrnWEXfJJr/FZhhJmiqIB0e053QNYFqOBouTMO/k5sID4MvCiUCvv8b9M4h32wIA==",
      "dev": true,
      "hasInstallScript": true,
      "license": "MIT",
      "bin": {
        "esbuild": "bin/esbuild"
      },
      "engines": {
        "node": ">=18"
      },
      "optionalDependencies": {
        "@esbuild/aix-ppc64": "0.28.2",
        "@esbuild/android-arm": "0.28.2",
        "@esbuild/android-arm64": "0.28.2",
        "@esbuild/android-x64": "0.28.2",
        "@esbuild/darwin-arm64": "0.28.2",
        "@esbuild/darwin-x64": "0.28.2",
        "@esbuild/freebsd-arm64": "0.28.2",
        "@esbuild/freebsd-x64": "0.28.2",
        "@esbuild/linux-arm": "0.28.2",
        "@esbuild/linux-arm64": "0.28.2",
        "@esbuild/linux-ia32": "0.28.2",
        "@esbuild/linux-loong64": "0.28.2",
        "@esbuild/linux-mips64el": "0.28.2",
        "@esbuild/linux-ppc64": "0.28.2",
        "@esbuild/linux-riscv64": "0.28.2",
        "@esbuild/linux-s390x": "0.28.2",
        "@esbuild/linux-x64": "0.28.2",
        "@esbuild/netbsd-arm64": "0.28.2",
        "@esbuild/netbsd-x64": "0.28.2",
        "@esbuild/openbsd-arm64": "0.28.2",
        "@esbuild/openbsd-x64": "0.28.2",
        "@esbuild/openharmony-arm64": "0.28.2",
        "@esbuild/sunos-x64": "0.28.2",
        "@esbuild/win32-arm64": "0.28.2",
        "@esbuild/win32-ia32": "0.28.2",
        "@esbuild/win32-x64": "0.28.2"
      }
    },
    "node_modules/escalade": {
      "version": "3.2.0",
      "resolved": "https://registry.npmjs.org/escalade/-/escalade-3.2.0.tgz",
      "integrity": "sha512-WUj2qlxaQtO4g6Pq5c29GTcWGDyd8itL8zTlipgECz3JesAiiOKotd8JU6otB3PACgG6xkJUyVhboMS+bje/jA==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=6"
      }
    },
    "node_modules/estree-walker": {
      "version": "3.0.3",
      "resolved": "https://registry.npmjs.org/estree-walker/-/estree-walker-3.0.3.tgz",
      "integrity": "sha512-7RUKfXgSMMkzt6ZuXmqapOurLGPPfgj6l9uRZ7lRGolvk0y2yocc35LdcxKC5PQZdn2DMqioAQ2NoWcrTKmm6g==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@types/estree": "^1.0.0"
      }
    },
    "node_modules/eventsource-parser": {
      "version": "3.1.1",
      "resolved": "https://registry.npmjs.org/eventsource-parser/-/eventsource-parser-3.1.1.tgz",
      "integrity": "sha512-EKN1vKAMcZ8MlYMpaNuxN6R9yakzH6uajHcHVTqWJzvu5pWw9DyhbP35HH8MVBQ+dZjAfDxk+A8NiR9KWaXiyQ==",
      "license": "MIT",
      "engines": {
        "node": ">=18.0.0"
      }
    },
    "node_modules/expect-type": {
      "version": "1.4.0",
      "resolved": "https://registry.npmjs.org/expect-type/-/expect-type-1.4.0.tgz",
      "integrity": "sha512-KfYbmpRm0VbLjEvVa9yGwCi9GI34xvi7A/HXYWQO65CSD2u3MczUJSuwXKFIxlGsgBQizV9q5J9NHj4VG0n+pA==",
      "dev": true,
      "license": "Apache-2.0",
      "engines": {
        "node": ">=12.0.0"
      }
    },
    "node_modules/fdir": {
      "version": "6.5.0",
      "resolved": "https://registry.npmjs.org/fdir/-/fdir-6.5.0.tgz",
      "integrity": "sha512-tIbYtZbucOs0BRGqPJkshJUYdL+SDH7dVM8gjy+ERp3WAUjLEFJE+02kanyHtwjWOnwrKYBiwAmM0p4kLJAnXg==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=12.0.0"
      },
      "peerDependencies": {
        "picomatch": "^3 || ^4"
      },
      "peerDependenciesMeta": {
        "picomatch": {
          "optional": true
        }
      }
    },
    "node_modules/fsevents": {
      "version": "2.3.3",
      "resolved": "https://registry.npmjs.org/fsevents/-/fsevents-2.3.3.tgz",
      "integrity": "sha512-5xoDfX+fL7faATnagmWPpbFtwh/R77WmMMqqHGS65C3vvB0YHrgF+B1YmZ3441tMj5n63k0212XNoJwzlhffQw==",
      "dev": true,
      "hasInstallScript": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "darwin"
      ],
      "engines": {
        "node": "^8.16.0 || ^10.6.0 || >=11.0.0"
      }
    },
    "node_modules/gensync": {
      "version": "1.0.0-beta.2",
      "resolved": "https://registry.npmjs.org/gensync/-/gensync-1.0.0-beta.2.tgz",
      "integrity": "sha512-3hN7NaskYvMDLQY55gnW3NQ+mesEAepTqlg+VEbj7zzqEMBVNhzcGYYeqFo/TlYz6eQiFcp1HcsCZO+nGgS8zg==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=6.9.0"
      }
    },
    "node_modules/js-tokens": {
      "version": "4.0.0",
      "resolved": "https://registry.npmjs.org/js-tokens/-/js-tokens-4.0.0.tgz",
      "integrity": "sha512-RdJUflcE3cUzKiMqQgsCu06FPu9UdIJO0beYbPhHN4k6apgJtifcoCtT9bcxOpYBtpD2kCM6Sbzg4CausW/PKQ==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/jsesc": {
      "version": "3.1.0",
      "resolved": "https://registry.npmjs.org/jsesc/-/jsesc-3.1.0.tgz",
      "integrity": "sha512-/sM3dO2FOzXjKQhJuo0Q173wf2KOo8t4I8vHy6lF9poUp7bKT0/NHE8fPX23PwfhnykfqnC2xRxOnVw5XuGIaA==",
      "dev": true,
      "license": "MIT",
      "bin": {
        "jsesc": "bin/jsesc"
      },
      "engines": {
        "node": ">=6"
      }
    },
    "node_modules/json-schema": {
      "version": "0.4.0",
      "resolved": "https://registry.npmjs.org/json-schema/-/json-schema-0.4.0.tgz",
      "integrity": "sha512-es94M3nTIfsEPisRafak+HDLfHXnKBhV3vU5eqPcS3flIWqcxJWgXHXiey3YrpaNsanY5ei1VoYEbOzijuq9BA==",
      "license": "(AFL-2.1 OR BSD-3-Clause)"
    },
    "node_modules/json5": {
      "version": "2.2.3",
      "resolved": "https://registry.npmjs.org/json5/-/json5-2.2.3.tgz",
      "integrity": "sha512-XmOWe7eyHYH14cLdVPoyg+GOH3rYX++KpzrylJwSW98t3Nk+U8XOl8FWKOgwtzdb8lXGf6zYwDUzeHMWfxasyg==",
      "dev": true,
      "license": "MIT",
      "bin": {
        "json5": "lib/cli.js"
      },
      "engines": {
        "node": ">=6"
      }
    },
    "node_modules/lru-cache": {
      "version": "5.1.1",
      "resolved": "https://registry.npmjs.org/lru-cache/-/lru-cache-5.1.1.tgz",
      "integrity": "sha512-KpNARQA3Iwv+jTA0utUVVbrh+Jlrr1Fv0e56GGzAFOXN7dk/FviaDW8LHmK52DlcH4WP2n6gI8vN1aesBFgo9w==",
      "dev": true,
      "license": "ISC",
      "dependencies": {
        "yallist": "^3.0.2"
      }
    },
    "node_modules/magic-string": {
      "version": "1.4.5",
      "resolved": "https://registry.npmjs.org/magic-string/-/magic-string-1.4.5.tgz",
      "integrity": "sha512-oLLC2+YvQUfAa+vxoufE/yc1icb87M9iXIRqAoR/2EhE/8cb3SF/+Gi0c2By1B+5Vz2e2vQtUvHiu1+63Znh+w==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@jridgewell/sourcemap-codec": "^1.6.0"
      }
    },
    "node_modules/ms": {
      "version": "2.1.3",
      "resolved": "https://registry.npmjs.org/ms/-/ms-2.1.3.tgz",
      "integrity": "sha512-6FlzubTLZG3J2a/NVCAleEhjzq5oxgHyaCU9yYXvcLsvoVaHJq/s5xXI6/XXP6tz7R9xAOtHnSO/tXtF3WRTlA==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/nanoid": {
      "version": "3.3.20",
      "resolved": "https://registry.npmjs.org/nanoid/-/nanoid-3.3.20.tgz",
      "integrity": "sha512-uKdg2G3GNCKQn9byYOpxbGqrT2fGO5KRt5J/8b3pok8rT6qxGWF6hxMyJiEYtAf+FVyYuD9hRaDqX5uPFYJ4ZQ==",
      "dev": true,
      "funding": [
        {
          "type": "github",
          "url": "https://github.com/sponsors/ai"
        }
      ],
      "license": "MIT",
      "bin": {
        "nanoid": "bin/nanoid.cjs"
      },
      "engines": {
        "node": "^10 || ^12 || ^13.7 || ^14 || >=15.0.1"
      }
    },
    "node_modules/node-releases": {
      "version": "2.0.67",
      "resolved": "https://registry.npmjs.org/node-releases/-/node-releases-2.0.67.tgz",
      "integrity": "sha512-qgSZT38oj+YV4qyFmdPQEGRFQRP1l8a0wccOECrcrdGl9KldZlCXrEz7uOviThiOWR1KyqiQYeLrf7M9xRi1bg==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/obug": {
      "version": "3.0.0",
      "resolved": "https://registry.npmjs.org/obug/-/obug-3.0.0.tgz",
      "integrity": "sha512-5vvB5+W7ePv+p3uqxi+RcW1XAzLW0/hxt3/4X4Lc4qHudzOhmBiBwOY6DRob4WnanAEGvNcLjF+KNOufrUoEQw==",
      "dev": true,
      "funding": [
        "https://github.com/sponsors/sxzz",
        "https://opencollective.com/debug"
      ],
      "license": "MIT",
      "engines": {
        "node": ">=12.20.0"
      }
    },
    "node_modules/openai": {
      "version": "7.69.0",
      "resolved": "https://registry.npmjs.org/openai/-/openai-7.69.0.tgz",
      "integrity": "sha512-zFuA6A69+xt/V+y2GKjDjT8hIX4Rtlem+uWvVoQQnbaUwOpWqh8dVwzF+P15ca4uG7mo73jCiSMkWEx1c2lYsg==",
      "license": "Apache-2.0",
      "engines": {
        "node": ">=22.0.0"
      },
      "peerDependencies": {
        "@aws-sdk/credential-provider-node": ">=3.972.0 <4",
        "@smithy/hash-node": ">=4.3.0 <5",
        "@smithy/signature-v4": ">=5.4.0 <6",
        "google-auth-library": ">=9.15.1 <12",
        "undici": ">=5 <9",
        "ws": "^8.21.0",
        "zod": "^3.25 || ^4.0"
      },
      "peerDependenciesMeta": {
        "@aws-sdk/credential-provider-node": {
          "optional": true
        },
        "@smithy/hash-node": {
          "optional": true
        },
        "@smithy/signature-v4": {
          "optional": true
        },
        "google-auth-library": {
          "optional": true
        },
        "undici": {
          "optional": true
        },
        "ws": {
          "optional": true
        },
        "zod": {
          "optional": true
        }
      }
    },
    "node_modules/picocolors": {
      "version": "1.1.1",
      "resolved": "https://registry.npmjs.org/picocolors/-/picocolors-1.1.1.tgz",
      "integrity": "sha512-xceH2snhtb5M9liqDsmEw56le376mTZkEX/jEb/RxNFyegNul7eNslCXP9FDj/Lcu0X8KEyMceP2ntpaHrDEVA==",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/picomatch": {
      "version": "4.0.7",
      "resolved": "https://registry.npmjs.org/picomatch/-/picomatch-4.0.7.tgz",
      "integrity": "sha512-qcJu88Q2IWqJsDD529JKMdwGm/dvInW4HvQnRwiH9JtihJvzGOscDtHE3x1pBKeUOTysQ8kVmLnJ2kJu7yhcGA==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=12"
      },
      "funding": {
        "url": "https://github.com/sponsors/jonschlinkert"
      }
    },
    "node_modules/playwright": {
      "version": "1.65.2",
      "resolved": "https://registry.npmjs.org/playwright/-/playwright-1.65.2.tgz",
      "integrity": "sha512-Bfg9lfUnqknFzjWrvz2GMckl656TWYwDHiR+T8MQK1V+Sp1D+ODuxpcsnMQ31BYH+LBiKs6kXRMInesqO8F41w==",
      "dev": true,
      "license": "Apache-2.0",
      "dependencies": {
        "playwright-core": "1.65.2"
      },
      "bin": {
        "playwright": "cli.js"
      },
      "engines": {
        "node": ">=20"
      }
    },
    "node_modules/playwright-core": {
      "version": "1.65.2",
      "resolved": "https://registry.npmjs.org/playwright-core/-/playwright-core-1.65.2.tgz",
      "integrity": "sha512-aHu9F46Mx5ha9iiB+VLZMUUtex3PBw4am9MHptc0IXaJhz++6YXsH96eEyThwCwMkIUiB8TdZcwXqnb3xKDzmA==",
      "dev": true,
      "license": "Apache-2.0",
      "bin": {
        "playwright-core": "cli.js"
      },
      "engines": {
        "node": ">=20"
      }
    },
    "node_modules/postcss": {
      "version": "8.5.34",
      "resolved": "https://registry.npmjs.org/postcss/-/postcss-8.5.34.tgz",
      "integrity": "sha512-P1Qzj0XXZjMda74C7qiVnBG90UKNbyNUAOeQRBW8X63RsIMV57gevRqjnkELdwtZ/S2/uQFksJhmwuN8xShLPw==",
      "dev": true,
      "funding": [
        {
          "type": "opencollective",
          "url": "https://opencollective.com/postcss/"
        },
        {
          "type": "tidelift",
          "url": "https://tidelift.com/funding/github/npm/postcss"
        },
        {
          "type": "github",
          "url": "https://github.com/sponsors/ai"
        }
      ],
      "license": "MIT",
      "dependencies": {
        "nanoid": "^3.3.20",
        "picocolors": "^1.1.1",
        "source-map-js": "^1.2.4"
      },
      "engines": {
        "node": "^10 || ^12 || >=14"
      }
    },
    "node_modules/react": {
      "version": "19.3.1",
      "resolved": "https://registry.npmjs.org/react/-/react-19.3.1.tgz",
      "integrity": "sha512-QNhWdt7nrgVWWQG58QuGsAR3jv3Hbe4mb4vz7w2csnHavciZJgda1CPNaldF6eVxv90ud3jUXpKlHL69gO38yw==",
      "license": "MIT",
      "engines": {
        "node": ">=0.10.0"
      }
    },
    "node_modules/react-dom": {
      "version": "19.3.1",
      "resolved": "https://registry.npmjs.org/react-dom/-/react-dom-19.3.1.tgz",
      "integrity": "sha512-Y0bARz53lhEC1NMCASs0/j+faB/zqt3R8hpvg1e8+61ZVJ4UL0UdC4cBbXfZMcIuhrfgeILTLe+ZeBCavQPtKQ==",
      "license": "MIT",
      "dependencies": {
        "scheduler": "^0.28.0"
      },
      "peerDependencies": {
        "react": "^19.3.1"
      }
    },
    "node_modules/react-refresh": {
      "version": "0.17.0",
      "resolved": "https://registry.npmjs.org/react-refresh/-/react-refresh-0.17.0.tgz",
      "integrity": "sha512-z6F7K9bV85EfseRCp2bzrpyQ0Gkw1uLoCel9XBVWPg/TjRj94SkJzUTGfOa4bs7iJvBWtQG0Wq7wnI0syw3EBQ==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=0.10.0"
      }
    },
    "node_modules/rollup": {
      "version": "4.69.3",
      "resolved": "https://registry.npmjs.org/rollup/-/rollup-4.69.3.tgz",
      "integrity": "sha512-IvHhlznYBMqePMsPb0Z5QLJIweHo4L6gQb5XC1cfmRDMNLfnx3bCLzcepRQFjVi5jXer4areo5CjcqSvab5ftA==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@types/estree": "^1.0.10"
      },
      "bin": {
        "rollup": "dist/bin/rollup"
      },
      "engines": {
        "node": ">=18.0.0",
        "npm": ">=8.0.0"
      },
      "optionalDependencies": {
        "@rollup/rollup-android-arm-eabi": "4.69.3",
        "@rollup/rollup-android-arm64": "4.69.3",
        "@rollup/rollup-android-x64": "4.69.3",
        "@rollup/rollup-darwin-arm64": "4.69.3",
        "@rollup/rollup-darwin-x64": "4.69.3",
        "@rollup/rollup-freebsd-arm64": "4.69.3",
        "@rollup/rollup-freebsd-x64": "4.69.3",
        "@rollup/rollup-linux-arm-gnueabihf": "4.69.3",
        "@rollup/rollup-linux-arm-musleabihf": "4.69.3",
        "@rollup/rollup-linux-arm64-gnu": "4.69.3",
        "@rollup/rollup-linux-arm64-musl": "4.69.3",
        "@rollup/rollup-linux-loong64-gnu": "4.69.3",
        "@rollup/rollup-linux-loong64-musl": "4.69.3",
        "@rollup/rollup-linux-ppc64-gnu": "4.69.3",
        "@rollup/rollup-linux-ppc64-musl": "4.69.3",
        "@rollup/rollup-linux-riscv64-gnu": "4.69.3",
        "@rollup/rollup-linux-riscv64-musl": "4.69.3",
        "@rollup/rollup-linux-s390x-gnu": "4.69.3",
        "@rollup/rollup-linux-x64-gnu": "4.69.3",
        "@rollup/rollup-linux-x64-musl": "4.69.3",
        "@rollup/rollup-openbsd-x64": "4.69.3",
        "@rollup/rollup-openharmony-arm64": "4.69.3",
        "@rollup/rollup-win32-arm64-msvc": "4.69.3",
        "@rollup/rollup-win32-ia32-msvc": "4.69.3",
        "@rollup/rollup-win32-x64-gnu": "4.69.3",
        "@rollup/rollup-win32-x64-msvc": "4.69.3",
        "fsevents": "~2.3.2"
      }
    },
    "node_modules/scheduler": {
      "version": "0.28.0",
      "resolved": "https://registry.npmjs.org/scheduler/-/scheduler-0.28.0.tgz",
      "integrity": "sha512-juorfCmIkIw8tT+p5BXSm6PJjQF/ycEYmKyzURCIt/RaZIhL+PulbQ9Yu2z1HdOJDdqDTlxA1+xKBmHXJsczAw==",
      "license": "MIT"
    },
    "node_modules/semver": {
      "version": "6.3.2",
      "resolved": "https://registry.npmjs.org/semver/-/semver-6.3.2.tgz",
      "integrity": "sha512-GYrCADwpu6yV5OAvchkQ27Z5wwMxWAEMg5NNWjyHh/5DboFFqbdbvYNIvZouQpxXyeMPoTOh0vdPYKlf0ZswdQ==",
      "dev": true,
      "license": "ISC",
      "bin": {
        "semver": "bin/semver.js"
      }
    },
    "node_modules/source-map-js": {
      "version": "1.3.0",
      "resolved": "https://registry.npmjs.org/source-map-js/-/source-map-js-1.3.0.tgz",
      "integrity": "sha512-pdUVfIWcK0kCgK831ibqkZDcL7I9zljjOu0TQFnA+fiQ6y1CYqYB7RkTOHHO45FGMg5P/Mvk/+4ToQ7gAYAL5Q==",
      "dev": true,
      "license": "BSD-3-Clause",
      "engines": {
        "node": ">=6.0.0"
      }
    },
    "node_modules/std-env": {
      "version": "4.3.0",
      "resolved": "https://registry.npmjs.org/std-env/-/std-env-4.3.0.tgz",
      "integrity": "sha512-OtU/EgQ1kIm5KwqQpBC6ZEMXrZRui11w8zgfTWp8cdO9B8OaPsbA8bTHO2P+HNo1VlUTGMVBwPhydu6poeXiag==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/tinybench": {
      "version": "6.2.5",
      "resolved": "https://registry.npmjs.org/tinybench/-/tinybench-6.2.5.tgz",
      "integrity": "sha512-b/8GRMdnY4cqkfCLyaFpTGIv1qwfi3oT0mWaepwT++6Z/ZrYehNfZZ2JDKVLKGhNoEkS3IIB1ELtCT0XS5DtOA==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=20.0.0"
      }
    },
    "node_modules/tinyexec": {
      "version": "1.4.0",
      "resolved": "https://registry.npmjs.org/tinyexec/-/tinyexec-1.4.0.tgz",
      "integrity": "sha512-PV6lIcJQh57aFeJDwx16JNHmgFRh5xguzallrDW1qe8nAghYgr5MKz2K5k7wEyV/ygZhdnIAP8+HZSarHPBCsg==",
      "dev": true,
      "license": "MIT",
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/tinyglobby": {
      "version": "0.2.17",
      "resolved": "https://registry.npmjs.org/tinyglobby/-/tinyglobby-0.2.17.tgz",
      "integrity": "sha512-wXR/dYpcqKmfWpEdZjiKJOwCNFndD0DMnrW/cYjVGttEkBfVgcLFHoNrlj47mjOVic9yyNu65alsgF4NQyTa2g==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "fdir": "^6.5.0",
        "picomatch": "^4.0.4"
      },
      "engines": {
        "node": ">=12.0.0"
      },
      "funding": {
        "url": "https://github.com/sponsors/SuperchupuDev"
      }
    },
    "node_modules/typescript": {
      "version": "5.9.3",
      "resolved": "https://registry.npmjs.org/typescript/-/typescript-5.9.3.tgz",
      "integrity": "sha512-jl1vZzPDinLr9eUt3J/t7V6FgNEw9QjvBPdysz9KfQDD41fQrC2Y4vKQdiaUpFT4bXlb1RHhLpp8wtm6M5TgSw==",
      "dev": true,
      "license": "Apache-2.0",
      "bin": {
        "tsc": "bin/tsc",
        "tsserver": "bin/tsserver"
      },
      "engines": {
        "node": ">=14.17"
      }
    },
    "node_modules/undici-types": {
      "version": "8.9.0",
      "resolved": "https://registry.npmjs.org/undici-types/-/undici-types-8.9.0.tgz",
      "integrity": "sha512-KTDyRTYX8sWmKXAikPHHSyc63CRPETMctyjKFupcC6OBLXT3xsN0e9aF7m+mIXutFWpUXuedtowG7iLOzp0kQg==",
      "dev": true,
      "license": "MIT"
    },
    "node_modules/update-browserslist-db": {
      "version": "1.4.0",
      "resolved": "https://registry.npmjs.org/update-browserslist-db/-/update-browserslist-db-1.4.0.tgz",
      "integrity": "sha512-WPJuOnjI9FWDct4fB+ej4Mz8opLaw5CDcZ2t44tFZ0vIQVYWzBhWR3mkixuUj/A7+vY4V9+ApOZ2YYLwdgq46w==",
      "dev": true,
      "funding": [
        {
          "type": "opencollective",
          "url": "https://opencollective.com/browserslist"
        },
        {
          "type": "tidelift",
          "url": "https://tidelift.com/funding/github/npm/browserslist"
        },
        {
          "type": "github",
          "url": "https://github.com/sponsors/ai"
        }
      ],
      "license": "MIT",
      "dependencies": {
        "escalade": "^3.2.0",
        "picocolors": "^1.1.1"
      },
      "bin": {
        "update-browserslist-db": "cli.js"
      },
      "peerDependencies": {
        "browserslist": ">= 4.21.0"
      }
    },
    "node_modules/vite": {
      "version": "7.3.8",
      "resolved": "https://registry.npmjs.org/vite/-/vite-7.3.8.tgz",
      "integrity": "sha512-3tTi78MAKhVk9h+YZVXMQ8POmneJuE97QUPAWtJghHzhH7BAyiqQOC2KZh1DWOsu/USB2cRXhznPByaabvYXfw==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "esbuild": "^0.27.0 || ^0.28.0",
        "fdir": "^6.5.0",
        "picomatch": "^4.0.3",
        "postcss": "^8.5.6",
        "rollup": "^4.43.0",
        "tinyglobby": "^0.2.15"
      },
      "bin": {
        "vite": "bin/vite.js"
      },
      "engines": {
        "node": "^20.19.0 || >=22.12.0"
      },
      "funding": {
        "url": "https://github.com/vitejs/vite?sponsor=1"
      },
      "optionalDependencies": {
        "fsevents": "~2.3.3"
      },
      "peerDependencies": {
        "@types/node": "^20.19.0 || >=22.12.0",
        "jiti": ">=1.21.0",
        "less": "^4.0.0",
        "lightningcss": "^1.21.0",
        "sass": "^1.70.0",
        "sass-embedded": "^1.70.0",
        "stylus": ">=0.54.8",
        "sugarss": "^5.0.0",
        "terser": "^5.16.0",
        "tsx": "^4.8.1",
        "yaml": "^2.4.2"
      },
      "peerDependenciesMeta": {
        "@types/node": {
          "optional": true
        },
        "jiti": {
          "optional": true
        },
        "less": {
          "optional": true
        },
        "lightningcss": {
          "optional": true
        },
        "sass": {
          "optional": true
        },
        "sass-embedded": {
          "optional": true
        },
        "stylus": {
          "optional": true
        },
        "sugarss": {
          "optional": true
        },
        "terser": {
          "optional": true
        },
        "tsx": {
          "optional": true
        },
        "yaml": {
          "optional": true
        }
      }
    },
    "node_modules/vitest": {
      "version": "5.1.2",
      "resolved": "https://registry.npmjs.org/vitest/-/vitest-5.1.2.tgz",
      "integrity": "sha512-VIa2wXV208WraXUbzH+dQUrGcFpPuaiRA8HlhXS8R6/sy9cynw6OMqGj8fmAlH1hot7huTCtWUE14+FdXU3eLw==",
      "dev": true,
      "license": "MIT",
      "dependencies": {
        "@types/chai": "^5.2.2",
        "@vitest/mocker": "5.1.2",
        "chai": "^6.3.0",
        "es-module-lexer": "^2.3.2",
        "expect-type": "^1.4.0",
        "magic-string": "^1.4.5",
        "obug": "^3.0.0",
        "picomatch": "^4.0.7",
        "std-env": "^4.3.0",
        "tinybench": "^6.2.3",
        "tinyexec": "^1.3.1",
        "tinyglobby": "^0.2.17",
        "why-is-node-running": "3.2.1"
      },
      "bin": {
        "vitest": "vitest.mjs"
      },
      "engines": {
        "node": "^22.12.0 || ^24.0.0 || >=26.0.0"
      },
      "funding": {
        "url": "https://opencollective.com/vitest"
      },
      "peerDependencies": {
        "@edge-runtime/vm": "*",
        "@opentelemetry/api": "^1.9.0",
        "@types/node": "^22.0.0 || >=24.0.0",
        "@vitest/browser-playwright": "5.1.2",
        "@vitest/browser-preview": "5.1.2",
        "@vitest/browser-webdriverio": "^5.0.0-beta.5 || >=5.0.0",
        "@vitest/coverage-istanbul": "5.1.2",
        "@vitest/coverage-v8": "5.1.2",
        "@vitest/ui": "5.1.2",
        "happy-dom": "*",
        "jsdom": "*",
        "vite": "^6.4.0 || ^7.0.0 || ^8.0.0"
      },
      "peerDependenciesMeta": {
        "@edge-runtime/vm": {
          "optional": true
        },
        "@opentelemetry/api": {
          "optional": true
        },
        "@types/node": {
          "optional": true
        },
        "@vitest/browser-playwright": {
          "optional": true
        },
        "@vitest/browser-preview": {
          "optional": true
        },
        "@vitest/browser-webdriverio": {
          "optional": true
        },
        "@vitest/coverage-istanbul": {
          "optional": true
        },
        "@vitest/coverage-v8": {
          "optional": true
        },
        "@vitest/ui": {
          "optional": true
        },
        "happy-dom": {
          "optional": true
        },
        "jsdom": {
          "optional": true
        },
        "vite": {
          "optional": false
        }
      }
    },
    "node_modules/why-is-node-running": {
      "version": "3.2.1",
      "resolved": "https://registry.npmjs.org/why-is-node-running/-/why-is-node-running-3.2.1.tgz",
      "integrity": "sha512-Tb2FUhB4vUsGQlfSquQLYkApkuPAFQXGFzxWKHHumVz2dK+X1RUm/HnID4+TfIGYJ1kTcwOaCk/buYCEJr6YjQ==",
      "dev": true,
      "license": "MIT",
      "bin": {
        "why-is-node-running": "cli.js"
      },
      "engines": {
        "node": ">=20.11"
      }
    },
    "node_modules/yallist": {
      "version": "3.1.1",
      "resolved": "https://registry.npmjs.org/yallist/-/yallist-3.1.1.tgz",
      "integrity": "sha512-a4UGQaWPH59mOXUYnAG2ewncQS4i4F43Tv3JoAM+s2VDAmS9NsK8GpDMLrCHPksFT7h3K6TOoUNn2pb7RoXx4g==",
      "dev": true,
      "license": "ISC"
    },
    "node_modules/zod": {
      "version": "4.6.7",
      "resolved": "https://registry.npmjs.org/zod/-/zod-4.6.7.tgz",
      "integrity": "sha512-g8W2D2kU6a8untc053fX1uVBKzM7yqAxW/3zwk83+6RyF2+SKOuV+c0wBDhUwzV1PaGapmZH+rmcUzPf+3CGwg==",
      "license": "MIT",
      "peer": true,
      "funding": {
        "url": "https://github.com/sponsors/colinhacks"
      }
    }
  }
}
```
END FILE: 04_source/package-lock.json

## 04_source/LICENSE

- SHA-256: `99980ad06cc36ff7e9b3cf994611c9ad7bddc098dc106dea63681ea4b0e4a1cd`
- Bytes: 1091

START FILE: 04_source/LICENSE
```
MIT License

Copyright (c) 2026 P040 ProviderContract contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
END FILE: 04_source/LICENSE

## 04_source/README.md

- SHA-256: `7106c2006ae71bbc20f2c93e525fee77a4939071b7d3fcd9535458037ece5271`
- Bytes: 2939

START FILE: 04_source/README.md
```markdown
# P040 ProviderContract — source

Offline cross-provider structured-output contract testing.
SPEC 1.0.0 FROZEN (see `../01_project_book/PROJECT_BOOK.md`).

## Rules (frozen)

- No real model, no real API key, no real egress. Every provider request
  goes to a loopback Mock Provider (`127.0.0.1` / `::1`) only.
- All fixtures, responses and errors are synthetic.
- Adapters must use the real SDKs' public call paths — no private
  monkeypatch, no unpublished internal API.
- MIT licence, £0 / $0 budget, zero real humans.

## Layout (plan §3)

- `src/` — TypeScript core, adapters, mock provider, oracle, report, CLI, UI
  (built in T002–T010; T001 only ships the skeleton `src/index.ts`).
- `adapters/litellm-python/` — isolated Python runner for the LiteLLM
  Z.AI adapter (JSONL subprocess). Implemented in T006; T001 only pins
  the LiteLLM version and the lock file.

## Commands

```bash
npm ci
npm run typecheck
npm run build
npm test            # vitest (suites land from T003)
```

### CLI (T009) — `provider-contract`

```bash
npm run doctor
npm run contract:run -- --suite core --out artifacts/run.json
npm run contract:mutations -- --out artifacts/mutations.json
npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json
npm run verify:report -- artifacts/run.json
npm run test:cli
```

- `doctor` — checks Node ≥ 24, npm, python3 ≥ 3.12, the LiteLLM venv
  (importable), both lock files, and a loopback port bind. Exit 0 only
  when every check passes.
- `run` — executes the **live** core suite: the 30 clean fixtures
  through the real adapters against the loopback Mock Provider, judged
  by the T008 Oracle. Writes `<out>.json` (`provider-contract.report/v1`)
  plus a `<out>.md` sibling. `--adapter <id>` limits the run to one
  adapter (for testing). Exit 0 only when the run status is PASS.
- `mutations` — the 18 known mutations over the frozen mutation
  fixtures (T008 runner) plus a report pair. Exit 0 only on 18/18
  detected with clean FPR ≤ 1/30. Also regenerates the T008 evidence
  files (`07_evidence/t008/`).
- `compare` — structural diff of two run reports (verdicts, finding
  codes, fixture set; run metadata ignored). Exit 0 when identical,
  1 when they differ, 2 on usage/input errors.
- `verify-report` — validates a report's structure, summary counts,
  overall status, determinism hash and self-hash, recomputed from the
  JSON alone. Exit 0 when valid, 1 when invalid.

A failing verdict is never swallowed into exit 0. Full command docs:
`../07_evidence/t009/CLI.md`. Implementation: `src/cli/`, `src/report/`.

Python runner:

```bash
python3 -m venv adapters/litellm-python/.venv
. adapters/litellm-python/.venv/bin/activate
python -m pip install -r adapters/litellm-python/requirements.lock
```

## Locked versions

See `00_control/ENVIRONMENT.md` and the lock files
(`package-lock.json`, `adapters/litellm-python/requirements.lock`).
```
END FILE: 04_source/README.md

## 04_source/.gitignore

- SHA-256: `99caef6e945ddff0e4361a90ef435fb0dbf696064c71df21a68196931e497313`
- Bytes: 132

START FILE: 04_source/.gitignore
```
node_modules/
dist/
.venv/
__pycache__/
*.pyc
artifacts/
coverage/
playwright-report/
test-results/
.DS_Store
tests-e2e/.bad-*.json
```
END FILE: 04_source/.gitignore

## .gitignore

- SHA-256: `62b04c69e57cadb31ddb4329fefb8dfb4edbf46a0fd91a0cd69d7b7d277d5a95`
- Bytes: 280

START FILE: .gitignore
```
# Vitest writes its cache under node_modules/.vitest-cache below the
# --root when the contract tests run (test:oracle); it is regenerable
# and never committed. The 04_source/.gitignore covers 04_source's own
# node_modules; this covers the project root.
node_modules/
dist-web/
```
END FILE: .gitignore

## 00_control/ENVIRONMENT.md

- SHA-256: `e77aa9f980eada65d8226ea1019ae73b139254d625f3f937d4b802c696980240`
- Bytes: 9477

START FILE: 00_control/ENVIRONMENT.md
```markdown
# P040 ProviderContract — ENVIRONMENT.md

**Task:** P040-T001 环境盘点与工程骨架
**Date (UTC):** 2026-12-04 ~06:30–06:40 GMT
**Base commit:** `5008e13` (verified: `git log --oneline -1`)
**Workdir (absolute):** `/home/hatch/workspace/projects/P040-providercontract/`
**Source dir:** `/home/hatch/workspace/projects/P040-providercontract/04_source/`

## 1. Host environment (measured live on the VM)

| Item | Measured value |
|---|---|
| OS | Ubuntu 24.04.5 LTS (Noble Numbat) |
| Kernel | Linux 7.0.0-44-generic x86_64 |
| CPU | AMD EPYC 9D25 126-Core Processor, 4 vCPUs visible (`nproc` = 4) |
| RAM | 7,934 MB total; ~126–183 MB free at measurement time, ~582–986 MB available; swap 1,023 MB (471 MB used) |
| Disk (`/home/hatch`) | 150 GB total, 86 GB used, **65 GB free** (57% used) |
| Node.js | **v24.22.1** |
| npm | **10.9.4** |
| Python | **3.12.3** via `python3` (see §4 limitation: bare `python` is absent from system PATH) |
| pip | **24.0** (system `python3 -m pip`; venv pip is the same 24.0) |
| uv | **not installed** (`uv: command not found`) — not required; pip + venv used |
| Git | **2.43.0** |
| System browser binary | **none** — no `chromium` / `google-chrome` / `firefox` binary on PATH |
| Playwright browser cache (pre-existing, not installed by T001) | `~/.cache/ms-playwright/`: chromium-1228, chromium-1248, chromium-1254, **chromium-1255** + matching headless shells, ffmpeg-1011/1013. Newest binary reports `Google Chrome for Testing 159.0.8154.6`. T001 did **not** run `npx playwright install`; browser provisioning is a T010/T011 step. |
| Uptime at measurement | 42 min (VM rebooted recently) |
| Network for installs | npm registry + PyPI reachable at build time (free open-source sources only, per PROJECT_BOOK.md §10). No real model/API call was made. |

Memory note: the VM is tight (~150 MB free). Both installs (`npm install`, `pip install litellm`) were run serially, one at a time, with no parallel heavy jobs. No OOM occurred during T001.

## 2. Locked dependency versions (exact — no ranges)

Installed from the npm registry / PyPI on 2026-12-04. All versions in
`package.json` / `pyproject.toml` are exact pins; the lock files are the
source of truth.

### 2.1 Node / TypeScript (04_source/package.json)

| Package | Locked version | Role / note |
|---|---|---|
| node (runtime) | 24.22.1 | Spec: Node 24.x ✓ |
| npm | 10.9.4 | |
| typescript | **5.9.3** | Latest 5.x (spec: TS 5.x; latest overall is 7.0.2 — deliberately NOT used) |
| react | **19.3.1** | Spec: React 19.x ✓ |
| react-dom | **19.3.1** | Spec: React 19.x ✓ |
| vite | **7.3.8** | Latest 7.x (spec: Vite 7.x; latest overall is 8.4.1 — deliberately NOT used) |
| vitest | **5.1.2** | Peer allows vite ^6.4 / ^7 / ^8 — compatible with vite 7.3.8 ✓ |
| @playwright/test | **1.65.2** | |
| openai (JS SDK) | **7.69.0** | engines: node >= 22 ✓ |
| ai | **7.1.0** | Vercel AI SDK core |
| @ai-sdk/anthropic | **4.0.114** | Vercel AI SDK Anthropic provider |
| @types/node | 26.6.11 | |
| @types/react | 19.3.3 | |
| @types/react-dom | 19.3.0 | |
| zod (transitive, via `ai`) | 4.6.7 | Resolved by npm; not a direct dependency |

`npm install` result: `added 56 packages in 28s`, exit 0.
`package-lock.json`: lockfileVersion 3, 1,712 lines, 108 `packages` entries.

### 2.2 Python (04_source/adapters/litellm-python/)

| Item | Locked version |
|---|---|
| Python | 3.12.3 (spec: Python 3.12+ ✓) |
| pip (venv) | 24.0 |
| litellm | **1.112.1** (latest on PyPI at lock time) |
| openai (Python, transitive via litellm) | 3.63.0 |
| httpx | 0.29.0 |
| pydantic | 2.14.4 |
| aiohttp | 3.14.5 |

`requirements.lock`: `pip freeze` output, 60 lines / 60 packages.
Venv location: `04_source/adapters/litellm-python/.venv/` (git-ignored,
not committed). Rebuild with:
`python3 -m venv .venv && . .venv/bin/activate && python -m pip install -r requirements.lock`.

Verified live: `import litellm` succeeds and `litellm.completion` is callable.

## 3. Lock-file SHA-256

| File | SHA-256 |
|---|---|
| `04_source/package-lock.json` | `5b77ee3a959021bab329840ea8c9eb5b8c4d0af530439986f190e8a853d13d53` |
| `04_source/adapters/litellm-python/requirements.lock` | `5f345e05ca125d9fda4189a3cfc11f7ce70d75f0c0f95c179cb4ab6af8f8803b` |
| `04_source/package.json` | `c1ca4c680c048a1c9215d06eed29667662912f54a467542c6f9e78eba50d7b70` |
| `04_source/tsconfig.json` | `fc280db00cecc383e188a6f51d07c580e61248d21c3f8f4867bd51894f155aa7` |
| `04_source/adapters/litellm-python/pyproject.toml` | `1604953440eae1ab31de7672866c6438a52d64fcd2d9cb0e252f7cc1e84354bd` |

## 4. Acceptance commands (run from 04_source/, 2026-12-04 ~06:35 GMT)

| Command | Exit | Result |
|---|---|---|
| `node -v` | 0 | v24.22.1 |
| `npm -v` | 0 | 10.9.4 |
| `python --version` | **127** | **FAIL (honest): bare `python` does not exist on this VM** — `/bin/bash: python: command not found`. Ubuntu 24.04 ships `python3` only. Working equivalents verified: `python3 --version` → Python 3.12.3 (exit 0); venv `python --version` → Python 3.12.3 (exit 0). The plan §10 flow (`python -m venv` + activate) works because the venv provides `python`. This is a host-alias gap, not a missing Python environment, so T001 does not STOP (the task's stop condition is "no usable Python environment exists and one cannot be installed" — a usable 3.12.3 environment exists and is installed). |
| `python -m pip --version` | **127** | Same cause as above. Equivalents: `python3 -m pip --version` → pip 24.0 (exit 0); venv `python -m pip --version` → pip 24.0 (exit 0). |
| `git --version` | 0 | git version 2.43.0 |
| `npm run typecheck` | 0 | `tsc --noEmit -p tsconfig.json`, strict:true, clean |
| `npm run build` | 0 | `tsc -p tsconfig.json`, emits `dist/index.js` + `dist/index.d.ts` |

Full logs: `03_tasks/handoffs/P040-T001/stdout.log`, `stderr.log`,
`exit_codes.txt`, `commands.txt`.

## 5. First license check (T001 pass — full SBOM is a T014 deliverable)

Method: read `license` from every installed `node_modules/*/package.json`
(direct + top-level transitive), and `License` / `License-Expression` /
`Classifier` fields from every installed Python `dist-info/METADATA`
(9 packages had no license field in metadata; their `License:` line was
read directly from the METADATA file — all permissive, see below).

### 5.1 Node — direct pinned dependencies

| Package | License |
|---|---|
| typescript 5.9.3 | Apache-2.0 |
| react 19.3.1, react-dom 19.3.1 | MIT |
| vite 7.3.8, vitest 5.1.2 | MIT |
| @playwright/test 1.65.2 | Apache-2.0 |
| openai 7.69.0, ai 7.1.0, @ai-sdk/anthropic 4.0.114 | Apache-2.0 |
| @types/node, @types/react, @types/react-dom | MIT |
| zod 4.6.7 (transitive) | MIT |

Transitive top-level summary (35 packages): MIT 26, Apache-2.0 6,
(AFL-2.1 OR BSD-3-Clause) 1, ISC 1, BSD-3-Clause 1.

### 5.2 Python — all 60 locked packages

All 60 are permissive: MIT, Apache-2.0, BSD-2/3-Clause, PSF-2.0, MPL-2.0,
ISC, or dual combinations thereof (e.g. `tqdm MPL-2.0 AND MIT`,
`regex Apache-2.0 AND CNRI-Python`). `litellm 1.112.1` itself is MIT.
The 9 packages whose metadata carried no license classifier
(boto3, botocore, charset-normalizer, frozenlist, propcache,
python-dotenv, tiktoken, tqdm, yarl) were resolved from their METADATA
`License:` lines: Apache-2.0 ×4, MIT ×2, BSD-3-Clause ×1,
MPL-2.0 AND MIT ×1, MIT License ×1.

### 5.3 Verdict

**No copyleft (GPL / AGPL / LGPL / SSPL) and no proprietary licence found
in either dependency tree.** Project's own code is MIT (`04_source/LICENSE`).
A complete `THIRD_PARTY_NOTICES.md` + SBOM is still required at T014.

## 6. Known limitations / findings for later tasks

1. **Bare `python` missing on host** (see §4). All Python steps must use
   `python3` on the host or the venv's `python`. T002/T006 scripts must
   not assume a bare `python` on PATH.
2. **LiteLLM import attempts a remote fetch.** `import litellm` (1.112.1)
   tries to fetch the remote model cost map from
   `raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json`;
   on this VM the fetch timed out and LiteLLM fell back to the local
   backup with a warning — import still succeeds and `completion` is
   callable. For the project's 0-external-request runtime rule
   (PROJECT_BOOK.md §11), the T006 runner **must** set
   `LITELLM_LOCAL_MODEL_COST_MAP=true` (or equivalent) so the runner
   never attempts that fetch at runtime. Verified in T001 with that env
   var set: clean import, no warning.
3. **`litellm.__version__` does not exist** in 1.112.1 (lazy-import
   module raises `AttributeError`). Version must be read via
   `importlib.metadata.version("litellm")`. A T001 check script using
   `__version__` failed on this — corrected, not a product defect.
4. **No `uv`, no system browser binary.** `uv` is absent; pip+venv is the
   Python toolchain. Playwright browsers exist only as a pre-existing
   cache; T001 installed no browser binary.
5. **Memory is tight** (~126–183 MB free). Installs were serial; later
   tasks must keep parallelism limited (e.g. `vitest --maxWorkers=1`,
   single Playwright worker — already set in `playwright.config.ts`).
6. **Skeleton only.** `src/index.ts` is a stub exporting frozen identity
   constants; `adapters/litellm-python/runner.py` exits 1 with
   "not implemented (T006)". No fixtures, oracle, CLI or UI exist yet —
   those are T002–T010. `npm test` (vitest) has no suites yet and was not
   claimed as passing.
```
END FILE: 00_control/ENVIRONMENT.md

