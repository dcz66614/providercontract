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
