/**
 * P040 ProviderContract — entry point (T001 skeleton).
 *
 * The real runners, oracle, CLI and UI land in T002–T010. This module only
 * proves the TypeScript skeleton compiles under `strict: true` and exposes
 * the frozen spec identity. No network access, no real model, no real key.
 */

export const PROVIDER_CONTRACT_VERSION = "1.0.0";
export const PROJECT_ID = "P040";
export const REPORT_SCHEMA_VERSION = "provider-contract.report/v1";
export const FIXTURE_SCHEMA_VERSION = "provider-contract.fixture/v1";

/**
 * Canonical identity / intent / capability types live in
 * `src/core/types.ts` (frozen by T003). Re-exported here so there is
 * exactly one definition of each.
 */
export {
  ADAPTER_IDS,
  OUTPUT_MODES,
  SPEC_VERSION,
} from "./core/types.js";
export type { AdapterId, OutputMode } from "./core/types.js";
