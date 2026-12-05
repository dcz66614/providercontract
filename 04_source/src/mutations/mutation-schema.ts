/**
 * P040 ProviderContract — mutation fixture schema + loader (T008).
 *
 * One mutation fixture (PROJECT_BOOK.md §6.6) is a fixed, deterministic
 * fault: a base clean fixture, a mutated `WireObservation`, and the one
 * finding code the Oracle must produce for it. The mutated observation
 * is stored inline (not generated at run time) so the mutation suite
 * is self-contained and byte-for-byte reproducible; the `transform`
 * field records how the observation was derived from the frozen
 * capture it is based on (see `scripts/build-mutation-fixtures.mjs`,
 * the generator that built these files from the T004–T006 captures).
 *
 * Two bases exist:
 * - `capture-transform`: the observation is the frozen T004/T005/T006
 *   capture of the base fixture with one transform applied.
 * - `synthetic`: the observation is hand-built, because no real
 *   capture can exhibit the fault. Only one mutation uses this:
 *   ANTHROPIC-NATIVE-MISSING-BETA-01 (ADR-002/ADR-007 — the pinned
 *   `@ai-sdk/anthropic` 4.0.114 never sends `anthropic-beta` on the
 *   native path, so removing it from a real capture is a no-op). It
 *   carries a `contract_override` (the frozen native contract plus
 *   the beta header the book presumes) and a
 *   `pre_mutation_observation` (the beta-carrying request, which must
 *   PASS the override contract) so the detector is proven to fire on
 *   the difference, not on the fixture. The frozen golden is never
 *   touched by an override.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { ADAPTER_IDS, type AdapterId } from "../core/types.js";
import type { GoldenRequestContract, WireObservation } from "../core/types.js";

/** Schema version for mutation fixtures. */
export const MUTATION_SCHEMA_VERSION = "provider-contract.mutation/v1";

/** How the mutated observation was derived. */
export type MutationBasis = "capture-transform" | "synthetic";

/** One recorded transform step (audit trail, not executed at run time). */
export interface MutationTransform {
  op: string;
  path?: string;
  /** Destination path for a "move-path" step. */
  to?: string;
  value?: unknown;
  /** Steps of a "multi" transform, in application order. */
  steps?: MutationTransform[];
  note?: string;
}

/** One fixed mutation fixture. */
export interface MutationFixture {
  schema_version: "provider-contract.mutation/v1";
  mutation_id: string;
  adapter_id: AdapterId;
  base_fixture_id: string;
  mutation: string;
  description: string;
  basis: MutationBasis;
  transform: MutationTransform;
  expected_finding_code: string;
  observation: WireObservation;
  /** Override golden contract (synthetic basis only). */
  contract_override?: GoldenRequestContract;
  /** Why the override exists (required when contract_override is set). */
  contract_override_reason?: string;
  /** Pre-mutation observation (synthetic basis only; must PASS the override). */
  pre_mutation_observation?: WireObservation;
}

export interface MutationValidationResult {
  ok: boolean;
  errors: string[];
}

