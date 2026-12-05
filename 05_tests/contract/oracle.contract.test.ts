/**
 * P040 ProviderContract — Oracle contract tests (T008).
 *
 * Judges the 30 frozen clean fixtures against the frozen T004/T005/T006
 * captures with the independent Oracle. Gates (PROJECT_BOOK.md §11):
 * 28/28 runnable fixtures PASS, 2/2 NOT_APPLICABLE, clean false
 * positives 0/30 (budget ≤ 1/30).
 *
 * The inputs are frozen captures, not live adapter runs: re-running the
 * adapters is the T004–T006 suites' job. What this proves is the Oracle
 * itself — that the frozen clean observations judge to their frozen
 * expected verdicts with zero findings.
 */

import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { describe, expect, it } from "vitest";

import {
  CLEAN_FALSE_POSITIVE_BUDGET,
  EXPECTED_CLEAN_COUNT,
  loadProjectInputs,
  runCleanSuite,
} from "../../04_source/src/mutations/mutation-runner.js";

const PROJECT_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

describe("Oracle clean suite (30 frozen fixtures, frozen captures)", () => {
  it("loads 30 valid fixtures, 3 goldens and 28 frozen captures", () => {
    const inputs = loadProjectInputs(PROJECT_ROOT);
    expect(inputs.fixtureFailures).toEqual([]);
    expect(inputs.fixtures).toHaveLength(EXPECTED_CLEAN_COUNT);
    expect(Object.keys(inputs.goldens)).toEqual([
      "openai-node",
      "vercel-ai-anthropic",
      "litellm-zai",
    ]);
    expect(inputs.captures.size).toBe(28);
  });

  it("judges 28 PASS + 2 NOT_APPLICABLE with 0 false positives", () => {
    const inputs = loadProjectInputs(PROJECT_ROOT);
    const clean = runCleanSuite({
      fixtures: inputs.fixtures,
      goldens: inputs.goldens,
      captures: inputs.captures,
    });
    expect(clean.pass).toBe(28);
    expect(clean.notApplicable).toBe(2);
    expect(clean.falsePositives).toBe(0);
    expect(clean.falsePositives).toBeLessThanOrEqual(
      CLEAN_FALSE_POSITIVE_BUDGET,
    );
    expect(clean.falsePositiveIds).toEqual([]);
    for (const verdict of clean.results) {
      expect(verdict.findings).toEqual([]);
    }
  });

  it("records the CONDITIONAL litellm resolutions (ADR-001/ADR-008)", () => {
    const inputs = loadProjectInputs(PROJECT_ROOT);
    const clean = runCleanSuite({
      fixtures: inputs.fixtures,
      goldens: inputs.goldens,
      captures: inputs.captures,
    });
    const litellm = clean.results.filter(
      (v) => v.adapterId === "litellm-zai",
    );
    expect(litellm).toHaveLength(10);
    const resolutions = litellm
      .map((v) => v.resolution)
      .filter((r): r is string => r !== null)
      .sort();
    expect(resolutions).toEqual([
      "EXPLICIT_UNSUPPORTED",
      "NATIVE_PASSTHROUGH",
      "NATIVE_PASSTHROUGH",
      "NATIVE_PASSTHROUGH",
      "NATIVE_PASSTHROUGH",
      "NATIVE_PASSTHROUGH",
      "NATIVE_PASSTHROUGH",
    ]);
  });

  it("never requires a strict wire field for vercel-ai-anthropic (ADR-007)", () => {
    const inputs = loadProjectInputs(PROJECT_ROOT);
    const clean = runCleanSuite({
      fixtures: inputs.fixtures,
      goldens: inputs.goldens,
      captures: inputs.captures,
    });
    const strictTrue = inputs.fixtures.filter(
      (f) => f.adapter_id === "vercel-ai-anthropic" && f.intent.strict === true,
    );
    expect(strictTrue).toHaveLength(7);
    for (const fixture of strictTrue) {
      const verdict = clean.results.find(
        (v) => v.fixtureId === fixture.fixture_id,
      );
      expect(verdict?.verdict).toBe("PASS");
      expect(verdict?.findings).toEqual([]);
    }
  });

  it("is deterministic: two runs give identical verdict fingerprints", () => {
    const inputs = loadProjectInputs(PROJECT_ROOT);
    const run = () =>
      runCleanSuite({
        fixtures: inputs.fixtures,
        goldens: inputs.goldens,
        captures: inputs.captures,
      });
    const first = run();
    const second = run();
    expect(first.results.map((v) => v.canonical)).toEqual(
      second.results.map((v) => v.canonical),
    );
  });
});
