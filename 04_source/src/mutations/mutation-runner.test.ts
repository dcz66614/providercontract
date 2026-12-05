/**
 * P040 ProviderContract — mutation runner unit tests (T008).
 *
 * Covers the mutation fixture validator, the loader, and the run-hash
 * stability. The end-to-end 18/18 and clean-suite gates live in
 * `05_tests/contract/` and in `npm run contract:mutations`.
 */

import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { describe, expect, it } from "vitest";

import { canonicalRunHash } from "./mutation-runner.js";
import {
  loadMutationFixtures,
  validateMutationFixture,
} from "./mutation-schema.js";
import type { MutationFixture } from "./mutation-schema.js";
import { judgeFixture } from "../oracle/oracle.js";
import type { ContractFixture } from "../core/fixture-schema.js";

const PROJECT_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

function minimalMutation(overrides?: Partial<MutationFixture>): MutationFixture {
  return {
    schema_version: "provider-contract.mutation/v1",
    mutation_id: "OPENAI-DROP-RESPONSE-FORMAT-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "drop-response-format",
    description: "test",
    basis: "capture-transform",
    transform: { op: "delete-path", path: "$.requestBody.response_format" },
    expected_finding_code: "PARAM_DROPPED",
    observation: {
      adapterId: "openai-node",
      fixtureId: "OPENAI-JSONSCHEMA-BASIC-01",
      method: "POST",
      path: "/v1/chat/completions",
      headers: { "content-type": "application/json" },
      requestBody: { model: "gpt-4o-mini" },
      responseStatus: 200,
      responseBody: { choices: [] },
    },
    ...overrides,
  };
}

describe("validateMutationFixture", () => {
  it("accepts a well-formed capture-transform fixture", () => {
    expect(validateMutationFixture(minimalMutation()).ok).toBe(true);
  });

  it("rejects a wrong schema version and an unknown adapter", () => {
    expect(
      validateMutationFixture(
        minimalMutation({ schema_version: "wrong" as never }),
      ).ok,
    ).toBe(false);
    expect(
      validateMutationFixture(
        minimalMutation({ adapter_id: "nope" as never }),
      ).ok,
    ).toBe(false);
  });

  it("requires a contract override and a pre-mutation observation for synthetic basis", () => {
    const synthetic = minimalMutation({ basis: "synthetic" });
    const result = validateMutationFixture(synthetic);
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toContain("contract_override");
    expect(result.errors.join(" ")).toContain("pre_mutation_observation");
  });

  it("forbids an override on a capture-transform fixture", () => {
    const withOverride = minimalMutation({
      contract_override: {
        method: "POST",
        path: "/v1/chat/completions",
        body: {},
      },
      contract_override_reason: "test",
    });
    expect(validateMutationFixture(withOverride).ok).toBe(false);
  });

  it("requires a reason when a contract override is set", () => {
    const override = minimalMutation({
      basis: "synthetic",
      contract_override: {
        method: "POST",
        path: "/v1/chat/completions",
        body: {},
      },
      pre_mutation_observation: minimalMutation().observation,
    });
    expect(validateMutationFixture(override).ok).toBe(false);
  });
});

describe("loadMutationFixtures", () => {
  it("loads exactly 18 valid mutation fixtures", () => {
    const { mutations, failures } = loadMutationFixtures(
      join(PROJECT_ROOT, "05_tests", "fixtures", "mutations"),
    );
    expect(failures).toEqual([]);
    expect(mutations).toHaveLength(18);
    const perAdapter = new Map<string, number>();
    for (const mutation of mutations) {
      perAdapter.set(
        mutation.adapter_id,
        (perAdapter.get(mutation.adapter_id) ?? 0) + 1,
      );
    }
    expect(perAdapter.get("openai-node")).toBe(6);
    expect(perAdapter.get("vercel-ai-anthropic")).toBe(6);
    expect(perAdapter.get("litellm-zai")).toBe(6);
    const synthetic = mutations.filter((m) => m.basis === "synthetic");
    expect(synthetic.map((m) => m.mutation_id)).toEqual([
      "ANTHROPIC-NATIVE-MISSING-BETA-01",
    ]);
  });
});

describe("canonicalRunHash", () => {
  it("is stable for the same verdicts and changes when a verdict changes", () => {
    const fixture: ContractFixture = {
      schema_version: "provider-contract.fixture/v1",
      fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
      adapter_id: "openai-node",
      mode: "json_schema",
      model_profile: "gpt-4o-mini",
      intent: {
        schemaName: "answer",
        schema: {
          type: "object",
          properties: { answer: { type: "string" } },
          required: ["answer"],
          additionalProperties: false,
        },
        strict: true,
      },
      expected: {
        capability: "NATIVE",
        requestAssertions: [],
        responseClass: "STRUCTURED_TEXT",
        expectedVerdict: "PASS",
      },
      syntheticResponseId: "OPENAI-STRUCTURED-TEXT-01",
    };
    const golden = {
      method: "POST",
      path: "/v1/chat/completions",
      headers: { "content-type": "application/json" },
      body: { model: "gpt-4o-mini" },
    };
    const observation = {
      adapterId: "openai-node",
      fixtureId: "OPENAI-JSONSCHEMA-BASIC-01",
      method: "POST",
      path: "/v1/chat/completions",
      headers: { "content-type": "application/json" },
      requestBody: { model: "gpt-4o-mini" },
      responseStatus: 200,
      responseBody: {
        choices: [
          {
            message: { content: '{"answer":"yes"}' },
            finish_reason: "stop",
          },
        ],
      },
      normalizedResult: {
        content: '{"answer":"yes"}',
        finishReason: "stop",
        toolCalls: null,
      },
    };
    const verdict = judgeFixture({ fixture, golden, observation });
    const hash1 = canonicalRunHash([verdict]);
    const hash2 = canonicalRunHash([
      judgeFixture({ fixture, golden, observation }),
    ]);
    expect(hash1).toBe(hash2);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    const changed = { ...verdict, verdict: "CONTRACT_VIOLATION" as const };
    expect(canonicalRunHash([changed])).not.toBe(hash1);
  });
});
