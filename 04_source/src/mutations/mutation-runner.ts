/**
 * P040 ProviderContract — mutation runner + clean suite + run hashing (T008).
 *
 * Loads the frozen inputs (30 clean fixtures, 3 golden files, the
 * frozen T004/T005/T006 captures, the 18 mutation fixtures) and runs
 * the independent Oracle over them. No SDK runs, no network, no
 * timestamps: the same inputs always produce the same verdicts, and
 * `canonicalRunHash` over the canonical verdict JSON is the
 * determinism fingerprint (`verify:determinism` compares it across
 * 100 runs).
 *
 * Gates enforced here (PROJECT_BOOK.md §11, plan §5 P040-T008):
 * - known-mutation detection 18/18, each with its expected finding code;
 * - clean false positives ≤ 1/30 on the 30 frozen clean fixtures
 *   (the suite reports the count; the runner exits non-zero above it).
 *
 * The clean suite judges the frozen captures, not live adapter runs:
 * re-running the adapters is the adapter suites' job (T004–T006) and
 * the T011 integration gate. What this proves is the Oracle itself —
 * that the frozen clean observations judge PASS / NOT_APPLICABLE with
 * zero findings.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  loadCleanFixtures,
  loadGoldenFile,
} from "../core/fixture-schema.js";
import type { ContractFixture } from "../core/fixture-schema.js";
import type {
  GoldenFile,
  GoldenRequestContract,
  WireObservation,
} from "../core/types.js";
import { canonicalize } from "../oracle/canonicalize.js";
import { judgeFixture } from "../oracle/oracle.js";
import type { OracleVerdict } from "../oracle/oracle.js";
import {
  loadMutationFixtures,
  type MutationFixture,
} from "./mutation-schema.js";

/** The 18 known mutations, fixed by PROJECT_BOOK.md §6.6. */
export const EXPECTED_MUTATION_COUNT = 18;
/** The 30 clean fixtures, fixed by PROJECT_BOOK.md §7.1. */
export const EXPECTED_CLEAN_COUNT = 30;
/** Clean false-positive budget (PROJECT_BOOK.md §11): at most 1 of 30. */
export const CLEAN_FALSE_POSITIVE_BUDGET = 1;

export interface CleanSuiteInput {
  fixtures: ContractFixture[];
  goldens: Record<string, GoldenFile>;
  /** Captured observations keyed by fixture id (28 runnable). */
  captures: Map<string, WireObservation>;
}

export interface CleanSuiteResult {
  results: OracleVerdict[];
  /** Fixtures judged PASS (expected verdict, zero findings). */
  pass: number;
  /** Fixtures judged NOT_APPLICABLE. */
  notApplicable: number;
  /**
   * Clean fixtures that did NOT judge to their frozen expected
   * verdict (a false positive): CONTRACT_VIOLATION / HARNESS_ERROR /
   * INCONCLUSIVE on a clean fixture, or a wrong verdict class.
   */
  falsePositives: number;
  falsePositiveIds: string[];
}

/** Run the Oracle over the 30 frozen clean fixtures. */
export function runCleanSuite(input: CleanSuiteInput): CleanSuiteResult {
  const results: OracleVerdict[] = [];
  let pass = 0;
  let notApplicable = 0;
  const falsePositiveIds: string[] = [];
  const sorted = [...input.fixtures].sort((a, b) =>
    a.fixture_id < b.fixture_id ? -1 : 1,
  );
  for (const fixture of sorted) {
    const goldenFile = input.goldens[fixture.adapter_id];
    const contract: GoldenRequestContract | null =
      goldenFile === undefined
        ? null
        : (goldenFile.contracts[fixture.fixture_id] ?? null);
    const observation = input.captures.get(fixture.fixture_id) ?? null;
    const verdict = judgeFixture({ fixture, golden: contract, observation });
    results.push(verdict);
    if (verdict.verdict === "PASS") pass += 1;
    if (verdict.verdict === "NOT_APPLICABLE") notApplicable += 1;
    if (verdict.verdict !== fixture.expected.expectedVerdict) {
      falsePositiveIds.push(fixture.fixture_id);
    }
  }
  return {
    results,
    pass,
    notApplicable,
    falsePositives: falsePositiveIds.length,
    falsePositiveIds,
  };
}

export interface MutationResult {
  mutationId: string;
  adapterId: string;
  baseFixtureId: string;
  mutation: string;
  basis: string;
  expectedFindingCode: string;
  /** All finding codes the Oracle produced for the mutant. */
  foundCodes: string[];
  detected: boolean;
  verdict: string;
  findings: OracleVerdict["findings"];
  /** Synthetic basis only: the pre-mutation observation must PASS the override. */
  preMutationPass: boolean | null;
}

export interface MutationRunResult {
  results: MutationResult[];
  /** The raw Oracle verdicts, in the same order as `results`. */
  verdicts: OracleVerdict[];
  detected: number;
  total: number;
  missed: MutationResult[];
}

