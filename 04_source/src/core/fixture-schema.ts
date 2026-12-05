/**
 * P040 ProviderContract — fixture schema + validator (T003).
 *
 * Freezes the `ContractFixture` contract (IMPLEMENTATION_PLAN.md §4.2)
 * and validates every clean fixture structurally, including the frozen
 * capability profile from `core/types.ts`. The validator is deliberately
 * hand-written and dependency-free: it must run in `npm run test:fixtures`
 * with no new packages.
 *
 * Two extensions beyond plan §4.2, both additive and documented in
 * 00_control/DECISIONS.md (ADR-003):
 * - `expected.reason`: free-text reason, REQUIRED for
 *   EXPLICIT_UNSUPPORTED / CONDITIONAL / NOT_APPLICABLE fixtures so an
 *   unsupported combination is never silently declared.
 * - `expected.expectedVerdict`: the clean-fixture outcome
 *   (PASS | EXPECTED_UNSUPPORTED | NOT_APPLICABLE), matching
 *   PROJECT_BOOK.md §7.1 ("each fixture has ... expected_verdict").
 *   It must agree with `expected.capability` (see validation rules).
 * The book example (§7.2) spells the response reference
 * `synthetic_response_id` (snake_case); the plan §4.2 interface spells
 * it `syntheticResponseId` (camelCase). The plan is the contract, so
 * camelCase is enforced here.
 *
 * Validation rules enforced here (structural only — wire behaviour is
 * the oracle's job in T008):
 * 1. `schema_version` is exactly `provider-contract.fixture/v1`.
 * 2. `fixture_id` is unique (checked by the loader) and matches
 *    `^[A-Z0-9]+(-[A-Z0-9]+)*$`.
 * 3. `adapter_id` / `mode` are in the frozen sets; `model_profile` is
 *    the frozen profile for that adapter.
 * 4. `intent.schema` uses only the §6.4 keyword subset (checked
 *    recursively through `properties` / `items`).
 * 5. `json_schema` mode requires `intent.schema`; `json_object` mode
 *    forbids it (a JSON-syntax-only request carries no schema).
 * 6. `expected.capability` is in the frozen capability profile for
 *    that adapter × mode.
 * 7. CONDITIONAL / EXPLICIT_UNSUPPORTED / NOT_APPLICABLE fixtures must
 *    carry `expected.reason`.
 * 8. `expected.expectedVerdict` agrees with the capability:
 *    NOT_APPLICABLE → NOT_APPLICABLE, EXPLICIT_UNSUPPORTED →
 *    EXPECTED_UNSUPPORTED, anything else → PASS.
 * 9. NOT_APPLICABLE fixtures carry no request assertions (no request
 *    is ever made); every other fixture carries at least one.
 * 10. Every request assertion is well-formed for its kind.
 * 11. `expected.responseClass` is one of the §6.5 classes.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  ADAPTER_IDS,
  CAPABILITY_KINDS,
  CAPABILITY_PROFILE,
  FIXTURE_SCHEMA_VERSION,
  GOLDEN_SCHEMA_VERSION,
  MODEL_PROFILES,
  OUTPUT_MODES,
  RESPONSE_CLASSES,
  SUPPORTED_SCHEMA_KEYWORDS,
} from "./types.js";
import type {
  AdapterId,
  CapabilityKind,
  ExpectedVerdict,
  GoldenFile,
  OutputMode,
  RequestAssertion,
  ResponseClass,
} from "./types.js";

/** The fixture contract (IMPLEMENTATION_PLAN.md §4.2 + ADR-003 extensions). */
export interface ContractFixture {
  schema_version: "provider-contract.fixture/v1";
  fixture_id: string;
  adapter_id: AdapterId;
  mode: OutputMode;
  model_profile: string;
  intent: {
    schemaName?: string;
    schema?: Record<string, unknown>;
    strict?: boolean;
  };
  expected: {
    capability: CapabilityKind;
    /** Required for CONDITIONAL / EXPLICIT_UNSUPPORTED / NOT_APPLICABLE. */
    reason?: string;
    requestAssertions: RequestAssertion[];
    responseClass: ResponseClass;
    /** Clean-fixture outcome; must agree with `capability` (rule 8). */
    expectedVerdict: ExpectedVerdict;
  };
  syntheticResponseId: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

const FIXTURE_ID_PATTERN = /^[A-Z0-9]+(-[A-Z0-9]+)*$/;

const ASSERTION_KINDS: ReadonlySet<string> = new Set([
  "method-equals",
  "path-equals",
  "body-path-equals",
  "body-path-deep-equals",
  "body-path-exists",
  "body-path-absent",
  "header-present",
  "header-absent",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/**
 * Recursively check a JSON Schema value against the §6.4 subset.
 * `path` is only used for readable error messages.
 */
export function validateSchemaSubset(
  schema: unknown,
  path: string,
  errors: string[],
): void {
  if (!isRecord(schema)) {
    errors.push(`${path}: schema must be an object`);
    return;
  }
  for (const key of Object.keys(schema)) {
    if (
      !(SUPPORTED_SCHEMA_KEYWORDS as readonly string[]).includes(key)
    ) {
      errors.push(
        `${path}.${key}: keyword "${key}" is outside the frozen JSON Schema subset (§6.4); ` +
          `unsupported keywords must surface as UNSUPPORTED_SCHEMA_KEYWORD, never be silently dropped`,
      );
    }
  }
  const properties = schema["properties"];
  if (isRecord(properties)) {
    for (const [name, sub] of Object.entries(properties)) {
      validateSchemaSubset(sub, `${path}.properties.${name}`, errors);
    }
  } else if (properties !== undefined) {
    errors.push(`${path}.properties: must be an object`);
  }
  if (schema["items"] !== undefined) {
    validateSchemaSubset(schema["items"], `${path}.items`, errors);
  }
  if (schema["required"] !== undefined) {
    const required = schema["required"];
    if (
      !Array.isArray(required) ||
      required.some((entry) => typeof entry !== "string")
    ) {
      errors.push(`${path}.required: must be an array of strings`);
    }
  }
}

function validateAssertion(
  assertion: unknown,
  index: number,
  errors: string[],
): void {
  const where = `expected.requestAssertions[${index}]`;
  if (!isRecord(assertion)) {
    errors.push(`${where}: assertion must be an object`);
    return;
  }
  const kind = assertion["kind"];
  if (typeof kind !== "string" || !ASSERTION_KINDS.has(kind)) {
    errors.push(
      `${where}.kind: must be one of ${[...ASSERTION_KINDS].join(", ")}`,
    );
    return;
  }
  const needsPath = [
    "body-path-equals",
    "body-path-deep-equals",
    "body-path-exists",
    "body-path-absent",
    "header-present",
    "header-absent",
  ].includes(kind);
  if (needsPath) {
    const path = assertion["path"];
    if (!isNonEmptyString(path)) {
      errors.push(`${where}.path: required for kind "${kind}"`);
    } else if (kind.startsWith("body-path") && !path.startsWith("$.")) {
      errors.push(
        `${where}.path: body paths must start with "$." (got "${path}")`,
      );
    } else if (
      kind.startsWith("header-") &&
      (path !== path.toLowerCase() || path.includes(" "))
    ) {
      errors.push(
        `${where}.path: header names must be lower-cased with no spaces (got "${path}")`,
      );
    }
  }
  const needsValue = [
    "method-equals",
    "path-equals",
    "body-path-equals",
    "body-path-deep-equals",
    "header-present",
  ].includes(kind);
  if (needsValue && assertion["value"] === undefined) {
    errors.push(`${where}.value: required for kind "${kind}"`);
  }
  if (
    assertion["note"] !== undefined &&
    typeof assertion["note"] !== "string"
  ) {
    errors.push(`${where}.note: must be a string`);
  }
}

/** Validate one parsed fixture value. Returns every structural error found. */
export function validateContractFixture(value: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) {
    return { ok: false, errors: ["fixture: must be a JSON object"] };
  }

  if (value["schema_version"] !== FIXTURE_SCHEMA_VERSION) {
    errors.push(
      `schema_version: must be "${FIXTURE_SCHEMA_VERSION}" (got ${JSON.stringify(value["schema_version"])})`,
    );
  }

  const fixtureId = value["fixture_id"];
  if (!isNonEmptyString(fixtureId)) {
    errors.push("fixture_id: must be a non-empty string");
  } else if (!FIXTURE_ID_PATTERN.test(fixtureId)) {
    errors.push(
      `fixture_id: "${fixtureId}" must match ${FIXTURE_ID_PATTERN.source}`,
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

  const mode = value["mode"];
  if (
    typeof mode !== "string" ||
    !(OUTPUT_MODES as readonly string[]).includes(mode)
  ) {
    errors.push(
      `mode: must be one of ${OUTPUT_MODES.join(", ")} (got ${JSON.stringify(mode)})`,
    );
  }

  if (
    typeof adapterId === "string" &&
    (ADAPTER_IDS as readonly string[]).includes(adapterId)
  ) {
    const expectedProfile =
      MODEL_PROFILES[adapterId as AdapterId];
    if (value["model_profile"] !== expectedProfile) {
      errors.push(
        `model_profile: must be "${expectedProfile}" for adapter "${adapterId}" (got ${JSON.stringify(value["model_profile"])})`,
      );
    }
  } else if (!isNonEmptyString(value["model_profile"])) {
    errors.push("model_profile: must be a non-empty string");
  }

  const intent = value["intent"];
  if (!isRecord(intent)) {
    errors.push("intent: must be an object");
  } else {
    if (
      intent["schemaName"] !== undefined &&
      !isNonEmptyString(intent["schemaName"])
    ) {
      errors.push("intent.schemaName: must be a non-empty string");
    }
    if (intent["strict"] !== undefined && typeof intent["strict"] !== "boolean") {
      errors.push("intent.strict: must be a boolean");
    }
    if (intent["schema"] !== undefined) {
      validateSchemaSubset(intent["schema"], "intent.schema", errors);
    }
    if (mode === "json_schema" && intent["schema"] === undefined) {
      errors.push(
        "intent.schema: required for mode json_schema (a schema request without a schema)",
      );
    }
    if (mode === "json_object" && intent["schema"] !== undefined) {
      errors.push(
        "intent.schema: must be absent for mode json_object (JSON syntax only, no schema)",
      );
    }
  }

  const expected = value["expected"];
  if (!isRecord(expected)) {
    errors.push("expected: must be an object");
  } else {
    const capability = expected["capability"];
    if (
      typeof capability !== "string" ||
      !(CAPABILITY_KINDS as readonly string[]).includes(capability)
    ) {
      errors.push(
        `expected.capability: must be one of ${CAPABILITY_KINDS.join(", ")} (got ${JSON.stringify(capability)})`,
      );
    } else if (
      typeof adapterId === "string" &&
      (ADAPTER_IDS as readonly string[]).includes(adapterId) &&
      typeof mode === "string" &&
      (OUTPUT_MODES as readonly string[]).includes(mode)
    ) {
      const allowed =
        CAPABILITY_PROFILE[adapterId as AdapterId][mode as OutputMode];
      if (!(allowed as readonly string[]).includes(capability)) {
        errors.push(
          `expected.capability: "${capability}" is not in the frozen capability profile for ` +
            `${adapterId} × ${mode} (allowed: ${allowed.join(", ")})`,
        );
      }
    }

    if (
      (capability === "CONDITIONAL" ||
        capability === "EXPLICIT_UNSUPPORTED" ||
        capability === "NOT_APPLICABLE") &&
      !isNonEmptyString(expected["reason"])
    ) {
      errors.push(
        `expected.reason: required when capability is "${capability}" — unsupported / conditional combinations must be declared with their reason, never silently dropped`,
      );
    }

    const assertions = expected["requestAssertions"];
    if (!Array.isArray(assertions)) {
      errors.push("expected.requestAssertions: must be an array");
    } else {
      if (capability === "NOT_APPLICABLE" && assertions.length > 0) {
        errors.push(
          "expected.requestAssertions: must be empty when capability is NOT_APPLICABLE (no request is ever made)",
        );
      }
      if (capability !== "NOT_APPLICABLE" && assertions.length === 0) {
        errors.push(
          "expected.requestAssertions: must not be empty unless capability is NOT_APPLICABLE",
        );
      }
      assertions.forEach((assertion, index) => {
        validateAssertion(assertion, index, errors);
      });
    }

    const responseClass = expected["responseClass"];
    if (
      typeof responseClass !== "string" ||
      !(RESPONSE_CLASSES as readonly string[]).includes(responseClass)
    ) {
      errors.push(
        `expected.responseClass: must be one of ${RESPONSE_CLASSES.join(", ")} (got ${JSON.stringify(responseClass)})`,
      );
    }

    const expectedVerdict = expected["expectedVerdict"];
    const verdictByCapability: Record<string, ExpectedVerdict> = {
      NOT_APPLICABLE: "NOT_APPLICABLE",
      EXPLICIT_UNSUPPORTED: "EXPECTED_UNSUPPORTED",
    };
    if (
      typeof expectedVerdict !== "string" ||
      !["PASS", "EXPECTED_UNSUPPORTED", "NOT_APPLICABLE"].includes(
        expectedVerdict,
      )
    ) {
      errors.push(
        `expected.expectedVerdict: must be PASS | EXPECTED_UNSUPPORTED | NOT_APPLICABLE (got ${JSON.stringify(expectedVerdict)})`,
      );
    } else if (typeof capability === "string") {
      const requiredVerdict =
        verdictByCapability[capability] ?? "PASS";
      if (expectedVerdict !== requiredVerdict) {
        errors.push(
          `expected.expectedVerdict: capability "${capability}" requires verdict "${requiredVerdict}" (got "${expectedVerdict}")`,
        );
      }
    }
  }

  if (!isNonEmptyString(value["syntheticResponseId"])) {
    errors.push("syntheticResponseId: must be a non-empty string");
  }

  return { ok: errors.length === 0, errors };
}

/** Validate one parsed golden file value (structure only; cross-checks live in the test). */
export function validateGoldenFile(value: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) {
    return { ok: false, errors: ["golden file: must be a JSON object"] };
  }
  if (value["schema_version"] !== GOLDEN_SCHEMA_VERSION) {
    errors.push(
      `schema_version: must be "${GOLDEN_SCHEMA_VERSION}" (got ${JSON.stringify(value["schema_version"])})`,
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
  } else if (value["model_profile"] !== MODEL_PROFILES[adapterId as AdapterId]) {
    errors.push(
      `model_profile: must be "${MODEL_PROFILES[adapterId as AdapterId]}" for adapter "${adapterId}"`,
    );
  }
  const sdk = value["sdk"];
  if (
    !isRecord(sdk) ||
    !isNonEmptyString(sdk["name"]) ||
    !isNonEmptyString(sdk["version"])
  ) {
    errors.push("sdk: must be an object with non-empty name and version");
  }
  const responses = value["syntheticResponses"];
  if (!isRecord(responses) || Object.keys(responses).length === 0) {
    errors.push("syntheticResponses: must be a non-empty object");
  } else {
    for (const [id, response] of Object.entries(responses)) {
      if (!isRecord(response)) {
        errors.push(`syntheticResponses.${id}: must be an object`);
        continue;
      }
      const status = response["status"];
      if (
        typeof status !== "number" ||
        !Number.isInteger(status) ||
        status < 100 ||
        status > 599
      ) {
        errors.push(`syntheticResponses.${id}.status: must be an HTTP status code`);
      }
      if (!isRecord(response["body"])) {
        errors.push(`syntheticResponses.${id}.body: must be an object`);
      }
    }
  }
  const contracts = value["contracts"];
  if (!isRecord(contracts) || Object.keys(contracts).length === 0) {
    errors.push("contracts: must be a non-empty object");
  } else {
    for (const [fixtureId, contract] of Object.entries(contracts)) {
      if (contract === null) {
        continue; // NOT_APPLICABLE fixture: no request is ever made.
      }
      if (!isRecord(contract)) {
        errors.push(`contracts.${fixtureId}: must be an object or null`);
        continue;
      }
      if (!isNonEmptyString(contract["method"])) {
        errors.push(`contracts.${fixtureId}.method: must be a non-empty string`);
      }
      if (
        !isNonEmptyString(contract["path"]) ||
        !(contract["path"] as string).startsWith("/")
      ) {
        errors.push(`contracts.${fixtureId}.path: must start with "/"`);
      }
      if (!isRecord(contract["body"])) {
        errors.push(`contracts.${fixtureId}.body: must be an object`);
      }
      if (contract["headers"] !== undefined) {
        const headers = contract["headers"];
        if (!isRecord(headers)) {
          errors.push(`contracts.${fixtureId}.headers: must be an object`);
        } else {
          for (const name of Object.keys(headers)) {
            if (name !== name.toLowerCase() || typeof headers[name] !== "string") {
              errors.push(
                `contracts.${fixtureId}.headers.${name}: names must be lower-cased, values strings`,
              );
            }
          }
        }
      }
      if (contract["absentHeaders"] !== undefined) {
        const absent = contract["absentHeaders"];
        if (
          !Array.isArray(absent) ||
          absent.some((name) => typeof name !== "string")
        ) {
          errors.push(`contracts.${fixtureId}.absentHeaders: must be an array of strings`);
        }
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

export interface LoadedFixtures {
  fixtures: ContractFixture[];
  /** Fixture ids that failed validation, with their errors. */
  failures: Array<{ fixtureId: string; errors: string[] }>;
}

/**
 * Load and validate every `*.json` fixture in a directory.
 * Duplicate `fixture_id`s are a failure, not a warning: the count is
 * fixed at 30 and ids must be unique (PROJECT_BOOK.md §7.1).
 */
export function loadCleanFixtures(directory: string): LoadedFixtures {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .sort();
  const fixtures: ContractFixture[] = [];
  const failures: LoadedFixtures["failures"] = [];
  const seenIds = new Set<string>();
  for (const file of files) {
    const raw = readFileSync(join(directory, file), "utf-8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch (error) {
      failures.push({
        fixtureId: file,
        errors: [`${file}: invalid JSON (${(error as Error).message})`],
      });
      continue;
    }
    const result = validateContractFixture(parsed);
    const id =
      isRecord(parsed) && typeof parsed["fixture_id"] === "string"
        ? parsed["fixture_id"]
        : file;
    if (seenIds.has(id)) {
      result.errors.push(`fixture_id: "${id}" is duplicated`);
    }
    seenIds.add(id);
    if (!result.ok) {
      failures.push({ fixtureId: id, errors: result.errors });
      continue;
    }
    fixtures.push(parsed as ContractFixture);
  }
  return { fixtures, failures };
}

/** Load and validate one golden file. Throws on unreadable JSON. */
export function loadGoldenFile(path: string): {
  golden: GoldenFile;
  result: ValidationResult;
} {
  const parsed = JSON.parse(readFileSync(path, "utf-8")) as unknown;
  return {
    golden: parsed as GoldenFile,
    result: validateGoldenFile(parsed),
  };
}
