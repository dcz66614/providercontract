/**
 * P040 ProviderContract — determinism contract tests (T008).
 *
 * In-process determinism: the Oracle run over the fixed inputs (30
 * clean fixtures + 18 mutations) produces an identical SHA-256 across
 * 100 consecutive runs. The cross-process check (100 fresh `node`
 * processes) is `npm run verify:determinism`.
 */

import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { describe, expect, it } from "vitest";

import {
  canonicalRunHash,
  loadProjectInputs,
  runCleanSuite,
  runMutations,
} from "../../04_source/src/mutations/mutation-runner.js";

const PROJECT_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

describe("Determinism (100 in-process Oracle runs, fixed captures)", () => {
  it("produces 100/100 identical SHA-256 run hashes", () => {
    const inputs = loadProjectInputs(PROJECT_ROOT);
    const fixturesById = new Map(
      inputs.fixtures.map((f) => [f.fixture_id, f]),
    );
    const hashOnce = (): string => {
      const clean = runCleanSuite({
        fixtures: inputs.fixtures,
        goldens: inputs.goldens,
        captures: inputs.captures,
      });
      const mutations = runMutations(
        inputs.mutations,
        fixturesById,
        inputs.goldens,
      );
      return canonicalRunHash([...clean.results, ...mutations.verdicts]);
    };
    const hashes = Array.from({ length: 100 }, () => hashOnce());
    expect(new Set(hashes).size).toBe(1);
    expect(hashes[0]).toMatch(/^[0-9a-f]{64}$/);
  });
});
