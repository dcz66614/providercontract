/**
 * P040 ProviderContract — clean-fixture validation suite (T003).
 *
 * This is the `npm run test:fixtures` acceptance gate: it loads all 30
 * clean fixtures from disk, validates each against the frozen fixture
 * schema and capability profile, checks the fixed per-adapter split
 * (10/10/10), cross-checks the golden contracts and the synthetic
 * responses they reference, and verifies the provenance record covers
 * every fixture. It also unit-tests the validator itself so a future
 * schema regression cannot silently pass a bad fixture.
 *
 * The count is FIXED at 30 (PROJECT_BOOK.md §7.1): a fixture that fails
 * validation fails this suite. Fixtures are never deleted, re-oracled
 * or reclassified to get green — a disputed oracle goes through an ADR.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  loadCleanFixtures,
  loadGoldenFile,
  validateContractFixture,
  validateGoldenFile,
} from "./fixture-schema.js";
import type { ContractFixture } from "./fixture-schema.js";
import { ADAPTER_IDS } from "./types.js";
import type { AdapterId } from "./types.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(HERE, "..", "..", "..");
const CLEAN_DIR = join(PROJECT_ROOT, "05_tests", "fixtures", "clean");
const GOLDEN_DIR = join(PROJECT_ROOT, "05_tests", "golden");
const PROVENANCE_MD = join(CLEAN_DIR, "PROVENANCE.md");

function baseFixture(): Record<string, unknown> {
  return {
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
      requestAssertions: [
        {
          kind: "body-path-equals",
          path: "$.response_format.type",
          value: "json_schema",
        },
      ],
      responseClass: "STRUCTURED_TEXT",
      expectedVerdict: "PASS",
    },
    syntheticResponseId: "OPENAI-STRUCTURED-TEXT-01",
  };
}

describe("clean fixtures (30 fixed)", () => {
  const { fixtures, failures } = loadCleanFixtures(CLEAN_DIR);

  it("loads exactly 30 fixtures with zero validation failures", () => {
    expect(failures).toEqual([]);
    expect(fixtures).toHaveLength(30);
  });

  it("has unique fixture ids", () => {
    const ids = fixtures.map((f) => f.fixture_id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("splits 10 / 10 / 10 across the three adapters", () => {
    for (const adapter of ADAPTER_IDS) {
      const count = fixtures.filter((f) => f.adapter_id === adapter).length;
      expect(count, `adapter ${adapter}`).toBe(10);
    }
  });

  it("covers 4 request-mapping / 3 response / 3 boundary per adapter", () => {
    // Mode split per adapter: 7 json_schema, 2 json_object, 1 json_tool.
    // Response-class split per adapter: STRUCTURED_TEXT x4 (the three
    // request-mapping fixtures plus the structured-text response fixture
    // all run against the structured-text synthetic response),
    // TOOL_ARGUMENTS x1, JSON_OBJECT_TEXT x2, REFUSAL x1, INCOMPLETE x1,
    // and exactly one of PROVIDER_ERROR / EXPLICIT_UNSUPPORTED x1.
    for (const adapter of ADAPTER_IDS) {
      const mine = fixtures.filter((f) => f.adapter_id === adapter);
      const byMode = new Map<string, number>();
      const byClass = new Map<string, number>();
      for (const f of mine) {
        byMode.set(f.mode, (byMode.get(f.mode) ?? 0) + 1);
        byClass.set(
          f.expected.responseClass,
          (byClass.get(f.expected.responseClass) ?? 0) + 1,
        );
      }
      expect(byMode.get("json_schema"), `${adapter} json_schema`).toBe(7);
      expect(byMode.get("json_object"), `${adapter} json_object`).toBe(2);
      expect(byMode.get("json_tool"), `${adapter} json_tool`).toBe(1);
      expect(byClass.get("STRUCTURED_TEXT"), `${adapter} STRUCTURED_TEXT`).toBe(4);
      expect(byClass.get("TOOL_ARGUMENTS"), `${adapter} TOOL_ARGUMENTS`).toBe(1);
      expect(byClass.get("JSON_OBJECT_TEXT"), `${adapter} JSON_OBJECT_TEXT`).toBe(2);
      expect(byClass.get("REFUSAL"), `${adapter} REFUSAL`).toBe(1);
      expect(byClass.get("INCOMPLETE"), `${adapter} INCOMPLETE`).toBe(1);
      expect(
        (byClass.get("PROVIDER_ERROR") ?? 0) +
          (byClass.get("EXPLICIT_UNSUPPORTED") ?? 0),
        `${adapter} boundary error class`,
      ).toBe(1);
    }
  });

  it("matches the frozen per-adapter capability distribution", () => {
    const expected: Record<AdapterId, Record<string, number>> = {
      "openai-node": { NATIVE: 9, EMULATED_TOOL: 1 },
      "vercel-ai-anthropic": { NATIVE: 7, EMULATED_TOOL: 1, NOT_APPLICABLE: 2 },
      "litellm-zai": { CONDITIONAL: 7, NATIVE: 2, EMULATED_TOOL: 1 },
    };
    for (const adapter of ADAPTER_IDS) {
      const mine = fixtures.filter((f) => f.adapter_id === adapter);
      const byCapability = new Map<string, number>();
      for (const f of mine) {
        byCapability.set(
          f.expected.capability,
          (byCapability.get(f.expected.capability) ?? 0) + 1,
        );
      }
      expect(
        Object.fromEntries(byCapability),
        `adapter ${adapter} capabilities`,
      ).toEqual(expected[adapter]);
    }
  });

  it("records provenance for every fixture", () => {
    const provenance = readFileSync(PROVENANCE_MD, "utf-8");
    for (const f of fixtures) {
      expect(
        provenance.includes(f.fixture_id),
        `PROVENANCE.md must list ${f.fixture_id}`,
      ).toBe(true);
      expect(
        provenance.includes(f.syntheticResponseId),
        `PROVENANCE.md must list response ${f.syntheticResponseId} for ${f.fixture_id}`,
      ).toBe(true);
    }
  });
});

describe("golden contracts", () => {
  const { fixtures } = loadCleanFixtures(CLEAN_DIR);

  it.each(ADAPTER_IDS)("golden file for %s validates and covers its fixtures", (adapter) => {
    const { golden, result } = loadGoldenFile(join(GOLDEN_DIR, `${adapter}.json`));
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);

    const mine = fixtures.filter((f) => f.adapter_id === adapter);
    const contractIds = Object.keys(golden.contracts).sort();
    const fixtureIds = mine.map((f) => f.fixture_id).sort();
    expect(contractIds, `${adapter} golden contract ids`).toEqual(fixtureIds);

    for (const f of mine) {
      // Every referenced synthetic response must exist in this adapter's golden.
      expect(
        Object.prototype.hasOwnProperty.call(
          golden.syntheticResponses,
          f.syntheticResponseId,
        ),
        `${f.fixture_id} references missing response ${f.syntheticResponseId}`,
      ).toBe(true);
      // Null golden contract <=> NOT_APPLICABLE fixture, nothing else.
      const contract = golden.contracts[f.fixture_id];
      if (f.expected.capability === "NOT_APPLICABLE") {
        expect(contract, `${f.fixture_id} must have a null golden contract`).toBeNull();
      } else {
        expect(contract, `${f.fixture_id} must have a golden contract`).not.toBeNull();
      }
    }
  });
});

describe("fixture validator (unit)", () => {
  const cases: Array<{
    name: string;
    mutate: (f: Record<string, unknown>) => void;
    mustMatch: RegExp;
  }> = [
    {
      name: "rejects a wrong schema_version",
      mutate: (f) => {
        f["schema_version"] = "provider-contract.fixture/v2";
      },
      mustMatch: /schema_version/,
    },
    {
      name: "rejects an unknown adapter",
      mutate: (f) => {
        f["adapter_id"] = "acme-llm";
      },
      mustMatch: /adapter_id/,
    },
    {
      name: "rejects a model_profile that is not the frozen one for the adapter",
      mutate: (f) => {
        f["model_profile"] = "gpt-4o";
      },
      mustMatch: /model_profile/,
    },
    {
      name: "rejects json_schema mode without a schema",
      mutate: (f) => {
        (f["intent"] as Record<string, unknown>)["schema"] = undefined;
        delete (f["intent"] as Record<string, unknown>)["schema"];
      },
      mustMatch: /intent\.schema: required/,
    },
    {
      name: "rejects json_object mode carrying a schema",
      mutate: (f) => {
        f["mode"] = "json_object";
      },
      mustMatch: /intent\.schema: must be absent/,
    },
    {
      name: "rejects a schema keyword outside the §6.4 subset",
      mutate: (f) => {
        const intent = f["intent"] as Record<string, unknown>;
        const schema = intent["schema"] as Record<string, unknown>;
        schema["$ref"] = "#/$defs/answer";
      },
      mustMatch: /outside the frozen JSON Schema subset/,
    },
    {
      name: "rejects a capability outside the frozen profile for the adapter × mode",
      mutate: (f) => {
        f["adapter_id"] = "vercel-ai-anthropic";
        f["model_profile"] = "claude-sonnet-4-5-20250929";
        f["mode"] = "json_object";
        (f["expected"] as Record<string, unknown>)["capability"] = "NATIVE";
      },
      mustMatch: /not in the frozen capability profile/,
    },
    {
      name: "rejects CONDITIONAL without a reason",
      mutate: (f) => {
        (f["expected"] as Record<string, unknown>)["capability"] = "CONDITIONAL";
      },
      mustMatch: /expected\.reason: required/,
    },
    {
      name: "rejects NOT_APPLICABLE carrying request assertions",
      mutate: (f) => {
        (f["expected"] as Record<string, unknown>)["capability"] =
          "NOT_APPLICABLE";
        (f["expected"] as Record<string, unknown>)["expectedVerdict"] =
          "NOT_APPLICABLE";
        (f["expected"] as Record<string, unknown>)["reason"] =
          "adapter does not expose this mode";
      },
      mustMatch: /must be empty when capability is NOT_APPLICABLE/,
    },
    {
      name: "rejects a verdict that disagrees with the capability",
      mutate: (f) => {
        (f["expected"] as Record<string, unknown>)["expectedVerdict"] =
          "EXPECTED_UNSUPPORTED";
      },
      mustMatch: /expected\.expectedVerdict: capability "NATIVE" requires verdict "PASS"/,
    },
    {
      name: "rejects an unknown assertion kind",
      mutate: (f) => {
        (f["expected"] as Record<string, unknown>)["requestAssertions"] = [
          { kind: "body-magic-equals", path: "$.model", value: "gpt-4o-mini" },
        ];
      },
      mustMatch: /requestAssertions\[0\]\.kind/,
    },
    {
      name: "rejects an unknown response class",
      mutate: (f) => {
        (f["expected"] as Record<string, unknown>)["responseClass"] = "MAYBE_OK";
      },
      mustMatch: /expected\.responseClass/,
    },
    {
      name: "rejects a missing syntheticResponseId",
      mutate: (f) => {
        delete f["syntheticResponseId"];
      },
      mustMatch: /syntheticResponseId/,
    },
    {
      name: "accepts the untouched base fixture",
      mutate: () => {
        // No mutation: control case.
      },
      mustMatch: /^(?!.*)$/,
    },
  ];

  it.each(cases)("$name", ({ mutate, mustMatch }) => {
    const candidate = baseFixture();
    mutate(candidate);
    const result = validateContractFixture(candidate);
    if (mustMatch.source === "^(?!.*)$") {
      expect(result.errors).toEqual([]);
      expect(result.ok).toBe(true);
    } else {
      expect(result.ok).toBe(false);
      expect(result.errors.join("\n")).toMatch(mustMatch);
    }
  });

  it("rejects a golden file with the wrong schema version", () => {
    const result = validateGoldenFile({
      schema_version: "provider-contract.golden/v2",
      adapter_id: "openai-node",
      sdk: { name: "openai", version: "7.69.0" },
      model_profile: "gpt-4o-mini",
      syntheticResponses: {
        "X-01": { status: 200, body: {} },
      },
      contracts: {},
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toMatch(/schema_version/);
  });

  it("loads a fixture typed as ContractFixture without losing fields", () => {
    const { fixtures } = loadCleanFixtures(CLEAN_DIR);
    const found = fixtures.find(
      (f: ContractFixture) => f.fixture_id === "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    );
    expect(found).toBeDefined();
    expect(found?.adapter_id).toBe("vercel-ai-anthropic");
    expect(found?.mode).toBe("json_tool");
    expect(found?.expected.capability).toBe("EMULATED_TOOL");
    expect(found?.expected.responseClass).toBe("TOOL_ARGUMENTS");
  });
});