/** Run the Oracle over all mutation fixtures. */
export function runMutations(
  mutations: MutationFixture[],
  fixturesById: Map<string, ContractFixture>,
  goldens: Record<string, GoldenFile>,
): MutationRunResult {
  const sorted = [...mutations].sort((a, b) =>
    a.mutation_id < b.mutation_id ? -1 : 1,
  );
  const results: MutationResult[] = [];
  const verdicts: OracleVerdict[] = [];
  for (const mutation of sorted) {
    const fixture = fixturesById.get(mutation.base_fixture_id);
    if (fixture === undefined) {
      throw new Error(
        `mutation ${mutation.mutation_id}: base fixture ${mutation.base_fixture_id} not found`,
      );
    }
    const goldenFile = goldens[fixture.adapter_id];
    if (goldenFile === undefined) {
      throw new Error(
        `mutation ${mutation.mutation_id}: no golden file for adapter ${fixture.adapter_id}`,
      );
    }
    const frozenContract =
      goldenFile.contracts[fixture.fixture_id] ?? null;
    const contract = mutation.contract_override ?? frozenContract;
    const skipAssertions = mutation.contract_override !== undefined;
    const verdict = judgeFixture({
      fixture,
      golden: contract,
      observation: mutation.observation,
      skipAssertions,
    });
    // T013/F-06: one code per fault in the reported list. The Oracle
    // itself keeps one finding per (code, path, kind), so a single
    // fault can legitimately produce the same code at two paths (the
    // ANTHROPIC-JSONTOOL-NOT-FORCED-01 mutant: the fixture assertion
    // and the golden body diff each report TOOL_NOT_FORCED). The
    // verdict's findings are untouched — both paths stay as evidence
    // — but the code list is a set, not a multiset.
    const foundCodes = [...new Set(verdict.findings.map((f) => f.code))];
    verdicts.push(verdict);
    let preMutationPass: boolean | null = null;
    if (mutation.pre_mutation_observation !== undefined) {
      const preVerdict = judgeFixture({
        fixture,
        golden: contract,
        observation: mutation.pre_mutation_observation,
        skipAssertions,
      });
      preMutationPass =
        preVerdict.verdict === fixture.expected.expectedVerdict &&
        preVerdict.findings.length === 0;
    }
    results.push({
      mutationId: mutation.mutation_id,
      adapterId: mutation.adapter_id,
      baseFixtureId: mutation.base_fixture_id,
      mutation: mutation.mutation,
      basis: mutation.basis,
      expectedFindingCode: mutation.expected_finding_code,
      foundCodes,
      detected:
        foundCodes.includes(mutation.expected_finding_code) &&
        verdict.verdict === "CONTRACT_VIOLATION" &&
        (preMutationPass ?? true),
      verdict: verdict.verdict,
      findings: verdict.findings,
      preMutationPass,
    });
  }
  const detected = results.filter((r) => r.detected).length;
  return {
    results,
    verdicts,
    detected,
    total: results.length,
    missed: results.filter((r) => !r.detected),
  };
}

/** Load the frozen T004/T005/T006 capture files into a fixture-id map. */
export function loadFrozenCaptures(
  captureFiles: string[],
): Map<string, WireObservation> {
  const captures = new Map<string, WireObservation>();
  for (const file of captureFiles) {
    const parsed = JSON.parse(readFileSync(file, "utf-8")) as {
      verdicts: Array<{ fixture_id: string; wire?: WireObservation }>;
    };
    for (const verdict of parsed.verdicts) {
      if (verdict.wire === undefined || verdict.wire === null) continue;
      if (captures.has(verdict.fixture_id)) {
        throw new Error(
          `duplicate frozen capture for fixture ${verdict.fixture_id} in ${file}`,
        );
      }
      captures.set(verdict.fixture_id, verdict.wire);
    }
  }
  return captures;
}

/** Load every frozen input from the project tree (paths are absolute). */
export function loadProjectInputs(projectRoot: string): {
  fixtures: ContractFixture[];
  goldens: Record<string, GoldenFile>;
  captures: Map<string, WireObservation>;
  mutations: MutationFixture[];
  fixtureFailures: Array<{ fixtureId: string; errors: string[] }>;
  mutationFailures: Array<{ mutationId: string; errors: string[] }>;
} {
  const cleanDir = join(projectRoot, "05_tests", "fixtures", "clean");
  const { fixtures, failures: fixtureFailures } =
    loadCleanFixtures(cleanDir);
  const goldens: Record<string, GoldenFile> = {};
  for (const adapterId of [
    "openai-node",
    "vercel-ai-anthropic",
    "litellm-zai",
  ] as const) {
    const { golden, result } = loadGoldenFile(
      join(projectRoot, "05_tests", "golden", `${adapterId}.json`),
    );
    if (!result.ok) {
      throw new Error(
        `golden file ${adapterId}.json is invalid: ${result.errors.join("; ")}`,
      );
    }
    goldens[adapterId] = golden;
  }
  const captures = loadFrozenCaptures([
    join(
      projectRoot,
      "07_evidence",
      "t004",
      "openai-adapter-captures.json",
    ),
    join(
      projectRoot,
      "07_evidence",
      "t005",
      "vercel-anthropic-adapter-captures.json",
    ),
    join(
      projectRoot,
      "07_evidence",
      "t006",
      "litellm-adapter-captures.json",
    ),
  ]);
  const { mutations, failures: mutationFailures } = loadMutationFixtures(
    join(projectRoot, "05_tests", "fixtures", "mutations"),
  );
  return {
    fixtures,
    goldens,
    captures,
    mutations,
    fixtureFailures,
    mutationFailures,
  };
}

/** SHA-256 over the canonical JSON of a run's verdicts. */
export function canonicalRunHash(verdicts: OracleVerdict[]): string {
  const canonical = canonicalize(
    verdicts.map((v) => ({
      adapterId: v.adapterId,
      fixtureId: v.fixtureId,
      mode: v.mode,
      verdict: v.verdict,
      findings: v.findings,
      normalizedCategory: v.normalizedCategory,
      adapterClaim: v.adapterClaim,
      resolution: v.resolution,
    })),
  );
  return createHash("sha256").update(canonical, "utf-8").digest("hex");
}