const MUTATION_ID_PATTERN = /^[A-Z0-9]+(-[A-Z0-9]+)*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** Validate one parsed mutation fixture value. */
export function validateMutationFixture(value: unknown): MutationValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) {
    return { ok: false, errors: ["mutation fixture: must be a JSON object"] };
  }
  if (value["schema_version"] !== MUTATION_SCHEMA_VERSION) {
    errors.push(
      `schema_version: must be "${MUTATION_SCHEMA_VERSION}" (got ${JSON.stringify(value["schema_version"])})`,
    );
  }
  const mutationId = value["mutation_id"];
  if (!isNonEmptyString(mutationId)) {
    errors.push("mutation_id: must be a non-empty string");
  } else if (!MUTATION_ID_PATTERN.test(mutationId)) {
    errors.push(
      `mutation_id: "${mutationId}" must match ${MUTATION_ID_PATTERN.source}`,
    );
  }
  const adapterId = value["adapter_id"];
  if (
    typeof adapterId !== "string" ||
    !(ADAPTER_IDS as readonly string[]).includes(adapterId)
  ) {
    errors.push(
      `adapter_id: must be one of ${ADAPTER_IDS.join(", ")} (got ${JSON.stringify(adapterId)})`,
    );
  }
  if (!isNonEmptyString(value["base_fixture_id"])) {
    errors.push("base_fixture_id: must be a non-empty string");
  }
  if (!isNonEmptyString(value["mutation"])) {
    errors.push("mutation: must be a non-empty string");
  }
  if (!isNonEmptyString(value["description"])) {
    errors.push("description: must be a non-empty string");
  }
  if (
    value["basis"] !== "capture-transform" &&
    value["basis"] !== "synthetic"
  ) {
    errors.push(
      `basis: must be "capture-transform" or "synthetic" (got ${JSON.stringify(value["basis"])})`,
    );
  }
  const transform = value["transform"];
  if (!isRecord(transform) || !isNonEmptyString(transform["op"])) {
    errors.push("transform: must be an object with a non-empty op");
  }
  if (!isNonEmptyString(value["expected_finding_code"])) {
    errors.push("expected_finding_code: must be a non-empty string");
  }
  const observation = value["observation"];
  if (!isRecord(observation)) {
    errors.push("observation: must be a WireObservation object");
  } else {
    if (typeof observation["adapterId"] !== "string") {
      errors.push("observation.adapterId: must be a string");
    }
    if (typeof observation["fixtureId"] !== "string") {
      errors.push("observation.fixtureId: must be a string");
    }
    if (typeof observation["method"] !== "string") {
      errors.push("observation.method: must be a string");
    }
    if (typeof observation["path"] !== "string") {
      errors.push("observation.path: must be a string");
    }
    if (!isRecord(observation["headers"])) {
      errors.push("observation.headers: must be an object");
    }
    if (typeof observation["responseStatus"] !== "number") {
      errors.push("observation.responseStatus: must be a number");
    }
    if (!("requestBody" in observation) || !("responseBody" in observation)) {
      errors.push(
        "observation: must carry requestBody and responseBody (null is allowed for neither; use an explicit value)",
      );
    }
  }
  if (value["contract_override"] !== undefined) {
    const override = value["contract_override"];
    if (!isRecord(override)) {
      errors.push("contract_override: must be an object");
    } else {
      if (!isNonEmptyString(override["method"])) {
        errors.push("contract_override.method: must be a non-empty string");
      }
      if (
        !isNonEmptyString(override["path"]) ||
        !(override["path"] as string).startsWith("/")
      ) {
        errors.push("contract_override.path: must start with \"/\"");
      }
      if (!isRecord(override["body"])) {
        errors.push("contract_override.body: must be an object");
      }
    }
    if (!isNonEmptyString(value["contract_override_reason"])) {
      errors.push(
        "contract_override_reason: required when contract_override is set",
      );
    }
  }
  if (
    value["basis"] === "synthetic" &&
    value["contract_override"] === undefined
  ) {
    errors.push(
      "synthetic basis requires a contract_override (the frozen golden cannot exhibit the fault)",
    );
  }
  if (
    value["basis"] === "synthetic" &&
    value["pre_mutation_observation"] === undefined
  ) {
    errors.push(
      "synthetic basis requires a pre_mutation_observation (the un-mutated request must PASS the override contract)",
    );
  }
  if (
    value["basis"] === "capture-transform" &&
    (value["contract_override"] !== undefined ||
      value["pre_mutation_observation"] !== undefined)
  ) {
    errors.push(
      "capture-transform basis must not carry contract_override or pre_mutation_observation",
    );
  }
  return { ok: errors.length === 0, errors };
}

export interface LoadedMutations {
  mutations: MutationFixture[];
  failures: Array<{ mutationId: string; errors: string[] }>;
}

/**
 * Load and validate every `*.json` mutation fixture in a directory.
 * Duplicate `mutation_id`s are a failure. Exactly 18 are expected;
 * the count is enforced by the caller (the mutation runner).
 */
export function loadMutationFixtures(directory: string): LoadedMutations {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .sort();
  const mutations: MutationFixture[] = [];
  const failures: LoadedMutations["failures"] = [];
  const seenIds = new Set<string>();
  for (const file of files) {
    const raw = readFileSync(join(directory, file), "utf-8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch (error) {
      failures.push({
        mutationId: file,
        errors: [`${file}: invalid JSON (${(error as Error).message})`],
      });
      continue;
    }
    const result = validateMutationFixture(parsed);
    const id =
      isRecord(parsed) && typeof parsed["mutation_id"] === "string"
        ? parsed["mutation_id"]
        : file;
    if (seenIds.has(id)) {
      result.errors.push(`mutation_id: "${id}" is duplicated`);
    }
    seenIds.add(id);
    if (!result.ok) {
      failures.push({ mutationId: id, errors: result.errors });
      continue;
    }
    mutations.push(parsed as MutationFixture);
  }
  return { mutations, failures };
}
