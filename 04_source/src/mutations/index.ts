/**
 * P040 ProviderContract — mutations public surface (T008).
 */

export {
  loadMutationFixtures,
  MUTATION_SCHEMA_VERSION,
  validateMutationFixture,
} from "./mutation-schema.js";
export type {
  LoadedMutations,
  MutationBasis,
  MutationFixture,
  MutationTransform,
  MutationValidationResult,
} from "./mutation-schema.js";
export {
  canonicalRunHash,
  CLEAN_FALSE_POSITIVE_BUDGET,
  EXPECTED_CLEAN_COUNT,
  EXPECTED_MUTATION_COUNT,
  loadFrozenCaptures,
  loadProjectInputs,
  runCleanSuite,
  runMutations,
} from "./mutation-runner.js";
export type {
  CleanSuiteInput,
  CleanSuiteResult,
  MutationResult,
  MutationRunResult,
} from "./mutation-runner.js";
