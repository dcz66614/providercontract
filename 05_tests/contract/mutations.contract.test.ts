/**
 * P040 ProviderContract — mutation contract tests (T008).
 *
 * Gate (PROJECT_BOOK.md §11): all 18 known mutations (§6.6, 6 per
 * adapter) are detected with their expected finding code and verdict
 * CONTRACT_VIOLATION. No threshold is lowered and no mutant is
 * deleted to get green; a missed mutation fails this suite.
 */

import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { describe, expect, it } from "vitest";

import {
  EXPECTED_MUTATION_COUNT,
  loadProjectInputs,
  runMutations,
} from "../../04_source/src/mutations/mutation-runner.js";

const PROJECT_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

describe("Mutation detection (18 known, PROJECT_BOOK.md §6.6)", () => {
  it("loads exactly 18 valid mutation fixtures, 6 per adapter", () => {
    const inputs = loadProjectInputs(PROJECT_ROOT);
    expect(inputs.mutationFailures).toEqual([]);
    expect(inputs.mutations).toHaveLength(EXPECTED_MUTATION_COUNT);
    for (const adapterId of [
      "openai-node",
      "vercel-ai-anthropic",
      "litellm-zai",
    ]) {
      expect(
        inputs.mutations.filter((m) => m.adapter_id === adapterId),
      ).toHaveLength(6);
    }
  });

  it("detects 18/18 with the expected finding code each", () => {
    const inputs = loadProjectInputs(PROJECT_ROOT);
    const fixturesById = new Map(
      inputs.fixtures.map((f) => [f.fixture_id, f]),
    );
    const run = runMutations(inputs.mutations, fixturesById, inputs.goldens);
    expect(run.total).toBe(18);
    expect(run.detected).toBe(18);
    expect(run.missed).toEqual([]);
    for (const result of run.results) {
      expect(result.detected).toBe(true);
      expect(result.verdict).toBe("CONTRACT_VIOLATION");
      expect(result.foundCodes).toContain(result.expectedFindingCode);
    }
  });

  it("proves the synthetic native-beta mutation fires on the difference, not the fixture", () => {
    const inputs = loadProjectInputs(PROJECT_ROOT);
    const fixturesById = new Map(
      inputs.fixtures.map((f) => [f.fixture_id, f]),
    );
    const run = runMutations(inputs.mutations, fixturesById, inputs.goldens);
    const beta = run.results.find(
      (r) => r.mutationId === "ANTHROPIC-NATIVE-MISSING-BETA-01",
    );
    expect(beta).toBeDefined();
    // The pre-mutation (beta-carrying) observation passes the override
    // contract, so the detector fires on the removal itself.
    expect(beta?.preMutationPass).toBe(true);
    expect(beta?.expectedFindingCode).toBe("BETA_HEADER_MISSING");
  });
});
