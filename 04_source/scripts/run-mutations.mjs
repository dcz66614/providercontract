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
