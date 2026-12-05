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
