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
