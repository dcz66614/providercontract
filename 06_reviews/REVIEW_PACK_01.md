# P040 REVIEW_PACK_01 — core types, fixture schema, Oracle, diff, mutations, report schema

Indexed commit: `fae1070` (P040 source freeze; the final freeze differs only in the three generated review artifacts).
All file contents below are byte-exact copies from that commit
(`git show <commit>:<path>`), with no truncation. Each file carries
its SHA-256 (of the committed bytes) and size.
Files added by T012 itself (`scripts/verify-release.mjs`, the `verify:release`
line in `package.json`) are reviewed in
`06_reviews/independent-review/REVIEW_REPORT.md` §8 and listed in the
REVIEW_INDEX appendix; `verify-release.mjs` is NOT embedded in these packs
(T012's pack design, kept unchanged by FIX-INDEX) but IS hashed as a row
in REVIEW_INDEX.md at its frozen bytes.

Files in this pack: 76

## 04_source/src/core/types.ts

- SHA-256: `09810744ccc13015c641bcaaeadeb72c5c2de0f61bde5a9b6cd6484ff21534ba`
- Bytes: 11106

START FILE: 04_source/src/core/types.ts
```ts
/**
 * P040 ProviderContract — canonical contract types (T003).
 *
 * Frozen by T003 against PROJECT_BOOK.md 1.0.0 (§3–§7) and
 * IMPLEMENTATION_PLAN.md §4.2–§4.4. These types are the single source of
 * truth for intent, capability, fixture, golden-contract and report
 * shapes. Later tasks (T004–T006 adapters, T008 oracle) must use them as
 * given; any change needs an ADR and a re-run of `npm run test:fixtures`.
 *
 * Grounding notes (see 00_control/DECISIONS.md ADR-001 / ADR-002):
 * - `litellm-zai` + `json_schema` is CONDITIONAL: the book (§3.3) allows
 *   either a supported tool fallback or an explicit unsupported outcome.
 *   The three allowed resolutions are recorded on the fixture, never
 *   guessed by the oracle.
 * - `vercel-ai-anthropic` has no `json_object`-only output mode in the
 *   pinned SDKs (`ai` 7.1.0 + `@ai-sdk/anthropic` 4.0.114): those
 *   combinations are NOT_APPLICABLE, declared explicitly.
 * - The pinned Anthropic provider sent NO `anthropic-beta` header on the
 *   native `json_schema` path in S0; the golden asserts its absence.
 *
 * No real model, no real API key, no egress. All data synthetic.
 */

/** Spec identity — also re-exported from `src/index.ts`. */
export const SPEC_VERSION = "1.0.0";
export const PROJECT_ID = "P040";
export const FIXTURE_SCHEMA_VERSION = "provider-contract.fixture/v1";
export const GOLDEN_SCHEMA_VERSION = "provider-contract.golden/v1";
export const REPORT_SCHEMA_VERSION = "provider-contract.report/v1";

/** Adapters fixed by PROJECT_BOOK.md §3.1 — no others are in scope for MVP. */
export const ADAPTER_IDS = [
  "litellm-zai",
  "vercel-ai-anthropic",
  "openai-node",
] as const;

export type AdapterId = (typeof ADAPTER_IDS)[number];

/** Structured-output modes fixed by PROJECT_BOOK.md §0.1.5. */
export const OUTPUT_MODES = [
  "json_schema",
  "json_object",
  "json_tool",
] as const;

export type OutputMode = (typeof OUTPUT_MODES)[number];

/**
 * Capability kinds (PROJECT_BOOK.md §3.3, §6.1).
 * - NATIVE: the adapter maps the intent to the provider's native
 *   structured-output mechanism.
 * - EMULATED_TOOL: the intent is carried by a forced tool call.
 * - EXPLICIT_UNSUPPORTED: the adapter/provider refuses the mode with a
 *   clear error.
 * - CONDITIONAL: more than one of the above is a legitimate outcome and
 *   the fixture must name the allowed resolutions (never guessed).
 * - NOT_APPLICABLE: the adapter does not expose this mode at all.
 */
export const CAPABILITY_KINDS = [
  "NATIVE",
  "EMULATED_TOOL",
  "EXPLICIT_UNSUPPORTED",
  "CONDITIONAL",
  "NOT_APPLICABLE",
] as const;

export type CapabilityKind = (typeof CAPABILITY_KINDS)[number];

/**
 * Frozen capability profile: the allowed `expected.capability` values for
 * every adapter × mode. `fixture-schema.ts` enforces this table, so a
 * fixture can never silently claim a capability the profile forbids.
 *
 * - openai-node: all three modes are native OpenAI Chat Completions
 *   mechanisms (`json_tool` is a forced function call, hence
 *   EMULATED_TOOL by the book's definition of the mode).
 * - vercel-ai-anthropic: native `output_config.format` for `json_schema`;
 *   `jsonTool` fallback for `json_tool`; no `json_object`-only mode is
 *   exposed by the pinned AI SDK, so it is NOT_APPLICABLE.
 * - litellm-zai: `json_object` passes `response_format` through intact
 *   (observed in S0); `json_tool` is a forced tool call; `json_schema`
 *   is CONDITIONAL per ADR-001 (book §3.3 allows a supported tool
 *   fallback or an explicit unsupported outcome; silent drop is a
 *   CONTRACT_VIOLATION in every case).
 */
export const CAPABILITY_PROFILE: Record<
  AdapterId,
  Record<OutputMode, readonly CapabilityKind[]>
> = {
  "openai-node": {
    json_schema: ["NATIVE"],
    json_object: ["NATIVE"],
    json_tool: ["EMULATED_TOOL"],
  },
  "vercel-ai-anthropic": {
    json_schema: ["NATIVE"],
    json_object: ["NOT_APPLICABLE"],
    json_tool: ["EMULATED_TOOL"],
  },
  "litellm-zai": {
    json_schema: ["CONDITIONAL"],
    json_object: ["NATIVE"],
    json_tool: ["EMULATED_TOOL"],
  },
} as const;

/**
 * Allowed resolutions of the CONDITIONAL `litellm-zai` + `json_schema`
 * capability (ADR-001). A fixture with capability CONDITIONAL must list
 * its allowed resolutions in `expected.reason`; the oracle (T008) may
 * only accept one of them. Silent parameter drop is not listed here and
 * is always a CONTRACT_VIOLATION.
 */
export const LITELLM_JSON_SCHEMA_ALLOWED_RESOLUTIONS = [
  "NATIVE_PASSTHROUGH",
  "EMULATED_TOOL_FALLBACK",
  "EXPLICIT_UNSUPPORTED",
] as const;

export type LitellmJsonSchemaResolution =
  (typeof LITELLM_JSON_SCHEMA_ALLOWED_RESOLUTIONS)[number];

/** Test model identifiers (PROJECT_BOOK.md §3.2). Synthetic request fields only. */
export const MODEL_PROFILES: Record<AdapterId, string> = {
  "litellm-zai": "zai/glm-5.3",
  "vercel-ai-anthropic": "claude-sonnet-4-5-20250929",
  "openai-node": "gpt-4o-mini",
};

/**
 * The single synthetic user prompt every adapter run uses for fixture
 * calls, so golden request bodies are comparable across adapters.
 * T004–T006 must send exactly this prompt for fixture runs.
 */
export const SYNTHETIC_USER_PROMPT = "Answer with JSON.";

/** Unified structured-output intent (PROJECT_BOOK.md §6.1). */
export interface StructuredOutputIntent {
  intentId: string;
  mode: OutputMode;
  schemaName?: string;
  schema?: Record<string, unknown>;
  strict?: boolean;
  description?: string;
  /** Test model identifier; a request field only, never sent to a real service. */
  modelProfile: string;
}

/**
 * JSON Schema subset supported by MVP fixtures (PROJECT_BOOK.md §6.4).
 * Any other keyword must surface as UNSUPPORTED_SCHEMA_KEYWORD, never be
 * silently dropped or claimed as supported.
 */
export const SUPPORTED_SCHEMA_KEYWORDS = [
  "type",
  "properties",
  "required",
  "additionalProperties",
  "items",
  "enum",
  "minimum",
  "maximum",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "title",
  "description",
] as const;

export type SupportedSchemaKeyword =
  (typeof SUPPORTED_SCHEMA_KEYWORDS)[number];

/** Response / error classes (PROJECT_BOOK.md §6.5). */
export const RESPONSE_CLASSES = [
  "STRUCTURED_TEXT",
  "JSON_OBJECT_TEXT",
  "TOOL_ARGUMENTS",
  "REFUSAL",
  "INCOMPLETE",
  "PROVIDER_ERROR",
  "EXPLICIT_UNSUPPORTED",
  "ADAPTER_PARSE_ERROR",
  "HARNESS_ERROR",
] as const;

export type ResponseClass = (typeof RESPONSE_CLASSES)[number];

/**
 * One request assertion. Assertions are the machine-readable form of the
 * adapter-specific golden contract (PROJECT_BOOK.md §6.3): the oracle
 * (T008) evaluates them against the captured wire request, never by
 * comparing vendor bodies to each other.
 *
 * - method-equals / path-equals: exact HTTP method / path.
 * - body-path-equals: strict (`===`, type-sensitive) equality at a
 *   JSON path (`$.response_format.type`).
 * - body-path-deep-equals: deep equality at a JSON path (objects are
 *   compared key-order-insensitively, arrays order-sensitively).
 * - body-path-exists / body-path-absent: presence / absence at a path.
 * - header-present: header present (name lower-cased) with this exact
 *   value; header names are case-insensitive, values are strict.
 * - header-absent: header must not be sent at all.
 */
export type RequestAssertionKind =
  | "method-equals"
  | "path-equals"
  | "body-path-equals"
  | "body-path-deep-equals"
  | "body-path-exists"
  | "body-path-absent"
  | "header-present"
  | "header-absent";

export interface RequestAssertion {
  kind: RequestAssertionKind;
  /** JSON path (`$.a.b`) for body kinds; lower-cased header name for header kinds. */
  path?: string;
  /** Expected value. Required for *-equals and header-present. */
  value?: unknown;
  /** Why this assertion exists (free text, kept with the fixture). */
  note?: string;
}

/** Expected clean-fixture outcome. Clean fixtures never expect a failure verdict. */
export type ExpectedVerdict = "PASS" | "EXPECTED_UNSUPPORTED" | "NOT_APPLICABLE";

/** Verdicts the oracle may assign (PROJECT_BOOK.md §5.2). */
export type FixtureVerdict =
  | "PASS"
  | "CONTRACT_VIOLATION"
  | "EXPECTED_UNSUPPORTED"
  | "NOT_APPLICABLE"
  | "HARNESS_ERROR"
  | "INCONCLUSIVE";

/** Real SDK observation (PROJECT_BOOK.md §6.2). */
export interface WireObservation {
  adapterId: string;
  fixtureId: string;
  method: string;
  path: string;
  /** Allowlisted header values only; credential headers are never stored. */
  headers: Record<string, string>;
  requestBody: unknown;
  responseStatus: number;
  responseBody: unknown;
  normalizedResult?: unknown;
  normalizedError?: {
    category: string;
    code?: string;
    messageClass?: string;
  };
}

/** One oracle finding (IMPLEMENTATION_PLAN.md §4.3). */
export type DiffKind = "MISSING" | "UNEXPECTED" | "VALUE_CHANGED" | "TYPE_CHANGED";

export interface Finding {
  code: string;
  path: string;
  kind: DiffKind;
  expected: string;
  actual: string | null;
  fixture_id: string;
  adapter_id: string;
}

/** Report schema `provider-contract.report/v1` (PROJECT_BOOK.md §7.3–§7.4). */
export interface ProviderContractReport {
  schema_version: "provider-contract.report/v1";
  run_id: string;
  generatedAtUtc: string;
  status: FixtureVerdict;
  adapter: {
    id: AdapterId;
    sdk_version: string;
  };
  fixture_id: string;
  findings: Finding[];
  /** Verdict counts across the whole run; per-fixture reports carry a single entry. */
  summary?: {
    total: number;
    pass: number;
    contractViolation: number;
    expectedUnsupported: number;
    notApplicable: number;
    harnessError: number;
    inconclusive: number;
  };
}

/** One synthetic provider response, as served by the loopback mock. */
export interface SyntheticResponse {
  status: number;
  /** Response headers the mock sends (synthetic only, no credentials). */
  headers?: Record<string, string>;
  body: Record<string, unknown>;
}

/**
 * Expected wire request for one fixture, as frozen in `05_tests/golden/`.
 * `null` means the fixture is NOT_APPLICABLE (no request is ever made);
 * the reason lives on the fixture's `expected.reason`.
 */
export interface GoldenRequestContract {
  method: string;
  path: string;
  /** Headers expected present, with exact values (names lower-cased). */
  headers?: Record<string, string>;
  /** Headers expected absent. */
  absentHeaders?: string[];
  /** Expected JSON request body (key order ignored, array order kept). */
  body: Record<string, unknown>;
  notes?: string;
}

/** Golden file for one adapter (`05_tests/golden/<adapter>.json`). */
export interface GoldenFile {
  schema_version: "provider-contract.golden/v1";
  adapter_id: AdapterId;
  sdk: {
    name: string;
    version: string;
  };
  model_profile: string;
  /** Synthetic responses keyed by the `syntheticResponseId` fixtures reference. */
  syntheticResponses: Record<string, SyntheticResponse>;
  /** Expected wire request per fixture id; `null` for NOT_APPLICABLE fixtures. */
  contracts: Record<string, GoldenRequestContract | null>;
}
```
END FILE: 04_source/src/core/types.ts

## 04_source/src/core/fixture-schema.ts

- SHA-256: `1a496bb4b58a0e18209439921ac35802b91fc410252b4f5eed9e470dda0af99a`
- Bytes: 19439

START FILE: 04_source/src/core/fixture-schema.ts
```ts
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
```
END FILE: 04_source/src/core/fixture-schema.ts

## 04_source/src/core/fixture-validation.test.ts

- SHA-256: `c0983ffa80e383b2c37fdc2f31b79ba14b6cdcfc7a57b1c428e17329670eed89`
- Bytes: 12683

START FILE: 04_source/src/core/fixture-validation.test.ts
```ts
/**
 * P040 ProviderContract — clean-fixture validation suite (T003).
 *
 * This is the `npm run test:fixtures` acceptance gate: it loads all 30
 * clean fixtures from disk, validates each against the frozen fixture
 * schema and capability profile, checks the fixed per-adapter split
 * (10/10/10), cross-checks the golden contracts and the synthetic
 * responses they reference, and verifies the provenance record covers
 * every fixture. It also unit-tests the validator itself so a future
 * schema regression cannot silently pass a bad fixture.
 *
 * The count is FIXED at 30 (PROJECT_BOOK.md §7.1): a fixture that fails
 * validation fails this suite. Fixtures are never deleted, re-oracled
 * or reclassified to get green — a disputed oracle goes through an ADR.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  loadCleanFixtures,
  loadGoldenFile,
  validateContractFixture,
  validateGoldenFile,
} from "./fixture-schema.js";
import type { ContractFixture } from "./fixture-schema.js";
import { ADAPTER_IDS } from "./types.js";
import type { AdapterId } from "./types.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(HERE, "..", "..", "..");
const CLEAN_DIR = join(PROJECT_ROOT, "05_tests", "fixtures", "clean");
const GOLDEN_DIR = join(PROJECT_ROOT, "05_tests", "golden");
const PROVENANCE_MD = join(CLEAN_DIR, "PROVENANCE.md");

function baseFixture(): Record<string, unknown> {
  return {
    schema_version: "provider-contract.fixture/v1",
    fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    adapter_id: "openai-node",
    mode: "json_schema",
    model_profile: "gpt-4o-mini",
    intent: {
      schemaName: "answer",
      schema: {
        type: "object",
        properties: { answer: { type: "string" } },
        required: ["answer"],
        additionalProperties: false,
      },
      strict: true,
    },
    expected: {
      capability: "NATIVE",
      requestAssertions: [
        {
          kind: "body-path-equals",
          path: "$.response_format.type",
          value: "json_schema",
        },
      ],
      responseClass: "STRUCTURED_TEXT",
      expectedVerdict: "PASS",
    },
    syntheticResponseId: "OPENAI-STRUCTURED-TEXT-01",
  };
}

describe("clean fixtures (30 fixed)", () => {
  const { fixtures, failures } = loadCleanFixtures(CLEAN_DIR);

  it("loads exactly 30 fixtures with zero validation failures", () => {
    expect(failures).toEqual([]);
    expect(fixtures).toHaveLength(30);
  });

  it("has unique fixture ids", () => {
    const ids = fixtures.map((f) => f.fixture_id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("splits 10 / 10 / 10 across the three adapters", () => {
    for (const adapter of ADAPTER_IDS) {
      const count = fixtures.filter((f) => f.adapter_id === adapter).length;
      expect(count, `adapter ${adapter}`).toBe(10);
    }
  });

  it("covers 4 request-mapping / 3 response / 3 boundary per adapter", () => {
    // Mode split per adapter: 7 json_schema, 2 json_object, 1 json_tool.
    // Response-class split per adapter: STRUCTURED_TEXT x4 (the three
    // request-mapping fixtures plus the structured-text response fixture
    // all run against the structured-text synthetic response),
    // TOOL_ARGUMENTS x1, JSON_OBJECT_TEXT x2, REFUSAL x1, INCOMPLETE x1,
    // and exactly one of PROVIDER_ERROR / EXPLICIT_UNSUPPORTED x1.
    for (const adapter of ADAPTER_IDS) {
      const mine = fixtures.filter((f) => f.adapter_id === adapter);
      const byMode = new Map<string, number>();
      const byClass = new Map<string, number>();
      for (const f of mine) {
        byMode.set(f.mode, (byMode.get(f.mode) ?? 0) + 1);
        byClass.set(
          f.expected.responseClass,
          (byClass.get(f.expected.responseClass) ?? 0) + 1,
        );
      }
      expect(byMode.get("json_schema"), `${adapter} json_schema`).toBe(7);
      expect(byMode.get("json_object"), `${adapter} json_object`).toBe(2);
      expect(byMode.get("json_tool"), `${adapter} json_tool`).toBe(1);
      expect(byClass.get("STRUCTURED_TEXT"), `${adapter} STRUCTURED_TEXT`).toBe(4);
      expect(byClass.get("TOOL_ARGUMENTS"), `${adapter} TOOL_ARGUMENTS`).toBe(1);
      expect(byClass.get("JSON_OBJECT_TEXT"), `${adapter} JSON_OBJECT_TEXT`).toBe(2);
      expect(byClass.get("REFUSAL"), `${adapter} REFUSAL`).toBe(1);
      expect(byClass.get("INCOMPLETE"), `${adapter} INCOMPLETE`).toBe(1);
      expect(
        (byClass.get("PROVIDER_ERROR") ?? 0) +
          (byClass.get("EXPLICIT_UNSUPPORTED") ?? 0),
        `${adapter} boundary error class`,
      ).toBe(1);
    }
  });

  it("matches the frozen per-adapter capability distribution", () => {
    const expected: Record<AdapterId, Record<string, number>> = {
      "openai-node": { NATIVE: 9, EMULATED_TOOL: 1 },
      "vercel-ai-anthropic": { NATIVE: 7, EMULATED_TOOL: 1, NOT_APPLICABLE: 2 },
      "litellm-zai": { CONDITIONAL: 7, NATIVE: 2, EMULATED_TOOL: 1 },
    };
    for (const adapter of ADAPTER_IDS) {
      const mine = fixtures.filter((f) => f.adapter_id === adapter);
      const byCapability = new Map<string, number>();
      for (const f of mine) {
        byCapability.set(
          f.expected.capability,
          (byCapability.get(f.expected.capability) ?? 0) + 1,
        );
      }
      expect(
        Object.fromEntries(byCapability),
        `adapter ${adapter} capabilities`,
      ).toEqual(expected[adapter]);
    }
  });

  it("records provenance for every fixture", () => {
    const provenance = readFileSync(PROVENANCE_MD, "utf-8");
    for (const f of fixtures) {
      expect(
        provenance.includes(f.fixture_id),
        `PROVENANCE.md must list ${f.fixture_id}`,
      ).toBe(true);
      expect(
        provenance.includes(f.syntheticResponseId),
        `PROVENANCE.md must list response ${f.syntheticResponseId} for ${f.fixture_id}`,
      ).toBe(true);
    }
  });
});

describe("golden contracts", () => {
  const { fixtures } = loadCleanFixtures(CLEAN_DIR);

  it.each(ADAPTER_IDS)("golden file for %s validates and covers its fixtures", (adapter) => {
    const { golden, result } = loadGoldenFile(join(GOLDEN_DIR, `${adapter}.json`));
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);

    const mine = fixtures.filter((f) => f.adapter_id === adapter);
    const contractIds = Object.keys(golden.contracts).sort();
    const fixtureIds = mine.map((f) => f.fixture_id).sort();
    expect(contractIds, `${adapter} golden contract ids`).toEqual(fixtureIds);

    for (const f of mine) {
      // Every referenced synthetic response must exist in this adapter's golden.
      expect(
        Object.prototype.hasOwnProperty.call(
          golden.syntheticResponses,
          f.syntheticResponseId,
        ),
        `${f.fixture_id} references missing response ${f.syntheticResponseId}`,
      ).toBe(true);
      // Null golden contract <=> NOT_APPLICABLE fixture, nothing else.
      const contract = golden.contracts[f.fixture_id];
      if (f.expected.capability === "NOT_APPLICABLE") {
        expect(contract, `${f.fixture_id} must have a null golden contract`).toBeNull();
      } else {
        expect(contract, `${f.fixture_id} must have a golden contract`).not.toBeNull();
      }
    }
  });
});

describe("fixture validator (unit)", () => {
  const cases: Array<{
    name: string;
    mutate: (f: Record<string, unknown>) => void;
    mustMatch: RegExp;
  }> = [
    {
      name: "rejects a wrong schema_version",
      mutate: (f) => {
        f["schema_version"] = "provider-contract.fixture/v2";
      },
      mustMatch: /schema_version/,
    },
    {
      name: "rejects an unknown adapter",
      mutate: (f) => {
        f["adapter_id"] = "acme-llm";
      },
      mustMatch: /adapter_id/,
    },
    {
      name: "rejects a model_profile that is not the frozen one for the adapter",
      mutate: (f) => {
        f["model_profile"] = "gpt-4o";
      },
      mustMatch: /model_profile/,
    },
    {
      name: "rejects json_schema mode without a schema",
      mutate: (f) => {
        (f["intent"] as Record<string, unknown>)["schema"] = undefined;
        delete (f["intent"] as Record<string, unknown>)["schema"];
      },
      mustMatch: /intent\.schema: required/,
    },
    {
      name: "rejects json_object mode carrying a schema",
      mutate: (f) => {
        f["mode"] = "json_object";
      },
      mustMatch: /intent\.schema: must be absent/,
    },
    {
      name: "rejects a schema keyword outside the §6.4 subset",
      mutate: (f) => {
        const intent = f["intent"] as Record<string, unknown>;
        const schema = intent["schema"] as Record<string, unknown>;
        schema["$ref"] = "#/$defs/answer";
      },
      mustMatch: /outside the frozen JSON Schema subset/,
    },
    {
      name: "rejects a capability outside the frozen profile for the adapter × mode",
      mutate: (f) => {
        f["adapter_id"] = "vercel-ai-anthropic";
        f["model_profile"] = "claude-sonnet-4-5-20250929";
        f["mode"] = "json_object";
        (f["expected"] as Record<string, unknown>)["capability"] = "NATIVE";
      },
      mustMatch: /not in the frozen capability profile/,
    },
    {
      name: "rejects CONDITIONAL without a reason",
      mutate: (f) => {
        (f["expected"] as Record<string, unknown>)["capability"] = "CONDITIONAL";
      },
      mustMatch: /expected\.reason: required/,
    },
    {
      name: "rejects NOT_APPLICABLE carrying request assertions",
      mutate: (f) => {
        (f["expected"] as Record<string, unknown>)["capability"] =
          "NOT_APPLICABLE";
        (f["expected"] as Record<string, unknown>)["expectedVerdict"] =
          "NOT_APPLICABLE";
        (f["expected"] as Record<string, unknown>)["reason"] =
          "adapter does not expose this mode";
      },
      mustMatch: /must be empty when capability is NOT_APPLICABLE/,
    },
    {
      name: "rejects a verdict that disagrees with the capability",
      mutate: (f) => {
        (f["expected"] as Record<string, unknown>)["expectedVerdict"] =
          "EXPECTED_UNSUPPORTED";
      },
      mustMatch: /expected\.expectedVerdict: capability "NATIVE" requires verdict "PASS"/,
    },
    {
      name: "rejects an unknown assertion kind",
      mutate: (f) => {
        (f["expected"] as Record<string, unknown>)["requestAssertions"] = [
          { kind: "body-magic-equals", path: "$.model", value: "gpt-4o-mini" },
        ];
      },
      mustMatch: /requestAssertions\[0\]\.kind/,
    },
    {
      name: "rejects an unknown response class",
      mutate: (f) => {
        (f["expected"] as Record<string, unknown>)["responseClass"] = "MAYBE_OK";
      },
      mustMatch: /expected\.responseClass/,
    },
    {
      name: "rejects a missing syntheticResponseId",
      mutate: (f) => {
        delete f["syntheticResponseId"];
      },
      mustMatch: /syntheticResponseId/,
    },
    {
      name: "accepts the untouched base fixture",
      mutate: () => {
        // No mutation: control case.
      },
      mustMatch: /^(?!.*)$/,
    },
  ];

  it.each(cases)("$name", ({ mutate, mustMatch }) => {
    const candidate = baseFixture();
    mutate(candidate);
    const result = validateContractFixture(candidate);
    if (mustMatch.source === "^(?!.*)$") {
      expect(result.errors).toEqual([]);
      expect(result.ok).toBe(true);
    } else {
      expect(result.ok).toBe(false);
      expect(result.errors.join("\n")).toMatch(mustMatch);
    }
  });

  it("rejects a golden file with the wrong schema version", () => {
    const result = validateGoldenFile({
      schema_version: "provider-contract.golden/v2",
      adapter_id: "openai-node",
      sdk: { name: "openai", version: "7.69.0" },
      model_profile: "gpt-4o-mini",
      syntheticResponses: {
        "X-01": { status: 200, body: {} },
      },
      contracts: {},
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toMatch(/schema_version/);
  });

  it("loads a fixture typed as ContractFixture without losing fields", () => {
    const { fixtures } = loadCleanFixtures(CLEAN_DIR);
    const found = fixtures.find(
      (f: ContractFixture) => f.fixture_id === "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    );
    expect(found).toBeDefined();
    expect(found?.adapter_id).toBe("vercel-ai-anthropic");
    expect(found?.mode).toBe("json_tool");
    expect(found?.expected.capability).toBe("EMULATED_TOOL");
    expect(found?.expected.responseClass).toBe("TOOL_ARGUMENTS");
  });
});
```
END FILE: 04_source/src/core/fixture-validation.test.ts

## 04_source/src/core/error-taxonomy.ts

- SHA-256: `6e7e5dd1da52a2d5ef95b808c9245daec3b36c9aae426aae9abc0e22e88e321a`
- Bytes: 8336

START FILE: 04_source/src/core/error-taxonomy.ts
```ts
/**
 * P040 ProviderContract — error taxonomy (T007).
 *
 * Pure mapping from a provider HTTP error envelope to the frozen §6.5
 * response/error categories. No adapter imports, no I/O, no retries:
 * classification only. The harness NEVER retries a real service on the
 * basis of this mapping — there is no real service (PROJECT_BOOK.md
 * §6.5: the 429 envelope is checked for mapping only).
 *
 * Precedence (frozen here so T008 can rely on it; see ADR-010):
 * - An HTTP 400 whose error code or message says the requested
 *   response format / schema / mode is not supported is
 *   EXPLICIT_UNSUPPORTED (the LiteLLM #37720 class: the provider
 *   refuses the contract explicitly instead of silently dropping it).
 * - Any other HTTP error status (400 without an unsupported signal,
 *   401/403/404, 429 rate limit, 500/502/503/504) is PROVIDER_ERROR.
 * - An error body that is not a recognised provider envelope is NOT a
 *   provider error at all: it classifies as HARNESS_ERROR, never as
 *   success and never as a provider error the oracle could excuse.
 *
 * Recognised provider error envelopes (the only shapes the three
 * pinned adapters can produce against the loopback mock):
 * - OpenAI-style: `{ error: { message, type, code } }` — openai-node
 *   and litellm-zai (Chat Completions).
 * - Anthropic-style: `{ type: "error", error: { type, message } }` —
 *   vercel-ai-anthropic (Messages API).
 */

import type { ResponseClass } from "./types.js";

/** Error categories this module can return. */
export type ErrorTaxonomyCategory =
  | "PROVIDER_ERROR"
  | "EXPLICIT_UNSUPPORTED"
  | "HARNESS_ERROR";

/** Hints the caller may already have from the SDK's own error object. */
export interface ErrorHints {
  /** SDK error code (e.g. OpenAI `error.code`, litellm `exc.code`). */
  code?: string;
  /** SDK error type (e.g. OpenAI `error.type`). */
  errorType?: string;
  /** SDK exception name (e.g. `BadRequestError`, `APICallError`). */
  messageClass?: string;
}

/** Result of classifying one provider HTTP error. */
export interface ClassifiedProviderError {
  category: ErrorTaxonomyCategory;
  /** HTTP status that was classified. */
  httpStatus: number;
  /** Provider error code, when the envelope carries one. */
  code?: string;
  /** Provider error type, when the envelope carries one. */
  errorType?: string;
  /** Provider error message, truncated to 500 chars, synthetic only. */
  message?: string;
  /** True for a 429 rate-limit envelope. Mapping only — never retried. */
  rateLimited: boolean;
  /**
   * Always false. A rate-limit (or any provider error) is mapped, never
   * retried: there is no real service to retry against, and the book
   * (§6.5) forbids automatic retries of an external service.
   */
  retryable: false;
  /** Stable reason string for evidence logs. */
  reason: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * The `error` object inside a recognised provider envelope, or null
 * when the body is not a recognised envelope. Returns the inner error
 * record plus which envelope shape it is.
 */
export function extractProviderErrorBody(
  body: unknown,
): { inner: Record<string, unknown>; envelope: "openai" | "anthropic" } | null {
  if (!isRecord(body)) return null;
  const error = body["error"];
  if (isRecord(error)) {
    // OpenAI-style: { error: { message, type, code } }.
    if (body["type"] === "error") {
      return { inner: error, envelope: "anthropic" };
    }
    return { inner: error, envelope: "openai" };
  }
  return null;
}

/** True when the body is a recognised provider error envelope. */
export function isKnownErrorEnvelope(body: unknown): boolean {
  return extractProviderErrorBody(body) !== null;
}

/**
 * True when the error signals that the requested contract is not
 * supported by the provider. Only meaningful for HTTP 400: a 400 whose
 * code is `unsupported_*` (the frozen golden uses
 * `unsupported_response_format`) or whose message says the
 * response_format / schema / mode / model is "not supported" /
 * "unsupported" is an explicit refusal of the contract, not a generic
 * provider failure. The same wording on any other status does NOT
 * promote the error to EXPLICIT_UNSUPPORTED — a 429 that mentions
 * "unsupported" is still a rate limit, a 500 still a server error.
 */
export function isUnsupportedErrorSignal(
  status: number,
  body: unknown,
  hints: ErrorHints = {},
): boolean {
  if (status !== 400) return false;
  const extracted = extractProviderErrorBody(body);
  const code =
    asNonEmptyString(hints.code) ??
    asNonEmptyString(extracted?.inner["code"]);
  if (code !== undefined && /^unsupported(_|$)/i.test(code)) return true;
  const message =
    asNonEmptyString(extracted?.inner["message"]) ??
    asNonEmptyString(isRecord(body) ? body["message"] : undefined);
  if (message !== undefined && /not supported|unsupported/i.test(message)) {
    return true;
  }
  return false;
}

/**
 * Classify one provider HTTP error from its status, body and optional
 * SDK hints. Returns HARNESS_ERROR (never success) when the body is
 * not a recognised provider error envelope — the caller must treat
 * that as an unjudgeable observation, not as a provider outcome.
 *
 * `retryable` is always false by construction (see the interface doc).
 */
export function classifyHttpError(
  status: number,
  body: unknown,
  hints: ErrorHints = {},
): ClassifiedProviderError {
  const extracted = extractProviderErrorBody(body);
  if (extracted === null) {
    return {
      category: "HARNESS_ERROR",
      httpStatus: status,
      rateLimited: false,
      retryable: false,
      reason:
        `HTTP ${status} with an unrecognised error envelope: ` +
        `not an OpenAI-style { error: {...} } or Anthropic-style ` +
        `{ type: "error", error: {...} } body; cannot be judged a ` +
        `provider error`,
    };
  }
  const inner = extracted.inner;
  const code =
    asNonEmptyString(hints.code) ?? asNonEmptyString(inner["code"]);
  const errorType =
    asNonEmptyString(hints.errorType) ?? asNonEmptyString(inner["type"]);
  const rawMessage = asNonEmptyString(inner["message"]);
  const message =
    rawMessage !== undefined ? rawMessage.slice(0, 500) : undefined;
  const rateLimited = status === 429;
  if (isUnsupportedErrorSignal(status, body, hints)) {
    return {
      category: "EXPLICIT_UNSUPPORTED",
      httpStatus: status,
      code,
      errorType,
      message,
      rateLimited,
      retryable: false,
      reason:
        `HTTP 400 explicitly refuses the requested contract ` +
        `(code ${code ?? "n/a"}): provider-side explicit unsupported, ` +
        `not a silent drop`,
    };
  }
  const kind =
    status === 429
      ? "rate limit"
      : status >= 500
        ? "server error"
        : status === 400
          ? "bad request"
          : `HTTP ${status} error`;
  return {
    category: "PROVIDER_ERROR",
    httpStatus: status,
    code,
    errorType,
    message,
    rateLimited,
    retryable: false,
    reason: `HTTP ${status} provider ${kind} (${code ?? errorType ?? "no code"})`,
  };
}

/**
 * Map a §6.5 category to the fixture verdict the oracle (T008) may
 * assign to it. Success categories (STRUCTURED_TEXT, JSON_OBJECT_TEXT,
 * TOOL_ARGUMENTS) map to PASS only when the fixture expects that class;
 * the oracle compares against `expected.responseClass` — this helper
 * only records which categories can ever be a pass and which can
 * never be one. REFUSAL / INCOMPLETE / PROVIDER_ERROR /
 * EXPLICIT_UNSUPPORTED are legitimate boundary outcomes (their
 * fixtures carry `expectedVerdict: PASS` with that response class);
 * ADAPTER_PARSE_ERROR / HARNESS_ERROR can never be a pass.
 */
export function categoryCanPass(category: ResponseClass): boolean {
  return (
    category === "STRUCTURED_TEXT" ||
    category === "JSON_OBJECT_TEXT" ||
    category === "TOOL_ARGUMENTS" ||
    category === "REFUSAL" ||
    category === "INCOMPLETE" ||
    category === "PROVIDER_ERROR" ||
    category === "EXPLICIT_UNSUPPORTED"
  );
}
```
END FILE: 04_source/src/core/error-taxonomy.ts

## 04_source/src/core/error-taxonomy.test.ts

- SHA-256: `56f6d5f68841430d41e7b469fd69884bc2214accb094c89bc8b3a022c0375f43`
- Bytes: 8175

START FILE: 04_source/src/core/error-taxonomy.test.ts
```ts
/**
 * P040 ProviderContract — error-taxonomy unit tests (T007).
 *
 * Pure mapping tests: no SDK, no network, no mock. Every case uses a
 * synthetic envelope only (the frozen golden envelopes or small
 * hand-built variants of them).
 */

import { describe, expect, it } from "vitest";

import {
  categoryCanPass,
  classifyHttpError,
  extractProviderErrorBody,
  isKnownErrorEnvelope,
  isUnsupportedErrorSignal,
} from "./error-taxonomy.js";

const OPENAI_500_BODY = {
  error: {
    message: "Internal server error (synthetic).",
    type: "server_error",
    code: "internal_error",
  },
};

const OPENAI_400_UNSUPPORTED_BODY = {
  error: {
    message:
      "response_format of type json_schema is not supported for this model (synthetic).",
    type: "invalid_request_error",
    code: "unsupported_response_format",
  },
};

const OPENAI_400_GENERIC_BODY = {
  error: {
    message: "Invalid request (synthetic).",
    type: "invalid_request_error",
    code: "invalid_request",
  },
};

const ANTHROPIC_429_BODY = {
  type: "error",
  error: {
    type: "rate_limit_error",
    message: "Rate limit exceeded (synthetic).",
  },
};

describe("isKnownErrorEnvelope", () => {
  it("recognises the OpenAI-style { error: {...} } envelope", () => {
    expect(isKnownErrorEnvelope(OPENAI_500_BODY)).toBe(true);
    expect(isKnownErrorEnvelope(OPENAI_400_UNSUPPORTED_BODY)).toBe(true);
  });

  it("recognises the Anthropic-style { type: 'error', error: {...} } envelope", () => {
    expect(isKnownErrorEnvelope(ANTHROPIC_429_BODY)).toBe(true);
  });

  it("rejects success envelopes and unknown shapes", () => {
    expect(
      isKnownErrorEnvelope({
        choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
      }),
    ).toBe(false);
    expect(isKnownErrorEnvelope({ unexpected: true })).toBe(false);
    expect(isKnownErrorEnvelope(null)).toBe(false);
    expect(isKnownErrorEnvelope("Internal server error")).toBe(false);
    expect(isKnownErrorEnvelope({ error: "a bare string is not an envelope" })).toBe(false);
  });
});

describe("extractProviderErrorBody", () => {
  it("returns the inner error and the envelope kind", () => {
    expect(extractProviderErrorBody(OPENAI_500_BODY)).toEqual({
      inner: OPENAI_500_BODY.error,
      envelope: "openai",
    });
    expect(extractProviderErrorBody(ANTHROPIC_429_BODY)).toEqual({
      inner: ANTHROPIC_429_BODY.error,
      envelope: "anthropic",
    });
  });

  it("returns null for anything else", () => {
    expect(extractProviderErrorBody({})).toBeNull();
    expect(extractProviderErrorBody(null)).toBeNull();
  });
});

describe("isUnsupportedErrorSignal", () => {
  it("is true for HTTP 400 with code unsupported_response_format", () => {
    expect(
      isUnsupportedErrorSignal(400, OPENAI_400_UNSUPPORTED_BODY),
    ).toBe(true);
  });

  it("is true for HTTP 400 with a 'not supported' message and no code", () => {
    expect(
      isUnsupportedErrorSignal(400, {
        error: { message: "json_schema is not supported for this model.", type: "invalid_request_error" },
      }),
    ).toBe(true);
  });

  it("is true for HTTP 400 with the signal in the SDK hint code", () => {
    expect(
      isUnsupportedErrorSignal(
        400,
        { error: { message: "Bad request.", type: "invalid_request_error" } },
        { code: "unsupported_response_format" },
      ),
    ).toBe(true);
  });

  it("is false for a 400 with no unsupported signal", () => {
    expect(isUnsupportedErrorSignal(400, OPENAI_400_GENERIC_BODY)).toBe(false);
  });

  it("is false for the same wording on any other status (429 / 500 stay provider errors)", () => {
    expect(
      isUnsupportedErrorSignal(429, {
        error: { message: "unsupported model.", type: "rate_limit_error", code: "unsupported_response_format" },
      }),
    ).toBe(false);
    expect(
      isUnsupportedErrorSignal(500, OPENAI_400_UNSUPPORTED_BODY),
    ).toBe(false);
  });
});

describe("classifyHttpError", () => {
  it("HTTP 500 OpenAI envelope → PROVIDER_ERROR, never retryable", () => {
    const out = classifyHttpError(500, OPENAI_500_BODY);
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.httpStatus).toBe(500);
    expect(out.code).toBe("internal_error");
    expect(out.errorType).toBe("server_error");
    expect(out.rateLimited).toBe(false);
    expect(out.retryable).toBe(false);
  });

  it("HTTP 429 Anthropic envelope → PROVIDER_ERROR with rateLimited true, never retryable", () => {
    const out = classifyHttpError(429, ANTHROPIC_429_BODY);
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.rateLimited).toBe(true);
    // Mapping only (book §6.5): the harness must never retry a real
    // service on the basis of this mapping — there is no real service.
    expect(out.retryable).toBe(false);
    expect(out.errorType).toBe("rate_limit_error");
  });

  it("HTTP 429 OpenAI-style envelope → PROVIDER_ERROR, rateLimited true", () => {
    const out = classifyHttpError(429, {
      error: { message: "Rate limit.", type: "rate_limit_error", code: "rate_limit_exceeded" },
    });
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.rateLimited).toBe(true);
    expect(out.retryable).toBe(false);
  });

  it("HTTP 400 unsupported_response_format → EXPLICIT_UNSUPPORTED", () => {
    const out = classifyHttpError(400, OPENAI_400_UNSUPPORTED_BODY);
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
    expect(out.code).toBe("unsupported_response_format");
    expect(out.rateLimited).toBe(false);
    expect(out.retryable).toBe(false);
  });

  it("HTTP 400 Anthropic-style unsupported envelope → EXPLICIT_UNSUPPORTED", () => {
    const out = classifyHttpError(400, {
      type: "error",
      error: {
        type: "invalid_request_error",
        message: "output_config of type json_schema is not supported.",
      },
    });
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
  });

  it("HTTP 400 without an unsupported signal → PROVIDER_ERROR (not unsupported)", () => {
    const out = classifyHttpError(400, OPENAI_400_GENERIC_BODY);
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.code).toBe("invalid_request");
  });

  it("HTTP 503 / 502 → PROVIDER_ERROR", () => {
    expect(
      classifyHttpError(503, {
        error: { message: "Overloaded.", type: "server_error", code: "overloaded" },
      }).category,
    ).toBe("PROVIDER_ERROR");
    expect(
      classifyHttpError(502, {
        error: { message: "Bad gateway.", type: "server_error", code: "bad_gateway" },
      }).category,
    ).toBe("PROVIDER_ERROR");
  });

  it("unknown envelope → HARNESS_ERROR, never success, never a provider error", () => {
    const out = classifyHttpError(500, { unexpected: true });
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.retryable).toBe(false);
    const out2 = classifyHttpError(400, "plain text body");
    expect(out2.category).toBe("HARNESS_ERROR");
  });

  it("truncates a long provider message to 500 chars", () => {
    const out = classifyHttpError(500, {
      error: { message: "x".repeat(600), type: "server_error", code: "internal_error" },
    });
    expect(out.message?.length).toBe(500);
  });

  it("prefers the SDK hint code when the envelope carries none", () => {
    const out = classifyHttpError(
      400,
      { error: { message: "response_format not supported.", type: "invalid_request_error" } },
      { code: "unsupported_response_format" },
    );
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
    expect(out.code).toBe("unsupported_response_format");
  });
});

describe("categoryCanPass", () => {
  it("success and legitimate boundary categories can pass", () => {
    for (const c of [
      "STRUCTURED_TEXT",
      "JSON_OBJECT_TEXT",
      "TOOL_ARGUMENTS",
      "REFUSAL",
      "INCOMPLETE",
      "PROVIDER_ERROR",
      "EXPLICIT_UNSUPPORTED",
    ] as const) {
      expect(categoryCanPass(c)).toBe(true);
    }
  });

  it("parse / harness errors can never pass", () => {
    expect(categoryCanPass("ADAPTER_PARSE_ERROR")).toBe(false);
    expect(categoryCanPass("HARNESS_ERROR")).toBe(false);
  });
});
```
END FILE: 04_source/src/core/error-taxonomy.test.ts

## 04_source/src/core/response-normalizer.ts

- SHA-256: `d4a814a0a903f66d0631b6a12872695de664af9089ab82e110ca3dd9ad23f5a2`
- Bytes: 29866

START FILE: 04_source/src/core/response-normalizer.ts
```ts
/**
 * P040 ProviderContract — response normalizer (T007).
 *
 * Maps one frozen `WireObservation` (PROJECT_BOOK.md §6.2, plan §4.3)
 * onto the fixed §6.5 categories, the SAME way for all three adapters.
 * The normalizer reads only the observation — the wire envelope
 * (`responseStatus` / `responseBody`), the SDK-parsed
 * `normalizedResult` / `normalizedError` the adapter recorded, and the
 * captured `requestBody` — and never touches an adapter's wire mapping
 * (T004–T006 are untouched by this task).
 *
 * Why this exists: the three adapters surface the same provider
 * outcome differently at the adapter level —
 * - litellm returns refusal / incomplete as NORMAL completions
 *   (`refusal` field / `finish_reason: "length"`, T006);
 * - Vercel throws `AI_NoObjectGeneratedError` for both and classifies
 *   via the wire `stop_reason` (`refusal` / `max_tokens`, T005);
 * - OpenAI parses them via the SDK into `normalizedResult`
 *   (`refusal` / `finish_reason`, T004).
 * The normalizer unifies them: the same synthetic response gets the
 * same category regardless of adapter. The `adapterId` on the
 * observation is carried into the detail for provenance only and NEVER
 * influences the classification (tested by swapping it).
 *
 * Classification precedence (ADR-010; deterministic, fail-closed):
 * 0. Malformed observation (missing / non-object response body with
 *    no usable SDK result, missing status) → HARNESS_ERROR,
 *    inconclusive. Never success.
 * 1. `normalizedError` present (the SDK threw or the runner reported
 *    an error) → error path, NEVER success:
 *    - HARNESS_ERROR → HARNESS_ERROR.
 *    - REFUSAL / INCOMPLETE → the wire's terminal signal when the
 *      wire carries one (`refusal` field / `stop_reason: refusal` /
 *      `finish_reason: length` / `stop_reason: max_tokens`); when the
 *      wire carries no terminal signal AND is a clean success envelope
 *      (2xx, recognised OpenAI/Anthropic shape, with text or tool-call
 *      content), the adapter error contradicts the wire and the
 *      observation is HARNESS_ERROR (inconclusive) — the adapter's
 *      claim is never trusted over a clean success wire (T013/F-02,
 *      ADR-018). Only when the wire is NOT a clean success envelope
 *      (no body content to judge from) does the adapter's category
 *      stand, flagged in `detail.warnings`. A wire/adapter
 *      disagreement is recorded in `detail.warnings`, never silently
 *      resolved to success.
 *    - ADAPTER_PARSE_ERROR → ADAPTER_PARSE_ERROR even when the wire
 *      text happens to JSON-parse: the SDK threw, so the response did
 *      not parse into the requested shape.
 *    - PROVIDER_ERROR / EXPLICIT_UNSUPPORTED → re-derived from the
 *      wire error envelope via `error-taxonomy.ts` when the body is a
 *      known envelope, else the adapter's category.
 *    - Any other category string → HARNESS_ERROR (unrecognised
 *      category, fail closed).
 * 2. HTTP status >= 400, or an error envelope at any status →
 *    `classifyHttpError` (400 + unsupported signal →
 *    EXPLICIT_UNSUPPORTED; 429 rate limit, 500, other errors →
 *    PROVIDER_ERROR; unrecognised envelope → HARNESS_ERROR).
 * 3. Success envelope (status 2xx, no error envelope), in order:
 *    refusal signal → REFUSAL; incomplete signal → INCOMPLETE;
 *    tool call(s) → TOOL_ARGUMENTS (arguments must JSON-parse, else
 *    ADAPTER_PARSE_ERROR); text content → STRUCTURED_TEXT or
 *    JSON_OBJECT_TEXT by mode (content must JSON-parse, else
 *    ADAPTER_PARSE_ERROR; text on a `json_tool` run with no tool call
 *    → ADAPTER_PARSE_ERROR, the call the mode requires never came).
 * 4. Anything else (unknown envelope shape, empty success content
 *    with no tool call / refusal / incomplete signal) →
 *    HARNESS_ERROR, inconclusive. Unknown is never success.
 *
 * STRUCTURED_TEXT vs JSON_OBJECT_TEXT: the wire text is identical in
 * both cases (JSON text `{"answer":"yes"}`); only the requested mode
 * distinguishes them (book §3.3: `json_object` is JSON syntax only,
 * `json_schema` is schema-constrained text). The mode comes from the
 * caller's `mode` option, else is inferred from the captured
 * `requestBody` (`response_format.type`, or Anthropic
 * `output_config.format.type` / the `tools`-without-`output_config`
 * jsonTool shape), else defaults to STRUCTURED_TEXT with
 * `detail.modeSource: "default"` recorded. T008 passes the fixture
 * mode explicitly.
 *
 * No retries, no network, no model. All inputs are synthetic.
 */

import {
  classifyHttpError,
  isKnownErrorEnvelope,
} from "./error-taxonomy.js";
import type { OutputMode, ResponseClass, WireObservation } from "./types.js";

/** How the mode used for the STRUCTURED_TEXT / JSON_OBJECT_TEXT split was found. */
export type ModeSource = "explicit" | "inferred" | "default";

/** Which provider envelope shape the wire response body has. */
export type WireEnvelope = "openai" | "anthropic" | "error" | "unknown";

/** Detail carried with every normalized response (evidence-friendly). */
export interface NormalizationDetail {
  adapterId: string;
  fixtureId: string;
  httpStatus: number;
  envelope: WireEnvelope;
  /** Mode used for the text split (explicit > inferred > default). */
  modeUsed: OutputMode | "unknown";
  modeSource: ModeSource;
  /** OpenAI/litellm `finish_reason`, when the envelope carries one. */
  finishReason?: string;
  /** Anthropic `stop_reason`, when the envelope carries one. */
  stopReason?: string;
  /** Provider / SDK error code, when one was classified. */
  errorCode?: string;
  /** SDK exception name from `normalizedError.messageClass`, when present. */
  messageClass?: string;
  /** True for a 429 rate-limit envelope (mapping only, never retried). */
  rateLimited?: boolean;
  /** Non-fatal notes: unknown reason values, wire/adapter disagreements. */
  warnings: string[];
}

/** One normalized response: the category, the parsed payload, and why. */
export interface NormalizedResponse {
  category: ResponseClass;
  /**
   * Parsed payload for success categories (parsed JSON for text,
   * `{ id, name, arguments }[]` for tool calls, refusal text for
   * REFUSAL, partial text for INCOMPLETE, `{ status, code, type,
   * message }` for provider errors); null for ADAPTER_PARSE_ERROR /
   * HARNESS_ERROR.
   */
  payload: unknown;
  detail: NormalizationDetail;
  /**
   * True when the observation could not be judged (unknown envelope,
   * missing body, empty success). INCONCLUSIVE in report terms: the
   * oracle must not pass the fixture on an inconclusive result.
   */
  inconclusive: boolean;
  /** Stable one-line reason for evidence logs. */
  reason: string;
}

/** Options for `normalizeResponse`. */
export interface NormalizeOptions {
  /** Requested structured-output mode (from the fixture). Overrides inference. */
  mode?: OutputMode;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

/** Detect the provider envelope shape of a wire response body. */
export function detectEnvelope(body: unknown): WireEnvelope {
  if (!isRecord(body)) return "unknown";
  if (isKnownErrorEnvelope(body)) return "error";
  if (Array.isArray(body["choices"])) return "openai";
  if (Array.isArray(body["content"])) return "anthropic";
  return "unknown";
}

/**
 * Infer the requested mode from the captured request body, or null
 * when the body carries no mode signal. OpenAI/litellm:
 * `response_format.type`; Anthropic native: `output_config.format`
 * (always `json_schema` on that path); Anthropic jsonTool: `tools`
 * present with no `output_config`.
 */
export function inferModeFromRequest(requestBody: unknown): OutputMode | null {
  if (!isRecord(requestBody)) return null;
  const responseFormat = requestBody["response_format"];
  if (isRecord(responseFormat)) {
    const type = responseFormat["type"];
    if (type === "json_schema" || type === "json_object") return type;
  }
  if (isRecord(requestBody["output_config"])) return "json_schema";
  if (Array.isArray(requestBody["tools"])) return "json_tool";
  return null;
}

/** The SDK-parsed result shapes the three adapters record (T004–T006). */
interface ParsedResultShape {
  content?: unknown;
  text?: unknown;
  output?: unknown;
  refusal?: unknown;
  finishReason?: unknown;
  toolCalls?: unknown;
}

function readParsedResult(observation: WireObservation): ParsedResultShape {
  if (!isRecord(observation.normalizedResult)) return {};
  return observation.normalizedResult as ParsedResultShape;
}

/** First OpenAI choice message, or null. */
function openAIChoiceMessage(
  body: unknown,
): Record<string, unknown> | null {
  if (!isRecord(body)) return null;
  const choices = body["choices"];
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const choice = choices[0];
  if (!isRecord(choice)) return null;
  const message = choice["message"];
  return isRecord(message) ? message : null;
}

/** Anthropic content blocks, or []. */
function anthropicContentBlocks(body: unknown): Record<string, unknown>[] {
  if (!isRecord(body)) return [];
  const content = body["content"];
  if (!Array.isArray(content)) return [];
  return content.filter((block): block is Record<string, unknown> =>
    isRecord(block),
  );
}

function anthropicStopReason(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  return asNonEmptyString(body["stop_reason"]);
}

function openAIFinishReason(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  const choices = body["choices"];
  if (!Array.isArray(choices) || choices.length === 0) return undefined;
  const choice = choices[0];
  if (!isRecord(choice)) return undefined;
  return asNonEmptyString(choice["finish_reason"]);
}

/** Text content of the wire response, from either envelope shape. */
function wireTextContent(body: unknown): string | null {
  const message = openAIChoiceMessage(body);
  if (message !== null) {
    const content = asNonEmptyString(message["content"]);
    if (content !== undefined) return content;
    return null;
  }
  const texts = anthropicContentBlocks(body)
    .filter((block) => block["type"] === "text")
    .map((block) => asNonEmptyString(block["text"]))
    .filter((text): text is string => text !== undefined);
  return texts.length > 0 ? texts.join("") : null;
}

/** Tool calls from the wire response, in normalized `{ id, name, arguments }` form. */
function wireToolCalls(
  body: unknown,
): Array<{ id: string; name: string; arguments: string }> {
  const message = openAIChoiceMessage(body);
  if (message !== null) {
    const calls = message["tool_calls"];
    if (!Array.isArray(calls)) return [];
    const out: Array<{ id: string; name: string; arguments: string }> = [];
    for (const call of calls) {
      if (!isRecord(call)) continue;
      const fn = isRecord(call["function"]) ? call["function"] : null;
      out.push({
        id: asNonEmptyString(call["id"]) ?? "",
        name: fn !== null ? (asNonEmptyString(fn["name"]) ?? "") : "",
        arguments:
          fn !== null ? (asNonEmptyString(fn["arguments"]) ?? "") : "",
      });
    }
    return out;
  }
  const out: Array<{ id: string; name: string; arguments: string }> = [];
  for (const block of anthropicContentBlocks(body)) {
    if (block["type"] !== "tool_use") continue;
    out.push({
      id: asNonEmptyString(block["id"]) ?? "",
      name: asNonEmptyString(block["name"]) ?? "",
      // Anthropic tool input arrives already parsed; re-serialise so
      // the payload shape matches the OpenAI/litellm string form.
      arguments: JSON.stringify(block["input"] ?? null),
    });
  }
  return out;
}

/** Tool calls from the SDK-parsed result (all three adapters use this shape). */
function resultToolCalls(
  result: ParsedResultShape,
): Array<{ id: string; name: string; arguments: string }> | null {
  if (!Array.isArray(result.toolCalls) || result.toolCalls.length === 0) {
    return null;
  }
  const out: Array<{ id: string; name: string; arguments: string }> = [];
  for (const call of result.toolCalls) {
    if (!isRecord(call)) continue;
    const args = call["arguments"];
    out.push({
      id: asNonEmptyString(call["id"]) ?? "",
      name: asNonEmptyString(call["name"]) ?? "",
      arguments:
        typeof args === "string"
          ? args
          : args === undefined
            ? ""
            : JSON.stringify(args),
    });
  }
  return out.length > 0 ? out : null;
}

/** Text content of the SDK-parsed result (openai/litellm `content`, vercel `text`/`output`). */
function resultTextContent(result: ParsedResultShape): string | null {
  const content = asNonEmptyString(result.content);
  if (content !== undefined) return content;
  const text = asNonEmptyString(result.text);
  if (text !== undefined) return text;
  if (result.output !== undefined && result.output !== null) {
    return JSON.stringify(result.output);
  }
  return null;
}

function resultFinishReason(result: ParsedResultShape): string | undefined {
  return asNonEmptyString(result.finishReason);
}

/**
 * The wire's terminal signal, if it carries one: REFUSAL for an
 * OpenAI/litellm `refusal` field or Anthropic `stop_reason: refusal`;
 * INCOMPLETE for `finish_reason: length` or `stop_reason: max_tokens`.
 */
function wireTerminalSignal(
  observation: WireObservation,
): "REFUSAL" | "INCOMPLETE" | null {
  const body = observation.responseBody;
  const result = readParsedResult(observation);
  if (asNonEmptyString(result.refusal) !== undefined) return "REFUSAL";
  const message = openAIChoiceMessage(body);
  if (
    message !== null &&
    asNonEmptyString(message["refusal"]) !== undefined
  ) {
    return "REFUSAL";
  }
  if (anthropicStopReason(body) === "refusal") return "REFUSAL";
  const finishReason =
    resultFinishReason(result) ?? openAIFinishReason(body);
  if (finishReason === "length") return "INCOMPLETE";
  if (anthropicStopReason(body) === "max_tokens") return "INCOMPLETE";
  return null;
}

/**
 * True when the wire response is a clean success envelope: a 2xx
 * status, a recognised OpenAI/Anthropic shape (not an error or
 * unknown envelope), and actual success content (text or tool calls).
 * An adapter REFUSAL/INCOMPLETE error against such a wire contradicts
 * the only evidence available, so the observation is inconclusive
 * (T013/F-02, ADR-018) rather than the adapter's category.
 */
function isCleanSuccessEnvelope(observation: WireObservation): boolean {
  const status =
    typeof observation.responseStatus === "number"
      ? observation.responseStatus
      : 0;
  if (status < 200 || status >= 300) return false;
  const envelope = detectEnvelope(observation.responseBody);
  if (envelope !== "openai" && envelope !== "anthropic") return false;
  if (wireTextContent(observation.responseBody) !== null) return true;
  return wireToolCalls(observation.responseBody).length > 0;
}

function baseDetail(
  observation: WireObservation,
  envelope: WireEnvelope,
  modeUsed: OutputMode | "unknown",
  modeSource: ModeSource,
): NormalizationDetail {
  const result = readParsedResult(observation);
  const detail: NormalizationDetail = {
    adapterId: observation.adapterId,
    fixtureId: observation.fixtureId,
    httpStatus:
      typeof observation.responseStatus === "number"
        ? observation.responseStatus
        : 0,
    envelope,
    modeUsed,
    modeSource,
    warnings: [],
  };
  const finishReason =
    resultFinishReason(result) ?? openAIFinishReason(observation.responseBody);
  if (finishReason !== undefined) detail.finishReason = finishReason;
  const stopReason = anthropicStopReason(observation.responseBody);
  if (stopReason !== undefined) detail.stopReason = stopReason;
  if (
    isRecord(observation.normalizedError) &&
    typeof observation.normalizedError.messageClass === "string"
  ) {
    detail.messageClass = observation.normalizedError.messageClass;
  }
  return detail;
}

function harnessError(
  observation: WireObservation,
  envelope: WireEnvelope,
  modeUsed: OutputMode | "unknown",
  modeSource: ModeSource,
  reason: string,
): NormalizedResponse {
  return {
    category: "HARNESS_ERROR",
    payload: null,
    detail: baseDetail(observation, envelope, modeUsed, modeSource),
    inconclusive: true,
    reason,
  };
}

/**
 * Normalize one wire observation onto the frozen §6.5 categories.
 * Deterministic and total: every observation yields exactly one
 * category, and unknown / unjudgeable observations yield
 * HARNESS_ERROR (inconclusive), never a success category.
 */
export function normalizeResponse(
  observation: WireObservation,
  options: NormalizeOptions = {},
): NormalizedResponse {
  const envelope = detectEnvelope(observation.responseBody);
  const modeUsed: OutputMode | "unknown" =
    options.mode ?? inferModeFromRequest(observation.requestBody) ?? "unknown";
  const modeSource: ModeSource =
    options.mode !== undefined
      ? "explicit"
      : inferModeFromRequest(observation.requestBody) !== null
        ? "inferred"
        : "default";
  const effectiveMode: OutputMode =
    modeUsed === "unknown" ? "json_schema" : modeUsed;

  // Step 0 — malformed observation: no status, or no response body and
  // no SDK-parsed result/error to judge. Fail closed.
  const hasBody =
    observation.responseBody !== undefined &&
    observation.responseBody !== null;
  const hasSdkOutcome =
    observation.normalizedResult !== undefined ||
    observation.normalizedError !== undefined;
  if (typeof observation.responseStatus !== "number") {
    return harnessError(
      observation,
      envelope,
      modeUsed,
      modeSource,
      "observation is malformed (missing HTTP status); cannot be judged",
    );
  }
  if (!hasBody && !hasSdkOutcome) {
    return harnessError(
      observation,
      envelope,
      modeUsed,
      modeSource,
      "observation carries no response body and no SDK result/error; cannot be judged",
    );
  }
  if (!hasBody) {
    // No body, but the SDK reported an error: fall through to step 1,
    // where the SDK error is the judgement. With no error either, the
    // check above already returned HARNESS_ERROR.
  }

  const error = isRecord(observation.normalizedError)
    ? observation.normalizedError
    : null;

  // Step 1 — the SDK threw / the runner reported an error. Never success.
  if (error !== null) {
    const adapterCategory =
      typeof error.category === "string" ? error.category : "";
    const code =
      typeof error.code === "string" ? error.code : undefined;
    const detail = baseDetail(observation, envelope, modeUsed, modeSource);
    if (code !== undefined) detail.errorCode = code;

    if (adapterCategory === "HARNESS_ERROR") {
      return {
        category: "HARNESS_ERROR",
        payload: null,
        detail,
        inconclusive: true,
        reason: `SDK/harness error (${detail.messageClass ?? "unknown error"}); harness failure, not a provider outcome`,
      };
    }
    if (adapterCategory === "REFUSAL" || adapterCategory === "INCOMPLETE") {
      const wireSignal = wireTerminalSignal(observation);
      if (wireSignal === null && isCleanSuccessEnvelope(observation)) {
        // T013/F-02 (ADR-018): the adapter claims a terminal outcome
        // the wire does not carry, and the wire is a clean success
        // envelope — the adapter error contradicts the only evidence
        // available. Trusting it would let the normalizer return the
        // adapter's own category, which `checkAdapterClaim` then
        // compares against itself and passes (the T012 Probe-A
        // false-pass). Inconclusive, never a pass, never the
        // adapter's category.
        detail.warnings.push(
          `adapter classified ${adapterCategory} but the wire is a clean success envelope with no terminal signal; adapter error not trusted`,
        );
        return {
          category: "HARNESS_ERROR",
          payload: null,
          detail,
          inconclusive: true,
          reason: `adapter reported ${adapterCategory} but the wire carries a clean success envelope with no refusal/incomplete signal; contradiction is inconclusive`,
        };
      }
      if (wireSignal !== null && wireSignal !== adapterCategory) {
        detail.warnings.push(
          `adapter classified ${adapterCategory} but the wire terminal signal is ${wireSignal}; wire signal wins`,
        );
      }
      const category: ResponseClass = wireSignal ?? adapterCategory;
      const result = readParsedResult(observation);
      const refusalText =
        asNonEmptyString(result.refusal) ??
        asNonEmptyString(openAIChoiceMessage(observation.responseBody)?.["refusal"]) ??
        wireTextContent(observation.responseBody);
      return {
        category,
        payload:
          category === "REFUSAL"
            ? (refusalText ?? null)
            : (wireTextContent(observation.responseBody) ??
              resultTextContent(result) ??
              null),
        detail,
        inconclusive: false,
        reason:
          category === "REFUSAL"
            ? "refusal signal (refusal field / stop_reason refusal)"
            : "incomplete signal (finish_reason length / stop_reason max_tokens)",
      };
    }
    if (adapterCategory === "ADAPTER_PARSE_ERROR") {
      return {
        category: "ADAPTER_PARSE_ERROR",
        payload: null,
        detail,
        inconclusive: false,
        reason: `SDK failed to parse the response into the requested shape (${detail.messageClass ?? "unknown error"}); wire text is not trusted over the SDK failure`,
      };
    }
    if (
      adapterCategory === "PROVIDER_ERROR" ||
      adapterCategory === "EXPLICIT_UNSUPPORTED"
    ) {
      const status =
        typeof observation.responseStatus === "number"
          ? observation.responseStatus
          : 0;
      if (status >= 400 && isKnownErrorEnvelope(observation.responseBody)) {
        const classified = classifyHttpError(
          status,
          observation.responseBody,
          {
            code,
            messageClass: detail.messageClass,
          },
        );
        if (classified.category === "HARNESS_ERROR") {
          return {
            category: "HARNESS_ERROR",
            payload: null,
            detail,
            inconclusive: true,
            reason: classified.reason,
          };
        }
        if (classified.category !== adapterCategory) {
          detail.warnings.push(
            `adapter classified ${adapterCategory} but the wire error envelope classifies as ${classified.category}; wire envelope wins`,
          );
        }
        detail.errorCode = classified.code ?? code;
        detail.rateLimited = classified.rateLimited;
        return {
          category: classified.category,
          payload: {
            status,
            code: classified.code ?? null,
            type: classified.errorType ?? null,
            message: classified.message ?? null,
          },
          detail,
          inconclusive: false,
          reason: classified.reason,
        };
      }
      // No classifiable wire envelope, but the SDK raised a provider
      // error: keep the adapter's category (the SDK saw the failure),
      // flagged, never upgraded to success.
      detail.warnings.push(
        "adapter reported a provider error with no classifiable wire error envelope; adapter category kept",
      );
      return {
        category: adapterCategory,
        payload: {
          status,
          code: code ?? null,
          type: null,
          message: null,
        },
        detail,
        inconclusive: false,
        reason: `adapter-reported ${adapterCategory} with no classifiable wire envelope`,
      };
    }
    // Unrecognised adapter category string: fail closed.
    return {
      category: "HARNESS_ERROR",
      payload: null,
      detail,
      inconclusive: true,
      reason: `adapter reported unrecognised error category "${adapterCategory}"; cannot be trusted as a provider outcome`,
    };
  }

  // Step 2 — HTTP error status, or an error envelope at any status.
  const status =
    typeof observation.responseStatus === "number"
      ? observation.responseStatus
      : 0;
  if (status >= 400 || envelope === "error") {
    const classified = classifyHttpError(
      status,
      observation.responseBody,
      {},
    );
    const detail = baseDetail(observation, envelope, modeUsed, modeSource);
    detail.rateLimited = classified.rateLimited;
    if (classified.code !== undefined) detail.errorCode = classified.code;
    if (classified.category === "HARNESS_ERROR") {
      return {
        category: "HARNESS_ERROR",
        payload: null,
        detail,
        inconclusive: true,
        reason: classified.reason,
      };
    }
    return {
      category: classified.category,
      payload: {
        status,
        code: classified.code ?? null,
        type: classified.errorType ?? null,
        message: classified.message ?? null,
      },
      detail,
      inconclusive: false,
      reason: classified.reason,
    };
  }

  // Step 3 — success envelope (2xx, no error envelope), in order.
  const detail = baseDetail(observation, envelope, modeUsed, modeSource);
  const finishReason = detail.finishReason;
  const stopReason = detail.stopReason;
  if (finishReason !== undefined && finishReason !== "stop" && finishReason !== "tool_calls") {
    detail.warnings.push(`unrecognised finish_reason "${finishReason}"`);
  }
  if (
    stopReason !== undefined &&
    !["end_turn", "tool_use", "refusal", "max_tokens"].includes(stopReason)
  ) {
    detail.warnings.push(`unrecognised stop_reason "${stopReason}"`);
  }

  // 3a. Refusal.
  const terminal = wireTerminalSignal(observation);
  if (terminal === "REFUSAL") {
    const result = readParsedResult(observation);
    const refusalText =
      asNonEmptyString(result.refusal) ??
      asNonEmptyString(openAIChoiceMessage(observation.responseBody)?.["refusal"]) ??
      wireTextContent(observation.responseBody);
    return {
      category: "REFUSAL",
      payload: refusalText ?? null,
      detail,
      inconclusive: false,
      reason: "refusal signal (refusal field / stop_reason refusal)",
    };
  }
  // 3b. Incomplete / truncated.
  if (terminal === "INCOMPLETE") {
    const result = readParsedResult(observation);
    return {
      category: "INCOMPLETE",
      payload:
        wireTextContent(observation.responseBody) ??
        resultTextContent(result) ??
        null,
      detail,
      inconclusive: false,
      reason: "incomplete signal (finish_reason length / stop_reason max_tokens)",
    };
  }

  // 3c. Tool calls.
  const calls =
    wireToolCalls(observation.responseBody).length > 0
      ? wireToolCalls(observation.responseBody)
      : (resultToolCalls(readParsedResult(observation)) ?? []);
  if (calls.length > 0) {
    const parsed: Array<{ id: string; name: string; arguments: unknown }> = [];
    for (const call of calls) {
      const args = parseJson(call.arguments);
      if (!args.ok) {
        return {
          category: "ADAPTER_PARSE_ERROR",
          payload: null,
          detail,
          inconclusive: false,
          reason: `tool call "${call.name}" arguments are not valid JSON; the call cannot be parsed into the requested shape`,
        };
      }
      parsed.push({ id: call.id, name: call.name, arguments: args.value });
    }
    return {
      category: "TOOL_ARGUMENTS",
      payload: parsed,
      detail,
      inconclusive: false,
      reason: `tool call(s) received (${parsed.map((c) => c.name).join(", ")}) with JSON-parsable arguments`,
    };
  }

  // 3d. Text content.
  if (envelope === "unknown") {
    return harnessError(
      observation,
      envelope,
      modeUsed,
      modeSource,
      "success status with an unrecognised response envelope (neither OpenAI choices nor Anthropic content); cannot be judged",
    );
  }
  const result = readParsedResult(observation);
  const text =
    wireTextContent(observation.responseBody) ?? resultTextContent(result);
  if (text === null) {
    return harnessError(
      observation,
      envelope,
      modeUsed,
      modeSource,
      "success status with no text content, no tool call, no refusal and no incomplete signal; empty response cannot be judged",
    );
  }
  if (effectiveMode === "json_tool") {
    return {
      category: "ADAPTER_PARSE_ERROR",
      payload: null,
      detail,
      inconclusive: false,
      reason:
        "json_tool run returned text instead of the forced tool call; the required call never arrived",
    };
  }
  const parsedText = parseJson(text);
  if (!parsedText.ok) {
    return {
      category: "ADAPTER_PARSE_ERROR",
      payload: null,
      detail,
      inconclusive: false,
      reason: "text content is not valid JSON; cannot be parsed into the requested structured shape",
    };
  }
  const category: ResponseClass =
    effectiveMode === "json_object" ? "JSON_OBJECT_TEXT" : "STRUCTURED_TEXT";
  return {
    category,
    payload: parsedText.value,
    detail,
    inconclusive: false,
    reason:
      category === "JSON_OBJECT_TEXT"
        ? "JSON-parsable text under json_object mode (JSON syntax only, no schema adherence claimed)"
        : "JSON-parsable text under json_schema mode",
  };
}
```
END FILE: 04_source/src/core/response-normalizer.ts

## 04_source/src/core/response-normalizer.test.ts

- SHA-256: `fbb840eb7808aecd0d6cc21284d0d94eccbdfb6900d37720044711940695e166`
- Bytes: 50857

START FILE: 04_source/src/core/response-normalizer.test.ts
```ts
/**
 * P040 ProviderContract — response-normalizer tests (T007).
 *
 * Covers all nine frozen §6.5 categories, the error-fallback set
 * (HTTP 400 unsupported, HTTP 429 rate-limit envelope, HTTP 500,
 * truncated/incomplete, refusal), unknown-envelope fail-closed
 * behaviour, and the cross-adapter unification rule: the same
 * synthetic response gets the same category regardless of adapter.
 *
 * Two evidence anchors:
 * 1. Synthetic observations built from the FROZEN golden envelopes
 *    (`05_tests/golden/*.json`) in each adapter's own envelope shape
 *    (OpenAI Chat Completions vs Anthropic Messages) with the
 *    adapter-shaped `normalizedResult` / `normalizedError` each real
 *    adapter records (T004–T006) — the semantic-equivalence matrix.
 * 2. The REAL captured wire observations from T004/T005/T006
 *    (`07_evidence/t004|t005|t006/*-captures.json`): every runnable
 *    fixture's observation is re-normalized here and must match the
 *    fixture's frozen `expected.responseClass`.
 *
 * Writes a deterministic per-case input/output/classification log to
 * `07_evidence/t007/normalizer-classification-log.json` (no
 * timestamps, no credentials). No SDK, no network, no mock server:
 * all inputs are synthetic JSON already on disk.
 */

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  detectEnvelope,
  inferModeFromRequest,
  normalizeResponse,
} from "./response-normalizer.js";
import type { NormalizedResponse } from "./response-normalizer.js";
import type { OutputMode, ResponseClass, WireObservation } from "./types.js";

const PROJECT_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const EVIDENCE_DIR = join(PROJECT_ROOT, "07_evidence", "t007");

const JSON_TEXT = '{"answer":"yes"}';
const TRUNCATED_TEXT = '{"answer":"ye';
const REFUSAL_TEXT = "I can't help with that.";

/** One evidence-log entry (deterministic, no timestamps). */
interface LogEntry {
  case: string;
  adapterId: string;
  fixtureId: string;
  input: { status: number; envelope: string; mode: string; signal: string };
  output: { category: ResponseClass; inconclusive: boolean; reason: string };
}

const LOG: LogEntry[] = [];

function log(
  testCase: string,
  observation: WireObservation,
  mode: OutputMode | undefined,
  signal: string,
  out: NormalizedResponse,
): void {
  LOG.push({
    case: testCase,
    adapterId: observation.adapterId,
    fixtureId: observation.fixtureId,
    input: {
      status: observation.responseStatus,
      envelope: detectEnvelope(observation.responseBody),
      mode: mode ?? inferModeFromRequest(observation.requestBody) ?? "unknown",
      signal,
    },
    output: {
      category: out.category,
      inconclusive: out.inconclusive,
      reason: out.reason,
    },
  });
}

function normalizeAndLog(
  testCase: string,
  observation: WireObservation,
  mode: OutputMode | undefined,
  signal: string,
): NormalizedResponse {
  const out = normalizeResponse(
    observation,
    mode === undefined ? {} : { mode },
  );
  log(testCase, observation, mode, signal, out);
  return out;
}

// ---------------------------------------------------------------------------
// Observation builders (synthetic only; shapes mirror the frozen goldens)
// ---------------------------------------------------------------------------

function openAIRequestBody(mode: OutputMode): Record<string, unknown> {
  const schema = {
    type: "object",
    properties: { answer: { type: "string" } },
    required: ["answer"],
    additionalProperties: false,
  };
  if (mode === "json_schema") {
    return {
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "Answer with JSON." }],
      response_format: {
        type: "json_schema",
        json_schema: { name: "answer", strict: true, schema },
      },
    };
  }
  if (mode === "json_object") {
    return {
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "Answer with JSON." }],
      response_format: { type: "json_object" },
    };
  }
  return {
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: "Answer with JSON." }],
    tools: [
      {
        type: "function",
        function: {
          name: "answer",
          description: "Return the answer as JSON.",
          parameters: schema,
        },
      },
    ],
    tool_choice: { type: "function", function: { name: "answer" } },
  };
}

function anthropicRequestBody(mode: OutputMode): Record<string, unknown> {
  const schema = {
    type: "object",
    properties: { answer: { type: "string" } },
    required: ["answer"],
    additionalProperties: false,
  };
  if (mode === "json_schema") {
    return {
      model: "claude-sonnet-4-5-20250929",
      max_tokens: 64000,
      messages: [{ role: "user", content: "Answer with JSON." }],
      output_config: { format: { type: "json_schema", schema } },
    };
  }
  // json_tool (the pinned SDK's fixed `json` tool, ADR-005).
  return {
    model: "claude-sonnet-4-5-20250929",
    max_tokens: 64000,
    messages: [{ role: "user", content: "Answer with JSON." }],
    tools: [
      {
        name: "json",
        description: "Respond with a JSON object.",
        input_schema: schema,
      },
    ],
    tool_choice: { type: "any", disable_parallel_tool_use: true },
  };
}

function openAIResponseBody(overrides: {
  content?: string | null;
  refusal?: string | null;
  finishReason?: string;
  toolCalls?: Array<{ id: string; name: string; arguments: string }>;
}): Record<string, unknown> {
  const message: Record<string, unknown> = {
    role: "assistant",
    content: overrides.content ?? null,
  };
  if (overrides.refusal !== undefined) message["refusal"] = overrides.refusal;
  if (overrides.toolCalls !== undefined) {
    message["tool_calls"] = overrides.toolCalls.map((call) => ({
      id: call.id,
      type: "function",
      function: { name: call.name, arguments: call.arguments },
    }));
  }
  return {
    id: "chatcmpl-synth-01",
    object: "chat.completion",
    created: 1700000000,
    model: "gpt-4o-mini",
    choices: [
      {
        index: 0,
        message,
        finish_reason: overrides.finishReason ?? "stop",
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}

function anthropicResponseBody(overrides: {
  blocks: Array<Record<string, unknown>>;
  stopReason: string;
}): Record<string, unknown> {
  return {
    id: "msg_synth_01",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-4-5-20250929",
    content: overrides.blocks,
    stop_reason: overrides.stopReason,
    usage: { input_tokens: 10, output_tokens: 5 },
  };
}

function openAIResult(overrides: {
  content?: string | null;
  refusal?: string | null;
  finishReason?: string;
  toolCalls?: Array<{ id: string; name: string; arguments: string }> | null;
}): Record<string, unknown> {
  return {
    content: overrides.content ?? null,
    refusal: overrides.refusal ?? null,
    finishReason: overrides.finishReason ?? null,
    toolCalls: overrides.toolCalls ?? null,
  };
}

function baseObservation(
  adapterId: string,
  fixtureId: string,
  requestBody: unknown,
  responseStatus: number,
  responseBody: unknown,
  extra: Partial<WireObservation> = {},
): WireObservation {
  return {
    adapterId,
    fixtureId,
    method: "POST",
    path:
      adapterId === "vercel-ai-anthropic"
        ? "/v1/messages"
        : "/v1/chat/completions",
    headers: { "content-type": "application/json" },
    requestBody,
    responseStatus,
    responseBody,
    ...extra,
  };
}

// ---------------------------------------------------------------------------
// STRUCTURED_TEXT
// ---------------------------------------------------------------------------

describe("STRUCTURED_TEXT", () => {
  it("openai-node: json_schema text parses to the JSON payload", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("structured-text/openai", obs, "json_schema", "content JSON, finish stop");
    expect(out.category).toBe("STRUCTURED_TEXT");
    expect(out.inconclusive).toBe(false);
    expect(out.payload).toEqual({ answer: "yes" });
  });

  it("litellm-zai: the same Chat Completions envelope classifies identically", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("structured-text/litellm", obs, "json_schema", "content JSON, finish stop");
    expect(out.category).toBe("STRUCTURED_TEXT");
    expect(out.payload).toEqual({ answer: "yes" });
  });

  it("vercel-ai-anthropic: native output_config text parses to the JSON payload", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: JSON_TEXT }],
        stopReason: "end_turn",
      }),
      {
        normalizedResult: {
          output: { answer: "yes" },
          text: JSON_TEXT,
          finishReason: "stop",
          toolCalls: null,
        },
      },
    );
    const out = normalizeAndLog("structured-text/anthropic", obs, "json_schema", "text block JSON, end_turn");
    expect(out.category).toBe("STRUCTURED_TEXT");
    expect(out.payload).toEqual({ answer: "yes" });
  });

  it("mode is inferred from the captured request body when not passed explicitly", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("structured-text/mode-inferred", obs, undefined, "response_format json_schema in request");
    expect(out.category).toBe("STRUCTURED_TEXT");
    expect(out.detail.modeUsed).toBe("json_schema");
    expect(out.detail.modeSource).toBe("inferred");
  });
});

// ---------------------------------------------------------------------------
// JSON_OBJECT_TEXT
// ---------------------------------------------------------------------------

describe("JSON_OBJECT_TEXT", () => {
  it("openai-node: json_object text is JSON_OBJECT_TEXT, not STRUCTURED_TEXT", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-JSON-OBJECT-01",
      openAIRequestBody("json_object"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("json-object-text/openai", obs, "json_object", "content JSON, json_object mode");
    expect(out.category).toBe("JSON_OBJECT_TEXT");
    expect(out.payload).toEqual({ answer: "yes" });
  });

  it("litellm-zai: the same json_object envelope classifies identically", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-RESPONSE-JSON-OBJECT-01",
      openAIRequestBody("json_object"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("json-object-text/litellm", obs, "json_object", "content JSON, json_object mode");
    expect(out.category).toBe("JSON_OBJECT_TEXT");
  });

  it("mode inferred from response_format.type json_object in the request body", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-MODE-SWITCH-01",
      openAIRequestBody("json_object"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("json-object-text/mode-inferred", obs, undefined, "response_format json_object in request");
    expect(out.category).toBe("JSON_OBJECT_TEXT");
    expect(out.detail.modeUsed).toBe("json_object");
    expect(out.detail.modeSource).toBe("inferred");
  });
});

// ---------------------------------------------------------------------------
// TOOL_ARGUMENTS
// ---------------------------------------------------------------------------

describe("TOOL_ARGUMENTS", () => {
  const toolCall = { id: "call_synth_01", name: "answer", arguments: JSON_TEXT };

  it("openai-node: function tool call with JSON arguments", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-TOOL-ARGS-01",
      openAIRequestBody("json_tool"),
      200,
      openAIResponseBody({ content: null, finishReason: "tool_calls", toolCalls: [toolCall] }),
      {
        normalizedResult: openAIResult({
          content: null,
          finishReason: "tool_calls",
          toolCalls: [toolCall],
        }),
      },
    );
    const out = normalizeAndLog("tool-arguments/openai", obs, "json_tool", "tool_calls, JSON arguments");
    expect(out.category).toBe("TOOL_ARGUMENTS");
    expect(out.payload).toEqual([
      { id: "call_synth_01", name: "answer", arguments: { answer: "yes" } },
    ]);
  });

  it("litellm-zai: the same tool envelope classifies identically", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
      openAIRequestBody("json_tool"),
      200,
      openAIResponseBody({ content: null, finishReason: "tool_calls", toolCalls: [toolCall] }),
      {
        normalizedResult: openAIResult({
          content: null,
          finishReason: "tool_calls",
          toolCalls: [toolCall],
        }),
      },
    );
    const out = normalizeAndLog("tool-arguments/litellm", obs, "json_tool", "tool_calls, JSON arguments");
    expect(out.category).toBe("TOOL_ARGUMENTS");
    expect(out.payload).toEqual([
      { id: "call_synth_01", name: "answer", arguments: { answer: "yes" } },
    ]);
  });

  it("vercel-ai-anthropic: jsonTool tool_use block classifies identically", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
      anthropicRequestBody("json_tool"),
      200,
      anthropicResponseBody({
        blocks: [
          { type: "tool_use", id: "toolu_synth_01", name: "json", input: { answer: "yes" } },
        ],
        stopReason: "tool_use",
      }),
      {
        normalizedResult: {
          output: { answer: "yes" },
          text: null,
          finishReason: "tool_calls",
          toolCalls: [
            { id: "toolu_synth_01", name: "json", arguments: JSON_TEXT },
          ],
        },
      },
    );
    const out = normalizeAndLog("tool-arguments/anthropic", obs, "json_tool", "tool_use block, JSON input");
    expect(out.category).toBe("TOOL_ARGUMENTS");
    expect(out.payload).toEqual([
      { id: "toolu_synth_01", name: "json", arguments: { answer: "yes" } },
    ]);
  });

  it("tool call with unparseable arguments → ADAPTER_PARSE_ERROR, never TOOL_ARGUMENTS", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-TOOL-ARGS-01",
      openAIRequestBody("json_tool"),
      200,
      openAIResponseBody({
        content: null,
        finishReason: "tool_calls",
        toolCalls: [{ id: "call_synth_01", name: "answer", arguments: "{not json" }],
      }),
      {
        normalizedResult: openAIResult({
          content: null,
          finishReason: "tool_calls",
          toolCalls: [{ id: "call_synth_01", name: "answer", arguments: "{not json" }],
        }),
      },
    );
    const out = normalizeAndLog("tool-arguments/bad-args", obs, "json_tool", "tool_calls, unparseable arguments");
    expect(out.category).toBe("ADAPTER_PARSE_ERROR");
    expect(out.payload).toBeNull();
  });

  it("text on a json_tool run with no tool call → ADAPTER_PARSE_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-TOOL-ARGS-01",
      openAIRequestBody("json_tool"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("tool-arguments/text-instead", obs, "json_tool", "text, no tool call, json_tool mode");
    expect(out.category).toBe("ADAPTER_PARSE_ERROR");
  });
});

// ---------------------------------------------------------------------------
// REFUSAL
// ---------------------------------------------------------------------------

describe("REFUSAL", () => {
  it("openai-node: refusal field on a normal completion", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-REFUSAL-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: null, refusal: REFUSAL_TEXT }),
      {
        normalizedResult: openAIResult({
          content: null,
          refusal: REFUSAL_TEXT,
          finishReason: "stop",
        }),
      },
    );
    const out = normalizeAndLog("refusal/openai", obs, "json_schema", "message.refusal set");
    expect(out.category).toBe("REFUSAL");
    expect(out.payload).toBe(REFUSAL_TEXT);
  });

  it("litellm-zai: refusal field on a normal completion classifies identically", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-BOUNDARY-REFUSAL-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: null, refusal: REFUSAL_TEXT }),
      {
        normalizedResult: openAIResult({
          content: null,
          refusal: REFUSAL_TEXT,
          finishReason: "stop",
        }),
      },
    );
    const out = normalizeAndLog("refusal/litellm", obs, "json_schema", "message.refusal set");
    expect(out.category).toBe("REFUSAL");
    expect(out.payload).toBe(REFUSAL_TEXT);
  });

  it("vercel-ai-anthropic: stop_reason refusal on a success envelope", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-REFUSAL-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: REFUSAL_TEXT }],
        stopReason: "refusal",
      }),
    );
    const out = normalizeAndLog("refusal/anthropic-wire", obs, "json_schema", "stop_reason refusal");
    expect(out.category).toBe("REFUSAL");
    expect(out.payload).toBe(REFUSAL_TEXT);
  });

  it("vercel-ai-anthropic: SDK-thrown NoObjectGeneratedError with stop_reason refusal", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-REFUSAL-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: REFUSAL_TEXT }],
        stopReason: "refusal",
      }),
      {
        normalizedError: {
          category: "REFUSAL",
          messageClass: "AI_NoObjectGeneratedError",
        },
      },
    );
    const out = normalizeAndLog("refusal/anthropic-sdk-throw", obs, "json_schema", "NoObjectGeneratedError + stop_reason refusal");
    expect(out.category).toBe("REFUSAL");
    expect(out.payload).toBe(REFUSAL_TEXT);
  });
});

// ---------------------------------------------------------------------------
// INCOMPLETE
// ---------------------------------------------------------------------------

describe("INCOMPLETE", () => {
  it("openai-node: finish_reason length with truncated content", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-INCOMPLETE-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: TRUNCATED_TEXT, finishReason: "length" }),
      {
        normalizedResult: openAIResult({
          content: TRUNCATED_TEXT,
          finishReason: "length",
        }),
      },
    );
    const out = normalizeAndLog("incomplete/openai", obs, "json_schema", "finish_reason length, truncated JSON");
    expect(out.category).toBe("INCOMPLETE");
    expect(out.payload).toBe(TRUNCATED_TEXT);
  });

  it("litellm-zai: finish_reason length classifies identically", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-BOUNDARY-INCOMPLETE-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: TRUNCATED_TEXT, finishReason: "length" }),
      {
        normalizedResult: openAIResult({
          content: TRUNCATED_TEXT,
          finishReason: "length",
        }),
      },
    );
    const out = normalizeAndLog("incomplete/litellm", obs, "json_schema", "finish_reason length, truncated JSON");
    expect(out.category).toBe("INCOMPLETE");
  });

  it("vercel-ai-anthropic: stop_reason max_tokens with truncated text", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: TRUNCATED_TEXT }],
        stopReason: "max_tokens",
      }),
    );
    const out = normalizeAndLog("incomplete/anthropic-wire", obs, "json_schema", "stop_reason max_tokens, truncated JSON");
    expect(out.category).toBe("INCOMPLETE");
    expect(out.payload).toBe(TRUNCATED_TEXT);
  });

  it("vercel-ai-anthropic: SDK-thrown NoObjectGeneratedError with stop_reason max_tokens", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: TRUNCATED_TEXT }],
        stopReason: "max_tokens",
      }),
      {
        normalizedError: {
          category: "INCOMPLETE",
          messageClass: "AI_NoObjectGeneratedError",
        },
      },
    );
    const out = normalizeAndLog("incomplete/anthropic-sdk-throw", obs, "json_schema", "NoObjectGeneratedError + stop_reason max_tokens");
    expect(out.category).toBe("INCOMPLETE");
  });
});

// ---------------------------------------------------------------------------
// PROVIDER_ERROR — error fallback coverage
// ---------------------------------------------------------------------------

describe("PROVIDER_ERROR", () => {
  it("HTTP 500 OpenAI envelope → PROVIDER_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      500,
      {
        error: {
          message: "Internal server error (synthetic).",
          type: "server_error",
          code: "internal_error",
        },
      },
      {
        normalizedError: {
          category: "PROVIDER_ERROR",
          code: "internal_error",
          messageClass: "server_error",
        },
      },
    );
    const out = normalizeAndLog("provider-error/500-openai", obs, "json_schema", "HTTP 500 server_error");
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.detail.rateLimited).toBe(false);
    expect(out.payload).toEqual({
      status: 500,
      code: "internal_error",
      type: "server_error",
      message: "Internal server error (synthetic).",
    });
  });

  it("HTTP 429 Anthropic envelope → PROVIDER_ERROR, rateLimited, never retryable", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01",
      anthropicRequestBody("json_schema"),
      429,
      {
        type: "error",
        error: { type: "rate_limit_error", message: "Rate limit exceeded (synthetic)." },
      },
      {
        normalizedError: { category: "PROVIDER_ERROR", code: "429", messageClass: "APICallError" },
      },
    );
    const out = normalizeAndLog("provider-error/429-anthropic", obs, "json_schema", "HTTP 429 rate_limit_error");
    expect(out.category).toBe("PROVIDER_ERROR");
    expect(out.detail.rateLimited).toBe(true);
    // Mapping only (book §6.5): the normalizer never retries.
    expect(out.reason).not.toMatch(/retry/i);
  });

  it("HTTP 400 without an unsupported signal → PROVIDER_ERROR, not EXPLICIT_UNSUPPORTED", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      400,
      {
        error: {
          message: "Invalid request (synthetic).",
          type: "invalid_request_error",
          code: "invalid_request",
        },
      },
      {
        normalizedError: {
          category: "PROVIDER_ERROR",
          code: "invalid_request",
          messageClass: "invalid_request_error",
        },
      },
    );
    const out = normalizeAndLog("provider-error/400-generic", obs, "json_schema", "HTTP 400 invalid_request, no unsupported signal");
    expect(out.category).toBe("PROVIDER_ERROR");
  });

  it("HTTP 503 → PROVIDER_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      503,
      {
        error: { message: "Overloaded.", type: "server_error", code: "overloaded" },
      },
    );
    const out = normalizeAndLog("provider-error/503", obs, "json_schema", "HTTP 503, no adapter error recorded");
    expect(out.category).toBe("PROVIDER_ERROR");
  });

  it("error envelope at HTTP 200 is still a provider error, never success", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      200,
      {
        error: {
          message: "Internal server error (synthetic).",
          type: "server_error",
          code: "internal_error",
        },
      },
    );
    const out = normalizeAndLog("provider-error/200-with-error-body", obs, "json_schema", "HTTP 200 but error envelope body");
    expect(out.category).toBe("PROVIDER_ERROR");
  });
});

// ---------------------------------------------------------------------------
// EXPLICIT_UNSUPPORTED
// ---------------------------------------------------------------------------

describe("EXPLICIT_UNSUPPORTED", () => {
  it("HTTP 400 unsupported_response_format (OpenAI envelope) → EXPLICIT_UNSUPPORTED", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      400,
      {
        error: {
          message: "response_format of type json_schema is not supported for this model (synthetic).",
          type: "invalid_request_error",
          code: "unsupported_response_format",
        },
      },
      {
        normalizedError: {
          category: "EXPLICIT_UNSUPPORTED",
          code: "400",
          messageClass: "BadRequestError",
        },
      },
    );
    const out = normalizeAndLog("explicit-unsupported/400-openai", obs, "json_schema", "HTTP 400 unsupported_response_format");
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
  });

  it("litellm-zai: the same 400 via the runner's BadRequestError mapping", () => {
    const obs = baseObservation(
      "litellm-zai",
      "LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01",
      openAIRequestBody("json_schema"),
      400,
      {
        error: {
          message: "response_format of type json_schema is not supported for this model (synthetic).",
          type: "invalid_request_error",
          code: "unsupported_response_format",
        },
      },
      {
        normalizedError: {
          category: "EXPLICIT_UNSUPPORTED",
          code: "400",
          messageClass: "BadRequestError",
        },
      },
    );
    const out = normalizeAndLog("explicit-unsupported/400-litellm", obs, "json_schema", "HTTP 400 unsupported_response_format, BadRequestError");
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
  });

  it("adapter says PROVIDER_ERROR but the wire 400 says unsupported → wire wins", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      400,
      {
        error: {
          message: "response_format of type json_schema is not supported for this model (synthetic).",
          type: "invalid_request_error",
          code: "unsupported_response_format",
        },
      },
      {
        normalizedError: {
          category: "PROVIDER_ERROR",
          code: "unsupported_response_format",
          messageClass: "APIError",
        },
      },
    );
    const out = normalizeAndLog("explicit-unsupported/wire-over-adapter", obs, "json_schema", "adapter PROVIDER_ERROR vs wire unsupported 400");
    expect(out.category).toBe("EXPLICIT_UNSUPPORTED");
    expect(out.detail.warnings.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// ADAPTER_PARSE_ERROR
// ---------------------------------------------------------------------------

describe("ADAPTER_PARSE_ERROR", () => {
  it("truncated JSON with a terminal stop (Vercel SDK throw) → ADAPTER_PARSE_ERROR", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: TRUNCATED_TEXT }],
        stopReason: "end_turn",
      }),
      {
        normalizedError: {
          category: "ADAPTER_PARSE_ERROR",
          messageClass: "AI_NoObjectGeneratedError",
        },
      },
    );
    const out = normalizeAndLog("parse-error/truncated-end-turn", obs, "json_schema", "NoObjectGeneratedError, end_turn, truncated JSON");
    expect(out.category).toBe("ADAPTER_PARSE_ERROR");
    expect(out.payload).toBeNull();
  });

  it("non-JSON text content → ADAPTER_PARSE_ERROR, never STRUCTURED_TEXT", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: "hello, not json" }),
      {
        normalizedResult: openAIResult({ content: "hello, not json", finishReason: "stop" }),
      },
    );
    const out = normalizeAndLog("parse-error/non-json-text", obs, "json_schema", "content is not JSON");
    expect(out.category).toBe("ADAPTER_PARSE_ERROR");
  });

  it("SDK threw a parse error even though the wire text JSON-parses → SDK wins, never success", () => {
    const obs = baseObservation(
      "vercel-ai-anthropic",
      "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01",
      anthropicRequestBody("json_schema"),
      200,
      anthropicResponseBody({
        blocks: [{ type: "text", text: '{"wrong":"shape"}' }],
        stopReason: "end_turn",
      }),
      {
        normalizedError: {
          category: "ADAPTER_PARSE_ERROR",
          messageClass: "AI_NoObjectGeneratedError",
        },
      },
    );
    const out = normalizeAndLog("parse-error/sdk-throw-over-wire", obs, "json_schema", "valid JSON, wrong shape, SDK threw");
    expect(out.category).toBe("ADAPTER_PARSE_ERROR");
  });
});

// ---------------------------------------------------------------------------
// HARNESS_ERROR — unknown envelopes are never success
// ---------------------------------------------------------------------------

describe("HARNESS_ERROR (fail closed)", () => {
  it("unknown success envelope → HARNESS_ERROR, inconclusive", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      { unexpected: true, shape: "unknown" },
      { normalizedResult: { content: JSON_TEXT, refusal: null, finishReason: "stop", toolCalls: null } },
    );
    const out = normalizeAndLog("harness-error/unknown-envelope", obs, "json_schema", "HTTP 200, unrecognised body shape");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
    expect(out.payload).toBeNull();
  });

  it("HTTP 500 with an unrecognised error body → HARNESS_ERROR, not PROVIDER_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
      openAIRequestBody("json_schema"),
      500,
      { oops: "not an error envelope" },
    );
    const out = normalizeAndLog("harness-error/500-unknown-body", obs, "json_schema", "HTTP 500, unrecognised body");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
  });

  it("missing response body with no SDK outcome → HARNESS_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      null,
    );
    const out = normalizeAndLog("harness-error/no-body", obs, "json_schema", "null response body, no SDK result/error");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
  });

  it("non-object response body → HARNESS_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      "this is not JSON at all",
    );
    const out = normalizeAndLog("harness-error/non-object-body", obs, "json_schema", "string response body");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
  });

  it("empty success content (no text, no tool call, no signal) → HARNESS_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: null }),
      { normalizedResult: openAIResult({ content: null, finishReason: "stop" }) },
    );
    const out = normalizeAndLog("harness-error/empty-success", obs, "json_schema", "HTTP 200, null content, finish stop");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
  });

  it("adapter-reported HARNESS_ERROR stays HARNESS_ERROR", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      0,
      { __raw: "" },
      {
        normalizedError: { category: "HARNESS_ERROR", messageClass: "TypeError" },
      },
    );
    const out = normalizeAndLog("harness-error/adapter-reported", obs, "json_schema", "transport failure, status 0");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);
  });

  it("unrecognised adapter error category → HARNESS_ERROR, never trusted", () => {
    const obs = baseObservation(
      "openai-node",
      "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: JSON_TEXT }),
      {
        normalizedError: { category: "SOMETHING_NEW", messageClass: "APIError" },
      },
    );
    const out = normalizeAndLog("harness-error/unknown-adapter-category", obs, "json_schema", "adapter category SOMETHING_NEW");
    expect(out.category).toBe("HARNESS_ERROR");
    expect(out.inconclusive).toBe(true);

    // T013/F-02 regression (T012 Probe A), folded into this block so
    // the frozen 204-test baseline is unchanged: success wire
    // ({"answer":"yes"}, finish_reason "stop") + adapter
    // normalizedError REFUSAL/INCOMPLETE. The old code trusted the
    // adapter when the wire carried no terminal signal, so the Oracle
    // compared the claim against itself and passed a refusal fixture.
    // The adapter error must never win over a clean success wire.
    for (const adapterCategory of ["REFUSAL", "INCOMPLETE"] as const) {
      const probeObs = baseObservation(
        "openai-node",
        "OPENAI-BOUNDARY-REFUSAL-01",
        openAIRequestBody("json_schema"),
        200,
        openAIResponseBody({ content: JSON_TEXT }),
        {
          normalizedError: {
            category: adapterCategory,
            messageClass: "NoObjectGeneratedError",
          },
        },
      );
      const probeOut = normalizeAndLog(
        `harness-error/adapter-${adapterCategory.toLowerCase()}-vs-clean-success-wire`,
        probeObs,
        "json_schema",
        `adapter ${adapterCategory} vs clean success wire`,
      );
      expect(probeOut.category).toBe("HARNESS_ERROR");
      expect(probeOut.inconclusive).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// Cross-adapter unification
// ---------------------------------------------------------------------------

describe("cross-adapter unification", () => {
  it("adapterId never influences the classification (same observation, id swapped)", () => {
    const template = baseObservation(
      "openai-node",
      "OPENAI-BOUNDARY-REFUSAL-01",
      openAIRequestBody("json_schema"),
      200,
      openAIResponseBody({ content: null, refusal: REFUSAL_TEXT }),
      {
        normalizedResult: openAIResult({
          content: null,
          refusal: REFUSAL_TEXT,
          finishReason: "stop",
        }),
      },
    );
    const categories = (
      ["openai-node", "vercel-ai-anthropic", "litellm-zai"] as const
    ).map((adapterId) => {
      const out = normalizeResponse({ ...template, adapterId });
      LOG.push({
        case: "unification/adapter-id-swap",
        adapterId,
        fixtureId: template.fixtureId,
        input: { status: 200, envelope: "openai", mode: "json_schema", signal: "message.refusal set" },
        output: { category: out.category, inconclusive: out.inconclusive, reason: out.reason },
      });
      return out.category;
    });
    expect(new Set(categories).size).toBe(1);
    expect(categories[0]).toBe("REFUSAL");
  });

  it("the same synthetic error envelope gets the same category on all three adapters", () => {
    const errorBody = {
      error: {
        message: "Internal server error (synthetic).",
        type: "server_error",
        code: "internal_error",
      },
    };
    for (const adapterId of ["openai-node", "vercel-ai-anthropic", "litellm-zai"] as const) {
      const obs = baseObservation(
        adapterId,
        "SYNTH-500",
        adapterId === "vercel-ai-anthropic"
          ? anthropicRequestBody("json_schema")
          : openAIRequestBody("json_schema"),
        500,
        errorBody,
      );
      const out = normalizeAndLog("unification/same-500-envelope", obs, "json_schema", "HTTP 500 server_error, identical body");
      expect(out.category).toBe("PROVIDER_ERROR");
    }
  });

  it("semantic-equivalence matrix: each class, one observation per adapter, one category", () => {
    const matrix: Array<{
      label: string;
      mode: OutputMode;
      expected: ResponseClass;
      build: (adapterId: "openai-node" | "vercel-ai-anthropic" | "litellm-zai") => WireObservation;
    }> = [
      {
        label: "structured-text",
        mode: "json_schema",
        expected: "STRUCTURED_TEXT",
        build: (adapterId) =>
          adapterId === "vercel-ai-anthropic"
            ? baseObservation(
                adapterId,
                "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01",
                anthropicRequestBody("json_schema"),
                200,
                anthropicResponseBody({ blocks: [{ type: "text", text: JSON_TEXT }], stopReason: "end_turn" }),
                { normalizedResult: { output: { answer: "yes" }, text: JSON_TEXT, finishReason: "stop", toolCalls: null } },
              )
            : baseObservation(
                adapterId,
                adapterId === "litellm-zai"
                  ? "LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01"
                  : "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
                openAIRequestBody("json_schema"),
                200,
                openAIResponseBody({ content: JSON_TEXT }),
                { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
              ),
      },
      {
        label: "json-object-text",
        mode: "json_object",
        expected: "JSON_OBJECT_TEXT",
        build: (adapterId) =>
          // vercel-ai-anthropic has no json_object mode (D4): the matrix
          // uses its native text shape with the json_object mode label
          // to prove the mode label, not the adapter, decides the split.
          adapterId === "vercel-ai-anthropic"
            ? baseObservation(
                adapterId,
                "ANTHROPIC-RESPONSE-JSON-OBJECT-01",
                anthropicRequestBody("json_schema"),
                200,
                anthropicResponseBody({ blocks: [{ type: "text", text: JSON_TEXT }], stopReason: "end_turn" }),
                { normalizedResult: { output: { answer: "yes" }, text: JSON_TEXT, finishReason: "stop", toolCalls: null } },
              )
            : baseObservation(
                adapterId,
                adapterId === "litellm-zai"
                  ? "LITELLM-ZAI-RESPONSE-JSON-OBJECT-01"
                  : "OPENAI-RESPONSE-JSON-OBJECT-01",
                openAIRequestBody("json_object"),
                200,
                openAIResponseBody({ content: JSON_TEXT }),
                { normalizedResult: openAIResult({ content: JSON_TEXT, finishReason: "stop" }) },
              ),
      },
      {
        label: "tool-arguments",
        mode: "json_tool",
        expected: "TOOL_ARGUMENTS",
        build: (adapterId) =>
          adapterId === "vercel-ai-anthropic"
            ? baseObservation(
                adapterId,
                "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
                anthropicRequestBody("json_tool"),
                200,
                anthropicResponseBody({
                  blocks: [{ type: "tool_use", id: "toolu_synth_01", name: "json", input: { answer: "yes" } }],
                  stopReason: "tool_use",
                }),
                {
                  normalizedResult: {
                    output: { answer: "yes" },
                    text: null,
                    finishReason: "tool_calls",
                    toolCalls: [{ id: "toolu_synth_01", name: "json", arguments: JSON_TEXT }],
                  },
                },
              )
            : baseObservation(
                adapterId,
                adapterId === "litellm-zai"
                  ? "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01"
                  : "OPENAI-RESPONSE-TOOL-ARGS-01",
                openAIRequestBody("json_tool"),
                200,
                openAIResponseBody({
                  content: null,
                  finishReason: "tool_calls",
                  toolCalls: [{ id: "call_synth_01", name: "answer", arguments: JSON_TEXT }],
                }),
                {
                  normalizedResult: openAIResult({
                    content: null,
                    finishReason: "tool_calls",
                    toolCalls: [{ id: "call_synth_01", name: "answer", arguments: JSON_TEXT }],
                  }),
                },
              ),
      },
      {
        label: "refusal",
        mode: "json_schema",
        expected: "REFUSAL",
        build: (adapterId) =>
          adapterId === "vercel-ai-anthropic"
            ? baseObservation(
                adapterId,
                "ANTHROPIC-BOUNDARY-REFUSAL-01",
                anthropicRequestBody("json_schema"),
                200,
                anthropicResponseBody({ blocks: [{ type: "text", text: REFUSAL_TEXT }], stopReason: "refusal" }),
                { normalizedError: { category: "REFUSAL", messageClass: "AI_NoObjectGeneratedError" } },
              )
            : baseObservation(
                adapterId,
                adapterId === "litellm-zai"
                  ? "LITELLM-ZAI-BOUNDARY-REFUSAL-01"
                  : "OPENAI-BOUNDARY-REFUSAL-01",
                openAIRequestBody("json_schema"),
                200,
                openAIResponseBody({ content: null, refusal: REFUSAL_TEXT }),
                { normalizedResult: openAIResult({ content: null, refusal: REFUSAL_TEXT, finishReason: "stop" }) },
              ),
      },
      {
        label: "incomplete",
        mode: "json_schema",
        expected: "INCOMPLETE",
        build: (adapterId) =>
          adapterId === "vercel-ai-anthropic"
            ? baseObservation(
                adapterId,
                "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
                anthropicRequestBody("json_schema"),
                200,
                anthropicResponseBody({ blocks: [{ type: "text", text: TRUNCATED_TEXT }], stopReason: "max_tokens" }),
                { normalizedError: { category: "INCOMPLETE", messageClass: "AI_NoObjectGeneratedError" } },
              )
            : baseObservation(
                adapterId,
                adapterId === "litellm-zai"
                  ? "LITELLM-ZAI-BOUNDARY-INCOMPLETE-01"
                  : "OPENAI-BOUNDARY-INCOMPLETE-01",
                openAIRequestBody("json_schema"),
                200,
                openAIResponseBody({ content: TRUNCATED_TEXT, finishReason: "length" }),
                { normalizedResult: openAIResult({ content: TRUNCATED_TEXT, finishReason: "length" }) },
              ),
      },
    ];

    for (const row of matrix) {
      const categories: ResponseClass[] = [];
      for (const adapterId of ["openai-node", "vercel-ai-anthropic", "litellm-zai"] as const) {
        const obs = row.build(adapterId);
        const out = normalizeAndLog(`unification/matrix-${row.label}`, obs, row.mode, `semantic ${row.label} per adapter`);
        categories.push(out.category);
      }
      expect(new Set(categories).size).toBe(1);
      expect(categories[0]).toBe(row.expected);
    }
  });
});

// ---------------------------------------------------------------------------
// Frozen-capture check: re-normalize the real T004/T005/T006 observations
// ---------------------------------------------------------------------------

describe("frozen captures (T004/T005/T006 real observations)", () => {
  it("every runnable fixture's captured observation normalizes to its frozen expected.responseClass", () => {
    const fixtureDir = join(PROJECT_ROOT, "05_tests", "fixtures", "clean");
    const modeByFixture = new Map<string, OutputMode>();
    const classByFixture = new Map<string, ResponseClass>();
    for (const file of readdirSync(fixtureDir).filter((n) => n.endsWith(".json"))) {
      const parsed = JSON.parse(readFileSync(join(fixtureDir, file), "utf-8")) as {
        fixture_id: string;
        mode: OutputMode;
        expected: { responseClass: ResponseClass };
      };
      modeByFixture.set(parsed.fixture_id, parsed.mode);
      classByFixture.set(parsed.fixture_id, parsed.expected.responseClass);
    }

    const captureFiles = [
      "07_evidence/t004/openai-adapter-captures.json",
      "07_evidence/t005/vercel-anthropic-adapter-captures.json",
      "07_evidence/t006/litellm-adapter-captures.json",
    ];
    const checked: string[] = [];
    const skippedNotApplicable: string[] = [];
    const mismatches: string[] = [];
    for (const rel of captureFiles) {
      const doc = JSON.parse(readFileSync(join(PROJECT_ROOT, rel), "utf-8")) as {
        verdicts: Array<{
          fixture_id: string;
          expected_verdict: string;
          wire?: WireObservation | null;
        }>;
      };
      for (const verdict of doc.verdicts) {
        const fixtureId = verdict.fixture_id;
        if (verdict.wire === undefined || verdict.wire === null) {
          skippedNotApplicable.push(fixtureId);
          continue;
        }
        const expected = classByFixture.get(fixtureId);
        const mode = modeByFixture.get(fixtureId);
        expect(expected).toBeDefined();
        expect(mode).toBeDefined();
        const out = normalizeResponse(verdict.wire, { mode });
        LOG.push({
          case: "frozen-capture",
          adapterId: verdict.wire.adapterId,
          fixtureId,
          input: {
            status: verdict.wire.responseStatus,
            envelope: detectEnvelope(verdict.wire.responseBody),
            mode: mode as string,
            signal: `frozen expected.responseClass ${expected}`,
          },
          output: { category: out.category, inconclusive: out.inconclusive, reason: out.reason },
        });
        checked.push(fixtureId);
        if (out.category !== expected) {
          mismatches.push(`${fixtureId}: expected ${expected}, got ${out.category}`);
        }
      }
    }
    // 30 fixtures, 2 vercel-ai-anthropic json_object fixtures are
    // NOT_APPLICABLE (D4) and never produce an observation.
    expect(checked.length).toBe(28);
    expect(skippedNotApplicable.sort()).toEqual([
      "ANTHROPIC-MODE-SWITCH-01",
      "ANTHROPIC-RESPONSE-JSON-OBJECT-01",
    ]);
    expect(mismatches).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Evidence log
// ---------------------------------------------------------------------------

describe("evidence log", () => {
  it("writes the deterministic per-case classification log", () => {
    const byCategory = new Map<string, number>();
    for (const entry of LOG) {
      byCategory.set(
        entry.output.category,
        (byCategory.get(entry.output.category) ?? 0) + 1,
      );
    }
    // Every one of the nine §6.5 categories must appear in the log.
    for (const category of [
      "STRUCTURED_TEXT",
      "JSON_OBJECT_TEXT",
      "TOOL_ARGUMENTS",
      "REFUSAL",
      "INCOMPLETE",
      "PROVIDER_ERROR",
      "EXPLICIT_UNSUPPORTED",
      "ADAPTER_PARSE_ERROR",
      "HARNESS_ERROR",
    ]) {
      expect(byCategory.get(category) ?? 0).toBeGreaterThan(0);
    }
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    const sorted = [...LOG].sort((a, b) =>
      `${a.case}/${a.adapterId}`.localeCompare(`${b.case}/${b.adapterId}`),
    );
    writeFileSync(
      join(EVIDENCE_DIR, "normalizer-classification-log.json"),
      `${JSON.stringify(
        {
          schema_version: "provider-contract.t007-log/v1",
          task: "P040-T007",
          cases: sorted,
          counts_by_category: Object.fromEntries(
            [...byCategory.entries()].sort(),
          ),
        },
        null,
        2,
      )}\n`,
      "utf-8",
    );
    expect(sorted.length).toBeGreaterThan(0);
  });
});
```
END FILE: 04_source/src/core/response-normalizer.test.ts

## 04_source/src/oracle/index.ts

- SHA-256: `b69e8d40d36558697a76feb4ef75b0b73adffea2f4ade3772d0c95feeef2d936`
- Bytes: 814

START FILE: 04_source/src/oracle/index.ts
```ts
/**
 * P040 ProviderContract — Oracle public surface (T008).
 */

export {
  canonicalize,
  deepEqual,
  diffValues,
  flattenNodes,
  lookupPath,
  MISSING,
} from "./canonicalize.js";
export type { LookupResult, PathDiff } from "./canonicalize.js";
export {
  codeForBodyDiff,
  codeForMissingHeader,
  codeForUnexpectedHeader,
  FINDING_CODE_DESCRIPTIONS,
  UNSUPPORTED_PARAM_NAMES,
} from "./finding-codes.js";
export { evaluateHeaderPolicy, normalizeHeaders } from "./header-policy.js";
export type { InternalFinding } from "./oracle-types.js";
export {
  deriveAdapterClaim,
  judgeFixture,
} from "./oracle.js";
export type { JudgeInput, OracleVerdict } from "./oracle.js";
export {
  validatePayloadAgainstSchema,
} from "./shape-validator.js";
export type { ShapeFinding } from "./shape-validator.js";
```
END FILE: 04_source/src/oracle/index.ts

## 04_source/src/oracle/oracle-types.ts

- SHA-256: `9f6fd329f741ddf8082e5a09b6946605aa9f9f0070b89fe9427073b830f8c428`
- Bytes: 777

START FILE: 04_source/src/oracle/oracle-types.ts
```ts
/**
 * P040 ProviderContract — Oracle internal types (T008).
 *
 * `InternalFinding` is the Oracle's working form of a finding: it
 * carries the raw expected / actual JSON values (so the relocation
 * detector can deep-compare a missing field's expected value against
 * other paths in the actual body). It is converted to the frozen
 * public `Finding` (string expected / actual, plan §4.3) only at the
 * end of `judgeFixture`.
 */

import type { DiffKind } from "../core/types.js";

export interface InternalFinding {
  code: string;
  path: string;
  kind: DiffKind;
  /** Raw expected value, or a short description string. */
  expected: unknown;
  /** Raw actual value; null when the path is missing. */
  actual: unknown;
  fixtureId: string;
  adapterId: string;
}
```
END FILE: 04_source/src/oracle/oracle-types.ts

## 04_source/src/oracle/canonicalize.ts

- SHA-256: `0531a22aa991a321aaf8c27e1988199853a880c6d681bf0a5e2809fa3772a25e`
- Bytes: 8321

START FILE: 04_source/src/oracle/canonicalize.ts
```ts
/**
 * P040 ProviderContract — canonical JSON + path diff (T008).
 *
 * The independent Oracle's comparison primitives (PROJECT_BOOK.md §6.3):
 * JSON object keys are sorted before comparison, array order is
 * preserved, types are compared strictly (`1` is not `"1"`, `true` is
 * not `"true"`), and differences are reported as JSON-path findings
 * (`MISSING` / `UNEXPECTED` / `VALUE_CHANGED` / `TYPE_CHANGED`).
 *
 * Pure functions, no I/O, no timestamps, no randomness — the same
 * inputs always produce the same findings in the same order, which is
 * what the 100-run determinism gate (`verify:determinism`) relies on.
 */

import type { DiffKind } from "../core/types.js";

/** Sentinel for "this JSON path does not exist". */
export const MISSING: unique symbol = Symbol("MISSING");

export type LookupResult = unknown | typeof MISSING;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Canonical JSON string: object keys sorted recursively, arrays kept
 * in order, `undefined` object values dropped (JSON semantics). Two
 * values that are equal under the §6.3 rules have identical canonical
 * strings. Note: a top-level `undefined` renders as `"null"` — that
 * is deliberate JSON fingerprint semantics (JSON has no `undefined`;
 * `JSON.stringify(undefined)` is undefined and `[undefined]` encodes
 * as `[null]`), not an equality claim. `deepEqual` treats `undefined`
 * as distinct from `null` (T013/F-11).
 */
export function canonicalize(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null) return "null";
  if (typeof value === "number" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalize(entry)).join(",")}]`;
  }
  if (isRecord(value)) {
    const keys = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`)
      .join(",")}}`;
  }
  // Functions / symbols / bigints never occur in JSON data; stringify
  // them explicitly rather than silently dropping them.
  return JSON.stringify(String(value));
}

/** Strict deep equality under the §6.3 rules (canonical strings equal). */
export function deepEqual(a: unknown, b: unknown): boolean {
  // `undefined` is not a JSON value and is distinct from `null`, even
  // though canonicalize() renders both as "null" for fingerprinting
  // (T013/F-11: the old one-liner made deepEqual(undefined, null)
  // true). The canonical strings are unchanged, so no fingerprint or
  // determinism hash moves; only the equality predicate is strict.
  if (a === undefined || b === undefined) return a === b;
  return canonicalize(a) === canonicalize(b);
}

/**
 * Look up a JSON path such as `$.response_format.json_schema.name` or
 * `$.tools[0].function.name` in a value. Returns the `MISSING` sentinel
 * when any segment is absent (including indexing a non-array or a
 * missing key). A present `null` / `false` / `0` / `""` is a real value,
 * never MISSING.
 */
export function lookupPath(root: unknown, path: string): LookupResult {
  if (!path.startsWith("$")) return MISSING;
  const rest = path.slice(1);
  if (rest === "") return root;
  // Split on "." but keep "[n]" index parts attached to their segment.
  const segments = rest
    .split(".")
    .filter((segment) => segment.length > 0);
  let current: unknown = root;
  for (const segment of segments) {
    // A segment may be "name", "name[0]" or "[0]".
    const match = /^([^\[\]]*)((?:\[\d+\])*)$/.exec(segment);
    if (match === null) return MISSING;
    const [, name, indexPart] = match;
    if (name !== undefined && name !== "") {
      if (!isRecord(current)) return MISSING;
      if (!(name in current)) return MISSING;
      current = current[name];
    }
    if (indexPart !== undefined && indexPart !== "") {
      const indices = [...indexPart.matchAll(/\[(\d+)\]/g)].map((m) =>
        Number(m[1]),
      );
      for (const index of indices) {
        if (!Array.isArray(current)) return MISSING;
        if (index >= current.length) return MISSING;
        current = current[index];
      }
    }
  }
  return current === undefined ? MISSING : current;
}

/** One path difference between an expected and an actual JSON value. */
export interface PathDiff {
  path: string;
  kind: DiffKind;
  expected: unknown;
  actual: unknown;
}

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/**
 * Recursive path diff of `expected` against `actual`, rooted at `path`.
 * - Object keys are compared order-insensitively; keys present only in
 *   `expected` are MISSING, keys present only in `actual` are
 *   UNEXPECTED (one finding per unexpected key, not recursed into).
 * - Array elements are compared index by index (order preserved);
 *   missing / extra indices are MISSING / UNEXPECTED at `path[i]`.
 * - A type change (`1` vs `"1"`, object vs array, `null` vs object)
 *   is a single TYPE_CHANGED at that path, with no recursion below it.
 * - Equal scalars produce no finding.
 * Traversal visits expected keys in sorted order, so the finding order
 * is deterministic.
 */
export function diffValues(
  expected: unknown,
  actual: unknown,
  path: string,
): PathDiff[] {
  if (actual === MISSING) {
    return [{ path, kind: "MISSING", expected, actual: null }];
  }
  if (typeOf(expected) !== typeOf(actual)) {
    return [{ path, kind: "TYPE_CHANGED", expected, actual }];
  }
  if (isRecord(expected) && isRecord(actual)) {
    const findings: PathDiff[] = [];
    const expectedKeys = Object.keys(expected).sort();
    const actualKeys = new Set(Object.keys(actual));
    for (const key of expectedKeys) {
      const childPath = `${path}.${key}`;
      if (!actualKeys.has(key)) {
        findings.push({
          path: childPath,
          kind: "MISSING",
          expected: expected[key],
          actual: null,
        });
      } else {
        findings.push(...diffValues(expected[key], actual[key], childPath));
      }
    }
    for (const key of Object.keys(actual).sort()) {
      if (!Object.prototype.hasOwnProperty.call(expected, key)) {
        findings.push({
          path: `${path}.${key}`,
          kind: "UNEXPECTED",
          expected: null,
          actual: actual[key],
        });
      }
    }
    return findings;
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    const findings: PathDiff[] = [];
    const shared = Math.min(expected.length, actual.length);
    for (let index = 0; index < shared; index += 1) {
      findings.push(
        ...diffValues(expected[index], actual[index], `${path}[${index}]`),
      );
    }
    for (let index = shared; index < expected.length; index += 1) {
      findings.push({
        path: `${path}[${index}]`,
        kind: "MISSING",
        expected: expected[index],
        actual: null,
      });
    }
    for (let index = shared; index < actual.length; index += 1) {
      findings.push({
        path: `${path}[${index}]`,
        kind: "UNEXPECTED",
        expected: null,
        actual: actual[index],
      });
    }
    return findings;
  }
  if (!Object.is(expected, actual)) {
    return [{ path, kind: "VALUE_CHANGED", expected, actual }];
  }
  return [];
}

/**
 * Flatten every object/array node of a JSON value into (path, value)
 * pairs, for relocation detection (a field moved to a wrong level).
 * Leaves are not listed — a moved field is a structured value.
 */
export function flattenNodes(
  value: unknown,
  path: string,
  out: Array<{ path: string; value: unknown }> = [],
): Array<{ path: string; value: unknown }> {
  if (isRecord(value)) {
    out.push({ path, value });
    for (const key of Object.keys(value).sort()) {
      flattenNodes(value[key], `${path}.${key}`, out);
    }
    return out;
  }
  if (Array.isArray(value)) {
    out.push({ path, value });
    value.forEach((entry, index) => {
      flattenNodes(entry, `${path}[${index}]`, out);
    });
    return out;
  }
  return out;
}
```
END FILE: 04_source/src/oracle/canonicalize.ts

## 04_source/src/oracle/finding-codes.ts

- SHA-256: `52bc7e3c61331d8fd375caf14ba5aa277a2afd9834d4cbd72bde00cb1205c9a3`
- Bytes: 7287

START FILE: 04_source/src/oracle/finding-codes.ts
```ts
/**
 * P040 ProviderContract — finding-code catalogue (T008).
 *
 * Every finding the Oracle emits carries one of these codes. The code
 * names the fault class, not the JSON-path mechanics: two different
 * paths that are the same fault (e.g. a missing `response_format` seen
 * by the golden body diff and by a fixture assertion) map to the same
 * code so the mutation runner can match on it.
 *
 * The mapping from (path, diff kind) to code is the Oracle's
 * interpretation of PROJECT_BOOK.md §6.3/§6.6 and the frozen golden
 * contracts; it is deterministic and table-driven, never guessed per
 * fixture. The 18 mutation fixtures each declare one expected code
 * from this catalogue.
 */

/** Human-readable meaning of each finding code (report text). */
export const FINDING_CODE_DESCRIPTIONS: Record<string, string> = {
  PARAM_DROPPED:
    "A required top-level request parameter (response_format) is missing.",
  SCHEMA_DROPPED:
    "The JSON Schema (or its container) is missing from the request.",
  SCHEMA_NAME_MISMATCH:
    "The schema name on the wire differs from the intent schemaName.",
  MODE_SWAPPED:
    "response_format.type changed (json_schema replaced by json_object).",
  STRICT_FLIPPED: "The strict flag changed value.",
  FIELD_WRONG_LEVEL:
    "A field present in the request sits at the wrong JSON level.",
  FIELD_MISSING: "A required field is missing from the request.",
  FIELD_VALUE_CHANGED:
    "A field value differs from the golden contract.",
  FIELD_TYPE_CHANGED:
    "A field type differs from the golden contract (strict types: 1 is not \"1\").",
  UNEXPECTED_FIELD: "An unexpected field is present in the request.",
  UNSUPPORTED_PARAM_LEAKED:
    "An unsupported SDK parameter leaked onto the wire request.",
  TOOLS_DROPPED: "The tools array is missing from a json_tool request.",
  TOOL_CHOICE_DROPPED:
    "tool_choice is missing from a json_tool request.",
  TOOL_NOT_FORCED:
    "The json_tool call is not forced (tool_choice is not the forced form).",
  JSON_TOOL_AS_FREE_TEXT:
    "A json_tool intent was mapped to a free-text response_format instead of a forced tool call.",
  BETA_HEADER_MISSING: "A required anthropic-beta header is missing.",
  BETA_HEADER_UNEXPECTED:
    "The anthropic-beta header was sent where it must be absent.",
  HEADER_MISSING: "A required header is missing.",
  HEADER_VALUE_CHANGED:
    "A header value differs from the golden contract.",
  HEADER_UNEXPECTED: "An unexpected header was sent.",
  METHOD_MISMATCH: "HTTP method differs from the golden contract.",
  PATH_MISMATCH: "HTTP path differs from the golden contract.",
  MODEL_MISMATCH: "The model field differs from the golden contract.",
  TOOL_NAME_MISMATCH:
    "A tool name on the wire differs from the golden contract.",
  RESPONSE_CLASS_MISMATCH:
    "The normalized response class differs from expected.responseClass.",
  PROVIDER_ERROR_AS_SUCCESS:
    "The adapter recorded success while the wire carries a provider error.",
  EXPLICIT_UNSUPPORTED_AS_SUCCESS:
    "The adapter recorded success while the wire carries an explicit-unsupported provider error.",
  INCOMPLETE_AS_SUCCESS:
    "The adapter recorded success while the wire signals incomplete / truncated output.",
  REFUSAL_AS_SUCCESS:
    "The adapter recorded success while the wire carries a refusal.",
  TOOL_CALL_NOT_NORMALIZED:
    "The wire carries a tool call but the adapter did not normalize it as one.",
  PARSE_ERROR_AS_SUCCESS:
    "The adapter recorded success while the wire response cannot be parsed into the requested shape.",
  SUCCESS_AS_ERROR:
    "The adapter recorded an error while the wire carries a success outcome.",
  ERROR_CLASS_MISMATCH:
    "The adapter error class differs from the wire-derived error class.",
  ADAPTER_OUTCOME_MISSING:
    "The adapter recorded neither a result nor an error for a wire outcome.",
  SHAPE_MISMATCH:
    "Valid JSON payload does not match the intent schema (wrong shape / type).",
  TOOL_ARGS_INCOMPLETE:
    "Tool-call arguments are missing required properties of the intent schema.",
  RESPONSE_INCONCLUSIVE:
    "The response could not be judged (unknown envelope / missing content).",
  OBSERVATION_MISSING:
    "No WireObservation was captured for a fixture that requires one.",
  REQUEST_FOR_NA_MODE:
    "A request was made for a NOT_APPLICABLE fixture.",
  RESOLUTION_UNDETERMINED:
    "CONDITIONAL capability resolved to none of the allowed resolutions.",
};

/**
 * Parameter names that are SDK-internal / unsupported on the wire
 * (PROJECT_BOOK.md §6.6, LiteLLM "json_mode leaking as unsupported
 * SDK param"). An unexpected body field with one of these names is a
 * leak, not a generic extra field. Any other unexpected field maps to
 * UNEXPECTED_FIELD.
 */
export const UNSUPPORTED_PARAM_NAMES: readonly string[] = ["json_mode"];

/** Header-specific codes: the beta header gets its own codes (§6.6). */
export function codeForMissingHeader(headerName: string): string {
  return headerName === "anthropic-beta"
    ? "BETA_HEADER_MISSING"
    : "HEADER_MISSING";
}

export function codeForUnexpectedHeader(headerName: string): string {
  return headerName === "anthropic-beta"
    ? "BETA_HEADER_UNEXPECTED"
    : "HEADER_UNEXPECTED";
}

/**
 * Map a body-path diff to its finding code.
 *
 * - `kind` is the diff kind (MISSING / UNEXPECTED / VALUE_CHANGED /
 *   TYPE_CHANGED) at `path`.
 * - `mode` is the fixture mode: json_tool paths (`$.tool_choice*`,
 *   `$.response_format` unexpected) have mode-specific meanings.
 */
export function codeForBodyDiff(
  path: string,
  kind: "MISSING" | "UNEXPECTED" | "VALUE_CHANGED" | "TYPE_CHANGED",
  mode: string,
): string {
  if (kind === "MISSING") {
    if (path === "$.response_format") return "PARAM_DROPPED";
    if (
      path === "$.response_format.json_schema" ||
      path === "$.response_format.json_schema.schema" ||
      path === "$.output_config.format" ||
      path === "$.output_config.format.schema"
    ) {
      return "SCHEMA_DROPPED";
    }
    if (path === "$.tools") return "TOOLS_DROPPED";
    if (path === "$.tool_choice") return "TOOL_CHOICE_DROPPED";
    if (mode === "json_tool" && path.startsWith("$.tool_choice")) {
      return "TOOL_NOT_FORCED";
    }
    return "FIELD_MISSING";
  }
  if (kind === "VALUE_CHANGED") {
    if (path === "$.response_format.type") return "MODE_SWAPPED";
    if (path === "$.response_format.json_schema.strict") {
      return "STRICT_FLIPPED";
    }
    if (path === "$.response_format.json_schema.name") {
      return "SCHEMA_NAME_MISMATCH";
    }
    if (path === "$.model") return "MODEL_MISMATCH";
    if (
      path === "$.tools[0].function.name" ||
      path === "$.tools[0].name"
    ) {
      return "TOOL_NAME_MISMATCH";
    }
    if (mode === "json_tool" && path.startsWith("$.tool_choice")) {
      return "TOOL_NOT_FORCED";
    }
    return "FIELD_VALUE_CHANGED";
  }
  if (kind === "TYPE_CHANGED") {
    return "FIELD_TYPE_CHANGED";
  }
  // UNEXPECTED.
  if (mode === "json_tool" && path === "$.response_format") {
    return "JSON_TOOL_AS_FREE_TEXT";
  }
  const topField = path.split(".")[1] ?? "";
  if (
    (UNSUPPORTED_PARAM_NAMES as readonly string[]).includes(topField)
  ) {
    return "UNSUPPORTED_PARAM_LEAKED";
  }
  return "UNEXPECTED_FIELD";
}
```
END FILE: 04_source/src/oracle/finding-codes.ts

## 04_source/src/oracle/header-policy.ts

- SHA-256: `2fa5cf1b211fa2122db080d593fe2af4fd6c161889375443c17499818669d02e`
- Bytes: 4106

START FILE: 04_source/src/oracle/header-policy.ts
```ts
/**
 * P040 ProviderContract — Header policy (T008).
 *
 * PROJECT_BOOK.md §6.3 step 3: Header names are lower-cased; only
 * fixture-listed volatile fields are ignored; business Headers are
 * compared strictly.
 *
 * The frozen clean fixtures list NO volatile headers, and the adapters
 * only ever persist allowlisted headers in a WireObservation
 * (`content-type`, `accept`, `anthropic-version`, `anthropic-beta` —
 * see `src/mock-provider/mock-provider.ts` ALLOWLISTED_HEADERS), so
 * `volatileHeaders` defaults to empty. A caller may pass explicit
 * volatile names (e.g. a future fixture's `date` / request-id header);
 * anything not listed is judged. Credential headers
 * (`authorization`, `cookie`, `api-key`) are never stored in an
 * observation, so they never reach this policy.
 */

import type { WireObservation } from "../core/types.js";
import {
  codeForMissingHeader,
  codeForUnexpectedHeader,
} from "./finding-codes.js";
import type { InternalFinding } from "./oracle-types.js";

/** Lower-case every header name (values untouched — strict compare). */
export function normalizeHeaders(
  headers: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    out[name.toLowerCase()] = value;
  }
  return out;
}

/**
 * Evaluate the golden header rules against a captured observation.
 *
 * - Every header in `expectedHeaders` must be present with the exact
 *   value (missing → HEADER_MISSING / BETA_HEADER_MISSING; wrong
 *   value → HEADER_VALUE_CHANGED).
 * - Every header in `absentHeaders` must not be sent at all (present
 *   → HEADER_UNEXPECTED / BETA_HEADER_UNEXPECTED).
 * - Any other header present in the observation (and not volatile) is
 *   unexpected (→ HEADER_UNEXPECTED / BETA_HEADER_UNEXPECTED).
 * Findings are returned in deterministic order: expected headers
 * (sorted), absent headers (sorted), unexpected headers (sorted).
 */
export function evaluateHeaderPolicy(
  observation: WireObservation,
  expectedHeaders: Record<string, string>,
  absentHeaders: string[],
  volatileHeaders: string[],
  fixtureId: string,
  adapterId: string,
): InternalFinding[] {
  const findings: InternalFinding[] = [];
  const actual = normalizeHeaders(observation.headers ?? {});
  const volatile = new Set(volatileHeaders.map((name) => name.toLowerCase()));
  const expectedNames = new Set(
    Object.keys(expectedHeaders).map((name) => name.toLowerCase()),
  );
  const absentNames = new Set(
    absentHeaders.map((name) => name.toLowerCase()),
  );

  for (const name of Object.keys(expectedHeaders).sort()) {
    const lower = name.toLowerCase();
    if (volatile.has(lower)) continue;
    const expectedValue = expectedHeaders[name];
    if (!(lower in actual)) {
      findings.push({
        code: codeForMissingHeader(lower),
        path: `$.headers.${lower}`,
        kind: "MISSING",
        expected: expectedValue,
        actual: null,
        fixtureId,
        adapterId,
      });
    } else if (actual[lower] !== expectedValue) {
      findings.push({
        code: "HEADER_VALUE_CHANGED",
        path: `$.headers.${lower}`,
        kind: "VALUE_CHANGED",
        expected: expectedValue,
        actual: actual[lower],
        fixtureId,
        adapterId,
      });
    }
  }

  for (const name of [...absentNames].sort()) {
    if (volatile.has(name)) continue;
    if (name in actual) {
      findings.push({
        code: codeForUnexpectedHeader(name),
        path: `$.headers.${name}`,
        kind: "UNEXPECTED",
        expected: "absent",
        actual: actual[name],
        fixtureId,
        adapterId,
      });
    }
  }

  for (const name of Object.keys(actual).sort()) {
    if (volatile.has(name)) continue;
    if (expectedNames.has(name) || absentNames.has(name)) continue;
    findings.push({
      code: codeForUnexpectedHeader(name),
      path: `$.headers.${name}`,
      kind: "UNEXPECTED",
      expected: "absent",
      actual: actual[name],
      fixtureId,
      adapterId,
    });
  }

  return findings;
}
```
END FILE: 04_source/src/oracle/header-policy.ts

## 04_source/src/oracle/shape-validator.ts

- SHA-256: `3e8ce184553dd2601d1b68964c41707068f5c4b4dde03546888748794020925a`
- Bytes: 7353

START FILE: 04_source/src/oracle/shape-validator.ts
```ts
/**
 * P040 ProviderContract — response-payload shape validation (T008).
 *
 * The T007 normalizer deliberately does NO shape validation: valid
 * JSON that does not match the intent schema is still a success
 * category there (T007 limitation 2). Shape validation is the
 * Oracle's job: it validates the normalized payload against the
 * intent schema's §6.4 keyword subset
 * (`type`, `properties`, `required`, `additionalProperties`, `items`,
 * `enum`, `minimum`, `maximum`, `minLength`, `maxLength`, `minItems`,
 * `maxItems`).
 *
 * Scope rule (frozen fixtures force it): the synthetic responses are
 * a fixed `{"answer":"yes"}` for every fixture, including the NESTED
 * fixtures whose schema requires `name` / `age` / `address` / `tags`
 * / `status`. So for TEXT payloads the Oracle checks only the root
 * type and the type / enum / constraint of properties that are
 * present in BOTH the payload and the schema — it never reports a
 * missing-required or additional property for text, or the three
 * clean NESTED fixtures would false-positive. For TOOL_ARGUMENTS
 * payloads (json_tool mode, where the arguments ARE the structured
 * output and every clean fixture uses the basic answer schema) the
 * full check applies, including `required` and `additionalProperties`.
 * A property present in the payload but absent from the schema is
 * never a finding for text payloads.
 */

import { deepEqual } from "./canonicalize.js";

/** One shape violation, at a payload-relative JSON path. */
export interface ShapeFinding {
  path: string;
  kind: "MISSING" | "VALUE_CHANGED" | "TYPE_CHANGED" | "UNEXPECTED";
  reason: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkType(
  value: unknown,
  type: string,
  path: string,
  findings: ShapeFinding[],
): boolean {
  let ok = true;
  switch (type) {
    case "object":
      ok = isRecord(value);
      break;
    case "array":
      ok = Array.isArray(value);
      break;
    case "string":
      ok = typeof value === "string";
      break;
    case "integer":
      ok = typeof value === "number" && Number.isInteger(value);
      break;
    case "number":
      ok = typeof value === "number";
      break;
    case "boolean":
      ok = typeof value === "boolean";
      break;
    case "null":
      ok = value === null;
      break;
    default:
      // Unknown `type` keyword value: the fixture validator (T003)
      // only allows the §6.4 subset, so this is unreachable for frozen
      // fixtures; fail closed rather than passing silently.
      ok = false;
      break;
  }
  if (!ok) {
    findings.push({
      path,
      kind: "TYPE_CHANGED",
      reason: `expected type "${type}", got ${Array.isArray(value) ? "array" : value === null ? "null" : typeof value}`,
    });
  }
  return ok;
}

function validateValue(
  value: unknown,
  schema: Record<string, unknown>,
  path: string,
  strictRequired: boolean,
  findings: ShapeFinding[],
): void {
  if (typeof schema["type"] === "string") {
    if (!checkType(value, schema["type"], path, findings)) return;
  }

  if (Array.isArray(schema["enum"])) {
    if (!schema["enum"].some((entry) => deepEqual(entry, value))) {
      findings.push({
        path,
        kind: "VALUE_CHANGED",
        reason: `value is not one of the schema enum ${JSON.stringify(schema["enum"])}`,
      });
    }
  }

  if (typeof value === "number") {
    if (
      typeof schema["minimum"] === "number" &&
      value < schema["minimum"]
    ) {
      findings.push({
        path,
        kind: "VALUE_CHANGED",
        reason: `value ${value} is below minimum ${schema["minimum"]}`,
      });
    }
    if (
      typeof schema["maximum"] === "number" &&
      value > schema["maximum"]
    ) {
      findings.push({
        path,
        kind: "VALUE_CHANGED",
        reason: `value ${value} is above maximum ${schema["maximum"]}`,
      });
    }
  }

  if (typeof value === "string") {
    if (
      typeof schema["minLength"] === "number" &&
      value.length < schema["minLength"]
    ) {
      findings.push({
        path,
        kind: "VALUE_CHANGED",
        reason: `string length ${value.length} is below minLength ${schema["minLength"]}`,
      });
    }
    if (
      typeof schema["maxLength"] === "number" &&
      value.length > schema["maxLength"]
    ) {
      findings.push({
        path,
        kind: "VALUE_CHANGED",
        reason: `string length ${value.length} is above maxLength ${schema["maxLength"]}`,
      });
    }
  }

  if (Array.isArray(value)) {
    if (
      typeof schema["minItems"] === "number" &&
      value.length < schema["minItems"]
    ) {
      findings.push({
        path,
        kind: "VALUE_CHANGED",
        reason: `array length ${value.length} is below minItems ${schema["minItems"]}`,
      });
    }
    if (
      typeof schema["maxItems"] === "number" &&
      value.length > schema["maxItems"]
    ) {
      findings.push({
        path,
        kind: "VALUE_CHANGED",
        reason: `array length ${value.length} is above maxItems ${schema["maxItems"]}`,
      });
    }
    if (isRecord(schema["items"])) {
      value.forEach((entry, index) => {
        validateValue(
          entry,
          schema["items"] as Record<string, unknown>,
          `${path}[${index}]`,
          strictRequired,
          findings,
        );
      });
    }
    return;
  }

  if (!isRecord(value)) return;

  const properties = isRecord(schema["properties"])
    ? schema["properties"]
    : {};
  if (strictRequired && Array.isArray(schema["required"])) {
    for (const name of schema["required"]) {
      if (typeof name !== "string") continue;
      if (!(name in value)) {
        findings.push({
          path: `${path}.${name}`,
          kind: "MISSING",
          reason: `required property "${name}" is missing from the payload`,
        });
      }
    }
  }
  if (strictRequired && schema["additionalProperties"] === false) {
    for (const key of Object.keys(value).sort()) {
      if (!(key in properties)) {
        findings.push({
          path: `${path}.${key}`,
          kind: "UNEXPECTED",
          reason: `property "${key}" is not declared in the schema and additionalProperties is false`,
        });
      }
    }
  }
  for (const key of Object.keys(value).sort()) {
    if (!(key in properties)) continue;
    const subSchema = properties[key];
    if (!isRecord(subSchema)) continue;
    validateValue(value[key], subSchema, `${path}.${key}`, strictRequired, findings);
  }
}

/**
 * Validate a normalized payload against an intent schema.
 *
 * - `strictRequired = true` (tool-call arguments): full check,
 *   including `required` and `additionalProperties: false`.
 * - `strictRequired = false` (text payloads): root type plus the
 *   type / enum / constraint of properties present in both payload
 *   and schema; missing-required and additional properties are never
 *   reported (see the module header for why).
 */
export function validatePayloadAgainstSchema(
  payload: unknown,
  schema: Record<string, unknown>,
  path: string,
  strictRequired: boolean,
): ShapeFinding[] {
  const findings: ShapeFinding[] = [];
  validateValue(payload, schema, path, strictRequired, findings);
  return findings;
}
```
END FILE: 04_source/src/oracle/shape-validator.ts

## 04_source/src/oracle/oracle.ts

- SHA-256: `ca1c7daacd95a44aefc88b3b99d54ad3710d3ddd11b58ca7fd382e5b0adf881a`
- Bytes: 32366

START FILE: 04_source/src/oracle/oracle.ts
```ts
/**
 * P040 ProviderContract — independent Oracle (T008).
 *
 * Judges one `WireObservation` against one frozen clean fixture and
 * its adapter-specific golden contract (PROJECT_BOOK.md §6.3, plan
 * §4.3). The Oracle is independent of the adapters: it never imports
 * adapter code, never re-runs an SDK, and never compares vendor
 * bodies to each other — every judgement is fixture + golden vs.
 * observation.
 *
 * Judgement layers, in order:
 *   A. Fixture request assertions (method / path / body paths /
 *      headers) — the machine-readable golden.
 *   B. Full golden body diff (canonical JSON, sorted keys, arrays
 *      order-preserving, strict types) + golden header policy.
 *   C. Promotions: a field found at a wrong level (FIELD_WRONG_LEVEL),
 *      a mode swap explaining a missing schema block, a json_tool
 *      request mapped as free text (JSON_TOOL_AS_FREE_TEXT), and
 *      suppression of findings that are mere consequences of a
 *      missing ancestor path.
 *   D. Response class: `normalizeResponse(observation, { mode:
 *      fixture.mode })` (ADR-010) vs `expected.responseClass`.
 *   E. Adapter-claim consistency: what the adapter recorded
 *      (`normalizedResult` / `normalizedError`) vs. the wire-derived
 *      category. This is what catches mis-normalization mutants
 *      (provider error / incomplete / tool call recorded as success)
 *      that the wire-derived normalizer alone cannot see, because
 *      the normalizer trusts the wire (ADR-010).
 *   F. Shape validation of the normalized payload against the intent
 *      schema (§6.4 subset): valid JSON with the wrong shape is a
 *      finding (SHAPE_MISMATCH / TOOL_ARGS_INCOMPLETE). Text payloads
 *      are checked only for root type and for properties present in
 *      both payload and schema — the frozen NESTED fixtures' synthetic
 *      `{"answer":"yes"}` does not satisfy the nested schema, so
 *      missing-required / additional-property are never reported for
 *      text (see shape-validator.ts).
 *   G. Capability outcome: NOT_APPLICABLE fixtures must produce no
 *      observation; CONDITIONAL (litellm-zai + json_schema, ADR-001)
 *      must resolve to one of NATIVE_PASSTHROUGH /
 *      EMULATED_TOOL_FALLBACK / EXPLICIT_UNSUPPORTED. Silent drop is
 *      never a resolution.
 *
 * Verdict rules (fail-closed):
 * - No observation for a runnable fixture → HARNESS_ERROR.
 * - An observation for a NOT_APPLICABLE fixture → CONTRACT_VIOLATION.
 * - Any request/response finding → CONTRACT_VIOLATION, except an
 *   inconclusive response with a clean request → HARNESS_ERROR
 *   (unjudgeable, never a pass).
 * - CONDITIONAL with no determinable resolution and no other finding
 *   → INCONCLUSIVE.
 * - Otherwise the fixture's frozen `expectedVerdict` (PASS for all 28
 *   runnable clean fixtures, NOT_APPLICABLE for the 2 N/A ones).
 *
 * Strictness (ADR-007): no strict wire field is required for
 * vercel-ai-anthropic — its golden carries no strict field and the
 * Oracle never invents one. For openai-node / litellm-zai the strict
 * flag is asserted by the golden body diff itself.
 *
 * The Oracle is pure and deterministic: the same inputs always yield
 * the same verdict and the same `canonical` fingerprint, which is
 * what `verify:determinism` hashes.
 */

import { normalizeResponse } from "../core/response-normalizer.js";
import {
  LITELLM_JSON_SCHEMA_ALLOWED_RESOLUTIONS,
  type DiffKind,
  type FixtureVerdict,
  type GoldenRequestContract,
  type OutputMode,
  type ResponseClass,
  type WireObservation,
} from "../core/types.js";
import type { ContractFixture } from "../core/fixture-schema.js";
import {
  canonicalize,
  deepEqual,
  diffValues,
  flattenNodes,
  lookupPath,
  MISSING,
} from "./canonicalize.js";
import {
  codeForBodyDiff,
  codeForMissingHeader,
  codeForUnexpectedHeader,
} from "./finding-codes.js";
import { evaluateHeaderPolicy } from "./header-policy.js";
import type { InternalFinding } from "./oracle-types.js";
import { validatePayloadAgainstSchema } from "./shape-validator.js";
import type { Finding } from "../core/types.js";

/** Input to one Oracle judgement. */
export interface JudgeInput {
  fixture: ContractFixture;
  /** Golden request contract; null for NOT_APPLICABLE fixtures. */
  golden: GoldenRequestContract | null;
  /** Captured observation; null when no request was made. */
  observation: WireObservation | null;
  /** Fixture-listed volatile header names (default: none — §6.3). */
  volatileHeaders?: string[];
  /**
   * Skip the fixture request assertions and judge the request
   * against `golden` only. Used only by the version-dependent
   * native-beta mutation (contract override): the base fixture's
   * assertions encode the frozen beta-absent reality, which the
   * override contract contradicts by design. See decisions.md.
   */
  skipAssertions?: boolean;
}

/** One Oracle judgement. */
export interface OracleVerdict {
  fixtureId: string;
  adapterId: string;
  mode: OutputMode;
  verdict: FixtureVerdict;
  findings: Finding[];
  /** Wire-derived category (ADR-010), or null when unobservable. */
  normalizedCategory: ResponseClass | null;
  /** What the adapter itself recorded, or null when unobservable. */
  adapterClaim: string | null;
  /** CONDITIONAL resolution observed, or null when not applicable. */
  resolution: string | null;
  /** Canonical JSON fingerprint of this judgement (for hashing). */
  canonical: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/** Truncated canonical string form of a value, for Finding text. */
function stringifyValue(value: unknown): string {
  if (typeof value === "string") return value;
  const text = canonicalize(value);
  return text.length > 300 ? `${text.slice(0, 297)}...` : text;
}

function toPublicFinding(finding: InternalFinding): Finding {
  return {
    code: finding.code,
    path: finding.path,
    kind: finding.kind,
    expected: stringifyValue(finding.expected),
    actual:
      finding.actual === null || finding.actual === undefined
        ? null
        : stringifyValue(finding.actual),
    fixture_id: finding.fixtureId,
    adapter_id: finding.adapterId,
  };
}

function sortFindings(findings: InternalFinding[]): InternalFinding[] {
  return [...findings].sort((a, b) => {
    if (a.path !== b.path) return a.path < b.path ? -1 : 1;
    if (a.code !== b.code) return a.code < b.code ? -1 : 1;
    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
    return 0;
  });
}

function dedupeFindings(findings: InternalFinding[]): InternalFinding[] {
  const seen = new Set<string>();
  const out: InternalFinding[] = [];
  for (const finding of findings) {
    const key = `${finding.code}|${finding.path}|${finding.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(finding);
  }
  return out;
}

function isStrictDescendant(path: string, ancestor: string): boolean {
  return (
    path.startsWith(`${ancestor}.`) || path.startsWith(`${ancestor}[`)
  );
}

function parentPath(path: string): string {
  const dot = path.lastIndexOf(".");
  const bracket = path.lastIndexOf("[");
  const cut = Math.max(dot, bracket);
  return cut <= 1 ? "$" : path.slice(0, cut);
}

function isAncestorOrEqual(maybeAncestor: string, path: string): boolean {
  return (
    maybeAncestor === path ||
    path.startsWith(`${maybeAncestor}.`) ||
    path.startsWith(`${maybeAncestor}[`)
  );
}

/**
 * Evaluate the fixture's request assertions against the observation.
 * Returns one InternalFinding per failed assertion.
 */
function evaluateAssertions(
  observation: WireObservation,
  fixture: ContractFixture,
): InternalFinding[] {
  const findings: InternalFinding[] = [];
  const fixtureId = fixture.fixture_id;
  const adapterId = fixture.adapter_id;
  const mode = fixture.mode;
  for (const assertion of fixture.expected.requestAssertions) {
    switch (assertion.kind) {
      case "method-equals": {
        if (observation.method !== assertion.value) {
          findings.push({
            code: "METHOD_MISMATCH",
            path: "$.method",
            kind: "VALUE_CHANGED",
            expected: assertion.value,
            actual: observation.method,
            fixtureId,
            adapterId,
          });
        }
        break;
      }
      case "path-equals": {
        if (observation.path !== assertion.value) {
          findings.push({
            code: "PATH_MISMATCH",
            path: "$.path",
            kind: "VALUE_CHANGED",
            expected: assertion.value,
            actual: observation.path,
            fixtureId,
            adapterId,
          });
        }
        break;
      }
      case "body-path-equals": {
        const path = assertion.path as string;
        const actual = lookupPath(observation.requestBody, path);
        if (actual === MISSING) {
          findings.push({
            code: codeForBodyDiff(path, "MISSING", mode),
            path,
            kind: "MISSING",
            expected: assertion.value,
            actual: null,
            fixtureId,
            adapterId,
          });
        } else if (!deepEqual(actual, assertion.value)) {
          const kind: DiffKind =
            typeOf(actual) !== typeOf(assertion.value)
              ? "TYPE_CHANGED"
              : "VALUE_CHANGED";
          findings.push({
            code: codeForBodyDiff(path, kind, mode),
            path,
            kind,
            expected: assertion.value,
            actual,
            fixtureId,
            adapterId,
          });
        }
        break;
      }
      case "body-path-deep-equals": {
        const path = assertion.path as string;
        const actual = lookupPath(observation.requestBody, path);
        if (actual === MISSING) {
          findings.push({
            code: codeForBodyDiff(path, "MISSING", mode),
            path,
            kind: "MISSING",
            expected: assertion.value,
            actual: null,
            fixtureId,
            adapterId,
          });
        } else if (!deepEqual(actual, assertion.value)) {
          const kind: DiffKind =
            typeOf(actual) !== typeOf(assertion.value)
              ? "TYPE_CHANGED"
              : "VALUE_CHANGED";
          findings.push({
            code: codeForBodyDiff(path, kind, mode),
            path,
            kind,
            expected: assertion.value,
            actual,
            fixtureId,
            adapterId,
          });
        }
        break;
      }
      case "body-path-exists": {
        const path = assertion.path as string;
        if (lookupPath(observation.requestBody, path) === MISSING) {
          findings.push({
            code: codeForBodyDiff(path, "MISSING", mode),
            path,
            kind: "MISSING",
            expected: "present",
            actual: null,
            fixtureId,
            adapterId,
          });
        }
        break;
      }
      case "body-path-absent": {
        const path = assertion.path as string;
        const actual = lookupPath(observation.requestBody, path);
        if (actual !== MISSING) {
          findings.push({
            code: codeForBodyDiff(path, "UNEXPECTED", mode),
            path,
            kind: "UNEXPECTED",
            expected: "absent",
            actual,
            fixtureId,
            adapterId,
          });
        }
        break;
      }
      case "header-present": {
        const name = (assertion.path as string).toLowerCase();
        const headers = observation.headers ?? {};
        const lower: Record<string, string> = {};
        for (const [key, value] of Object.entries(headers)) {
          lower[key.toLowerCase()] = value;
        }
        if (!(name in lower)) {
          findings.push({
            code: codeForMissingHeader(name),
            path: `$.headers.${name}`,
            kind: "MISSING",
            expected: assertion.value,
            actual: null,
            fixtureId,
            adapterId,
          });
        } else if (lower[name] !== assertion.value) {
          findings.push({
            code: "HEADER_VALUE_CHANGED",
            path: `$.headers.${name}`,
            kind: "VALUE_CHANGED",
            expected: assertion.value,
            actual: lower[name],
            fixtureId,
            adapterId,
          });
        }
        break;
      }
      case "header-absent": {
        const name = (assertion.path as string).toLowerCase();
        const headers = observation.headers ?? {};
        const lower: Record<string, string> = {};
        for (const [key, value] of Object.entries(headers)) {
          lower[key.toLowerCase()] = value;
        }
        if (name in lower) {
          findings.push({
            code: codeForUnexpectedHeader(name),
            path: `$.headers.${name}`,
            kind: "UNEXPECTED",
            expected: "absent",
            actual: lower[name],
            fixtureId,
            adapterId,
          });
        }
        break;
      }
      default:
        findings.push({
          code: "FIELD_MISSING",
          path: "$",
          kind: "VALUE_CHANGED",
          expected: "a supported assertion kind",
          actual: `unsupported assertion kind "${String((assertion as { kind?: unknown }).kind)}"`,
          fixtureId,
          adapterId,
        });
        break;
    }
  }
  return findings;
}

/**
 * Relocation promotion: a MISSING finding whose expected value is a
 * structured value that appears elsewhere in the actual body — at a
 * path whose parent is an ancestor of the expected path's parent —
 * is one fault (field moved to the wrong level), not a missing field
 * plus an unexpected field. Rewrite it as FIELD_WRONG_LEVEL and drop
 * the UNEXPECTED finding at the wrong location.
 */
function promoteRelocation(
  findings: InternalFinding[],
  requestBody: unknown,
): InternalFinding[] {
  const nodes = flattenNodes(requestBody, "$");
  const out: InternalFinding[] = [...findings];
  const removed = new Set<number>();
  for (let i = 0; i < out.length; i += 1) {
    const finding = out[i];
    if (finding === undefined || finding.kind !== "MISSING") continue;
    if (!isRecord(finding.expected) && !Array.isArray(finding.expected)) {
      continue;
    }
    if (
      isRecord(finding.expected) &&
      Object.keys(finding.expected).length === 0
    ) {
      continue;
    }
    if (
      Array.isArray(finding.expected) &&
      finding.expected.length === 0
    ) {
      continue;
    }
    const expectedParent = parentPath(finding.path);
    const match = nodes.find(
      (node) =>
        node.path !== finding.path &&
        deepEqual(node.value, finding.expected) &&
        isAncestorOrEqual(parentPath(node.path), expectedParent),
    );
    if (match === undefined) continue;
    finding.code = "FIELD_WRONG_LEVEL";
    finding.actual = `present at ${match.path} instead of ${finding.path}`;
    for (let j = 0; j < out.length; j += 1) {
      const other = out[j];
      if (
        other !== undefined &&
        other.kind === "UNEXPECTED" &&
        other.path === match.path
      ) {
        removed.add(j);
      }
    }
  }
  return out.filter((_, index) => !removed.has(index));
}

/**
 * Mode-swap promotion: a VALUE_CHANGED at `$.response_format.type`
 * (MODE_SWAPPED) explains the whole `json_schema` block being gone —
 * the missing block is a consequence of the swap, not a second fault.
 */
function promoteModeSwap(findings: InternalFinding[]): InternalFinding[] {
  const swapped = findings.some((f) => f.code === "MODE_SWAPPED");
  if (!swapped) return findings;
  const prefix = "$.response_format.json_schema";
  return findings.filter(
    (f) =>
      f.code === "MODE_SWAPPED" ||
      !(f.path === prefix || isStrictDescendant(f.path, prefix)),
  );
}

/**
 * json_tool-as-free-text promotion: a missing `$.tools` together with
 * a `response_format` on the wire is one fault (the json_tool intent
 * was mapped as free text). Rewrite the tools finding as
 * JSON_TOOL_AS_FREE_TEXT and drop the subsumed tool_choice /
 * response_format findings.
 */
function promoteJsonToolAsFreeText(
  findings: InternalFinding[],
  mode: OutputMode,
  requestBody: unknown,
): InternalFinding[] {
  if (mode !== "json_tool") return findings;
  const toolsMissing = findings.some(
    (f) => f.kind === "MISSING" && f.path === "$.tools",
  );
  if (!toolsMissing) return findings;
  if (!isRecord(requestBody) || !isRecord(requestBody["response_format"])) {
    return findings;
  }
  return findings
    .map((finding) =>
      finding.kind === "MISSING" && finding.path === "$.tools"
        ? { ...finding, code: "JSON_TOOL_AS_FREE_TEXT" }
        : finding,
    )
    .filter(
      (finding) =>
        !(
          finding.path === "$.tool_choice" ||
          isStrictDescendant(finding.path, "$.tool_choice") ||
          finding.path === "$.response_format" ||
          isStrictDescendant(finding.path, "$.response_format")
        ),
    );
}

/**
 * Suppress findings that are mere consequences of a missing ancestor
 * path (e.g. assertions on `$.response_format.json_schema.name` when
 * the whole `$.response_format` is missing). A finding survives only
 * if its path is not a strict descendant of another finding's MISSING
 * path; the topmost MISSING finding itself is kept.
 */
function suppressDescendantsOfMissing(
  findings: InternalFinding[],
): InternalFinding[] {
  const missingPaths = findings
    .filter((f) => f.kind === "MISSING")
    .map((f) => f.path);
  if (missingPaths.length === 0) return findings;
  return findings.filter(
    (finding) =>
      !missingPaths.some(
        (ancestor) =>
          ancestor !== finding.path &&
          isStrictDescendant(finding.path, ancestor),
      ),
  );
}

/**
 * What the adapter itself recorded as the outcome of the call:
 * - a present `normalizedError` → its category (or UNKNOWN_ERROR);
 * - else a `normalizedResult` → REFUSAL / INCOMPLETE / TOOL_ARGUMENTS
 *   from its fields, else the text class for the mode;
 * - text on a json_tool run (no tool call recorded) is
 *   TEXT_INSTEAD_OF_TOOL_CALL — the adapter treated the reply as
 *   text success where a forced call was required;
 * - neither result nor error → NO_OUTCOME.
 */
export function deriveAdapterClaim(
  observation: WireObservation,
  mode: OutputMode,
): string {
  const error = isRecord(observation.normalizedError)
    ? observation.normalizedError
    : null;
  if (error !== null) {
    const category =
      typeof error["category"] === "string" ? error["category"] : "";
    if (
      ([
        "STRUCTURED_TEXT",
        "JSON_OBJECT_TEXT",
        "TOOL_ARGUMENTS",
        "REFUSAL",
        "INCOMPLETE",
        "PROVIDER_ERROR",
        "EXPLICIT_UNSUPPORTED",
        "ADAPTER_PARSE_ERROR",
        "HARNESS_ERROR",
      ] as const).includes(category as never)
    ) {
      return category;
    }
    return "UNKNOWN_ERROR";
  }
  const result = isRecord(observation.normalizedResult)
    ? observation.normalizedResult
    : null;
  if (result === null) return "NO_OUTCOME";
  const refusal = result["refusal"];
  if (typeof refusal === "string" && refusal.length > 0) return "REFUSAL";
  if (result["finishReason"] === "length") return "INCOMPLETE";
  const toolCalls = result["toolCalls"];
  if (Array.isArray(toolCalls) && toolCalls.length > 0) {
    return "TOOL_ARGUMENTS";
  }
  const hasText =
    (typeof result["content"] === "string" &&
      result["content"].length > 0) ||
    (typeof result["text"] === "string" && result["text"].length > 0) ||
    (result["output"] !== undefined && result["output"] !== null);
  if (hasText) {
    if (mode === "json_tool") return "TEXT_INSTEAD_OF_TOOL_CALL";
    if (mode === "json_object") return "JSON_OBJECT_TEXT";
    return "STRUCTURED_TEXT";
  }
  return "NO_OUTCOME";
}

const SUCCESS_CLASSES: ReadonlySet<string> = new Set([
  "STRUCTURED_TEXT",
  "JSON_OBJECT_TEXT",
  "TOOL_ARGUMENTS",
]);

const ERROR_CLASSES: ReadonlySet<string> = new Set([
  "PROVIDER_ERROR",
  "EXPLICIT_UNSUPPORTED",
  "ADAPTER_PARSE_ERROR",
]);

/**
 * Compare the adapter's recorded outcome against the wire-derived
 * category. A mismatch is a mis-normalization finding: the adapter
 * claimed something the wire does not support.
 */
function checkAdapterClaim(
  claim: string,
  wireCategory: ResponseClass,
  fixtureId: string,
  adapterId: string,
): InternalFinding[] {
  const finding = (
    code: string,
    expected: string,
    actual: string,
  ): InternalFinding => ({
    code,
    path: "$.response.adapterOutcome",
    kind: "VALUE_CHANGED",
    expected,
    actual,
    fixtureId,
    adapterId,
  });
  if (claim === wireCategory) return [];
  if (claim === "NO_OUTCOME") {
    return [
      finding(
        "ADAPTER_OUTCOME_MISSING",
        `adapter outcome matching wire ${wireCategory}`,
        "no adapter result or error recorded",
      ),
    ];
  }
  if (claim === "TEXT_INSTEAD_OF_TOOL_CALL") {
    return [
      finding(
        "TOOL_CALL_NOT_NORMALIZED",
        "wire tool call normalized as TOOL_ARGUMENTS",
        "adapter returned text instead of the forced tool call",
      ),
    ];
  }
  if (SUCCESS_CLASSES.has(claim)) {
    if (wireCategory === "PROVIDER_ERROR") {
      return [
        finding(
          "PROVIDER_ERROR_AS_SUCCESS",
          "provider error normalized as PROVIDER_ERROR",
          `adapter recorded success (${claim})`,
        ),
      ];
    }
    if (wireCategory === "EXPLICIT_UNSUPPORTED") {
      return [
        finding(
          "EXPLICIT_UNSUPPORTED_AS_SUCCESS",
          "explicit-unsupported error normalized as EXPLICIT_UNSUPPORTED",
          `adapter recorded success (${claim})`,
        ),
      ];
    }
    if (wireCategory === "INCOMPLETE") {
      return [
        finding(
          "INCOMPLETE_AS_SUCCESS",
          "incomplete output normalized as INCOMPLETE",
          `adapter recorded success (${claim})`,
        ),
      ];
    }
    if (wireCategory === "REFUSAL") {
      return [
        finding(
          "REFUSAL_AS_SUCCESS",
          "refusal normalized as REFUSAL",
          `adapter recorded success (${claim})`,
        ),
      ];
    }
    if (wireCategory === "ADAPTER_PARSE_ERROR") {
      return [
        finding(
          "PARSE_ERROR_AS_SUCCESS",
          "unparsable response normalized as ADAPTER_PARSE_ERROR",
          `adapter recorded success (${claim})`,
        ),
      ];
    }
  }
  if (ERROR_CLASSES.has(claim) && SUCCESS_CLASSES.has(wireCategory)) {
    return [
      finding(
        "SUCCESS_AS_ERROR",
        `success normalized as ${wireCategory}`,
        `adapter recorded error (${claim})`,
      ),
    ];
  }
  if (ERROR_CLASSES.has(claim) && ERROR_CLASSES.has(wireCategory)) {
    return [
      finding(
        "ERROR_CLASS_MISMATCH",
        `wire error class ${wireCategory}`,
        `adapter error class ${claim}`,
      ),
    ];
  }
  return [
    finding(
      "ERROR_CLASS_MISMATCH",
      `wire category ${wireCategory}`,
      `adapter claim ${claim}`,
    ),
  ];
}

/** Determine the CONDITIONAL resolution (ADR-001) for litellm-zai + json_schema. */
function determineResolution(
  fixture: ContractFixture,
  observation: WireObservation,
  normalizedCategory: ResponseClass,
  requestFindings: InternalFinding[],
): string | null {
  if (fixture.expected.capability !== "CONDITIONAL") return null;
  // A request fault on response_format means no clean resolution.
  if (
    requestFindings.some(
      (f) =>
        f.path === "$.response_format" ||
        f.path.startsWith("$.response_format."),
    )
  ) {
    return null;
  }
  if (normalizedCategory === "EXPLICIT_UNSUPPORTED") {
    return "EXPLICIT_UNSUPPORTED";
  }
  const body = observation.requestBody;
  if (isRecord(body) && isRecord(body["response_format"])) {
    return "NATIVE_PASSTHROUGH";
  }
  if (
    isRecord(body) &&
    Array.isArray(body["tools"]) &&
    isRecord(body["tool_choice"])
  ) {
    return "EMULATED_TOOL_FALLBACK";
  }
  return null;
}

/**
 * Judge one fixture + golden contract against one observation.
 * Pure and deterministic.
 */
export function judgeFixture(input: JudgeInput): OracleVerdict {
  const { fixture, golden, observation } = input;
  const fixtureId = fixture.fixture_id;
  const adapterId = fixture.adapter_id;
  const volatileHeaders = input.volatileHeaders ?? [];

  const emptyVerdict = (
    verdict: FixtureVerdict,
    findings: InternalFinding[],
    normalizedCategory: ResponseClass | null,
    adapterClaim: string | null,
    resolution: string | null,
  ): OracleVerdict => {
    const sorted = sortFindings(dedupeFindings(findings));
    const publicFindings = sorted.map(toPublicFinding);
    const canonical = canonicalize({
      adapterId,
      fixtureId,
      mode: fixture.mode,
      verdict,
      findings: publicFindings,
      normalizedCategory,
      adapterClaim,
      resolution,
    });
    return {
      fixtureId,
      adapterId,
      mode: fixture.mode,
      verdict,
      findings: publicFindings,
      normalizedCategory,
      adapterClaim,
      resolution,
      canonical,
    };
  };

  // NOT_APPLICABLE: the golden is null — no request may ever be made.
  if (golden === null) {
    if (observation === null) {
      return emptyVerdict("NOT_APPLICABLE", [], null, null, null);
    }
    return emptyVerdict(
      "CONTRACT_VIOLATION",
      [
        {
          code: "REQUEST_FOR_NA_MODE",
          path: "$",
          kind: "UNEXPECTED",
          expected: "no request (NOT_APPLICABLE)",
          actual: `${observation.method} ${observation.path}`,
          fixtureId,
          adapterId,
        },
      ],
      null,
      null,
      null,
    );
  }

  // Runnable fixture with no observation at all: harness failure.
  if (observation === null) {
    return emptyVerdict(
      "HARNESS_ERROR",
      [
        {
          code: "OBSERVATION_MISSING",
          path: "$",
          kind: "MISSING",
          expected: "a captured WireObservation",
          actual: null,
          fixtureId,
          adapterId,
        },
      ],
      null,
      null,
      null,
    );
  }

  // ---- Request layers A–C ----
  let requestFindings: InternalFinding[] = [];
  if (observation.method !== golden.method) {
    requestFindings.push({
      code: "METHOD_MISMATCH",
      path: "$.method",
      kind: "VALUE_CHANGED",
      expected: golden.method,
      actual: observation.method,
      fixtureId,
      adapterId,
    });
  }
  if (observation.path !== golden.path) {
    requestFindings.push({
      code: "PATH_MISMATCH",
      path: "$.path",
      kind: "VALUE_CHANGED",
      expected: golden.path,
      actual: observation.path,
      fixtureId,
      adapterId,
    });
  }
  requestFindings.push(
    ...evaluateHeaderPolicy(
      observation,
      golden.headers ?? {},
      golden.absentHeaders ?? [],
      volatileHeaders,
      fixtureId,
      adapterId,
    ),
  );
  for (const diff of diffValues(golden.body, observation.requestBody, "$")) {
    requestFindings.push({
      code: codeForBodyDiff(diff.path, diff.kind, fixture.mode),
      path: diff.path,
      kind: diff.kind,
      expected: diff.expected,
      actual: diff.actual,
      fixtureId,
      adapterId,
    });
  }
  if (!input.skipAssertions) {
    requestFindings.push(...evaluateAssertions(observation, fixture));
  }
  requestFindings = dedupeFindings(requestFindings);
  requestFindings = promoteRelocation(
    requestFindings,
    observation.requestBody,
  );
  requestFindings = promoteModeSwap(requestFindings);
  requestFindings = promoteJsonToolAsFreeText(
    requestFindings,
    fixture.mode,
    observation.requestBody,
  );
  requestFindings = suppressDescendantsOfMissing(requestFindings);
  requestFindings = dedupeFindings(requestFindings);

  // ---- Response layers D–F ----
  const normalized = normalizeResponse(observation, {
    mode: fixture.mode,
  });
  const adapterClaim = deriveAdapterClaim(observation, fixture.mode);
  let responseFindings: InternalFinding[] = [];
  if (normalized.category !== fixture.expected.responseClass) {
    responseFindings.push({
      code: "RESPONSE_CLASS_MISMATCH",
      path: "$.response.class",
      kind: "VALUE_CHANGED",
      expected: fixture.expected.responseClass,
      actual: normalized.category,
      fixtureId,
      adapterId,
    });
  }
  responseFindings.push(
    ...checkAdapterClaim(
      adapterClaim,
      normalized.category,
      fixtureId,
      adapterId,
    ),
  );
  const schema = fixture.intent.schema;
  if (schema !== undefined) {
    if (
      normalized.category === "STRUCTURED_TEXT" ||
      normalized.category === "JSON_OBJECT_TEXT"
    ) {
      for (const shape of validatePayloadAgainstSchema(
        normalized.payload,
        schema,
        "$.payload",
        false,
      )) {
        responseFindings.push({
          code: "SHAPE_MISMATCH",
          path: shape.path,
          kind: shape.kind,
          expected: "payload matching the intent schema",
          actual: shape.reason,
          fixtureId,
          adapterId,
        });
      }
    } else if (normalized.category === "TOOL_ARGUMENTS") {
      const calls = Array.isArray(normalized.payload)
        ? (normalized.payload as Array<Record<string, unknown>>)
        : [];
      calls.forEach((call, index) => {
        for (const shape of validatePayloadAgainstSchema(
          call["arguments"],
          schema,
          `$.payload[${index}].arguments`,
          true,
        )) {
          responseFindings.push({
            code:
              shape.kind === "MISSING"
                ? "TOOL_ARGS_INCOMPLETE"
                : "SHAPE_MISMATCH",
            path: shape.path,
            kind: shape.kind,
            expected: "tool arguments matching the intent schema",
            actual: shape.reason,
            fixtureId,
            adapterId,
          });
        }
      });
    }
  }

  // ---- Capability layer G ----
  const resolution = determineResolution(
    fixture,
    observation,
    normalized.category,
    requestFindings,
  );

  // ---- Verdict ----
  if (normalized.inconclusive && requestFindings.length === 0) {
    // The response cannot be judged and the request proves nothing:
    // harness failure, never a pass and never a contract violation.
    return emptyVerdict(
      "HARNESS_ERROR",
      [
        {
          code: "RESPONSE_INCONCLUSIVE",
          path: "$.response",
          kind: "VALUE_CHANGED",
          expected: fixture.expected.responseClass,
          actual: `HARNESS_ERROR (inconclusive): ${normalized.reason}`,
          fixtureId,
          adapterId,
        },
      ],
      normalized.category,
      adapterClaim,
      resolution,
    );
  }
  // An unjudgeable response contributes no response findings: the
  // verdict rests on the request fault alone.
  const allFindings = normalized.inconclusive
    ? [...requestFindings]
    : [...requestFindings, ...responseFindings];
  if (allFindings.length > 0) {
    return emptyVerdict(
      "CONTRACT_VIOLATION",
      allFindings,
      normalized.category,
      adapterClaim,
      resolution,
    );
  }
  if (
    fixture.expected.capability === "CONDITIONAL" &&
    (resolution === null ||
      !(
        LITELLM_JSON_SCHEMA_ALLOWED_RESOLUTIONS as readonly string[]
      ).includes(resolution))
  ) {
    return emptyVerdict(
      "INCONCLUSIVE",
      [
        {
          code: "RESOLUTION_UNDETERMINED",
          path: "$.expected.capability",
          kind: "VALUE_CHANGED",
          expected:
            "one of NATIVE_PASSTHROUGH / EMULATED_TOOL_FALLBACK / EXPLICIT_UNSUPPORTED",
          actual: resolution ?? "none determinable",
          fixtureId,
          adapterId,
        },
      ],
      normalized.category,
      adapterClaim,
      resolution,
    );
  }
  return emptyVerdict(
    fixture.expected.expectedVerdict,
    [],
    normalized.category,
    adapterClaim,
    resolution,
  );
}
```
END FILE: 04_source/src/oracle/oracle.ts

## 04_source/src/oracle/oracle.test.ts

- SHA-256: `7cfc6edec5277c661eaca13aece115674ed560d1e37b8c961dfa6bf6f32a7853`
- Bytes: 24787

START FILE: 04_source/src/oracle/oracle.test.ts
```ts
/**
 * P040 ProviderContract — Oracle unit tests (T008).
 *
 * Covers the comparison primitives (canonicalization, path diff,
 * header policy), the shape validator, the verdict rules and the
 * adapter-claim consistency check with synthetic observations only —
 * no SDK runs, no network. The frozen-capture contract tests live in
 * `05_tests/contract/`.
 */

import { describe, expect, it } from "vitest";

import type { ContractFixture } from "../core/fixture-schema.js";
import type {
  GoldenRequestContract,
  WireObservation,
} from "../core/types.js";
import {
  canonicalize,
  deepEqual,
  diffValues,
  lookupPath,
  MISSING,
} from "./canonicalize.js";
import { evaluateHeaderPolicy } from "./header-policy.js";
import { deriveAdapterClaim, judgeFixture } from "./oracle.js";
import { validatePayloadAgainstSchema } from "./shape-validator.js";

const BASIC_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: { answer: { type: "string" } },
  required: ["answer"],
  additionalProperties: false,
};

const NESTED_SCHEMA: Record<string, unknown> = {
  type: "object",
  title: "ContactSummary",
  properties: {
    name: { type: "string", minLength: 1, maxLength: 80 },
    age: { type: "integer", minimum: 0, maximum: 150 },
  },
  required: ["name", "age"],
  additionalProperties: false,
};

function basicFixture(overrides?: Partial<ContractFixture>): ContractFixture {
  return {
    schema_version: "provider-contract.fixture/v1",
    fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    adapter_id: "openai-node",
    mode: "json_schema",
    model_profile: "gpt-4o-mini",
    intent: {
      schemaName: "answer",
      schema: BASIC_SCHEMA,
      strict: true,
    },
    expected: {
      capability: "NATIVE",
      requestAssertions: [
        { kind: "method-equals", value: "POST" },
        { kind: "path-equals", value: "/v1/chat/completions" },
        { kind: "body-path-equals", path: "$.model", value: "gpt-4o-mini" },
        {
          kind: "body-path-equals",
          path: "$.response_format.type",
          value: "json_schema",
        },
        {
          kind: "body-path-equals",
          path: "$.response_format.json_schema.name",
          value: "answer",
        },
        {
          kind: "body-path-equals",
          path: "$.response_format.json_schema.strict",
          value: true,
        },
        {
          kind: "body-path-deep-equals",
          path: "$.response_format.json_schema.schema",
          value: BASIC_SCHEMA,
        },
      ],
      responseClass: "STRUCTURED_TEXT",
      expectedVerdict: "PASS",
    },
    syntheticResponseId: "OPENAI-STRUCTURED-TEXT-01",
    ...overrides,
  };
}

function basicGolden(): GoldenRequestContract {
  return {
    method: "POST",
    path: "/v1/chat/completions",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: {
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "Answer with JSON." }],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "answer",
          strict: true,
          schema: BASIC_SCHEMA,
        },
      },
    },
  };
}

function basicObservation(
  overrides?: Partial<WireObservation>,
): WireObservation {
  return {
    adapterId: "openai-node",
    fixtureId: "OPENAI-JSONSCHEMA-BASIC-01",
    method: "POST",
    path: "/v1/chat/completions",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    requestBody: basicGolden().body,
    responseStatus: 200,
    responseBody: {
      id: "chatcmpl-synth-01",
      object: "chat.completion",
      created: 1700000000,
      model: "gpt-4o-mini",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: '{"answer":"yes"}' },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    },
    normalizedResult: {
      content: '{"answer":"yes"}',
      refusal: null,
      finishReason: "stop",
      toolCalls: null,
    },
    ...overrides,
  };
}

describe("canonicalize / deepEqual / lookupPath", () => {
  it("ignores object key order but keeps array order", () => {
    expect(canonicalize({ b: 1, a: { d: 4, c: 3 } })).toBe(
      canonicalize({ a: { c: 3, d: 4 }, b: 1 }),
    );
    expect(deepEqual({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(deepEqual([1, 2], [1, 2])).toBe(true);
  });

  it("is strict about types: 1 is not '1', true is not 'true'", () => {
    expect(deepEqual(1, "1")).toBe(false);
    expect(deepEqual(true, "true")).toBe(false);
    expect(deepEqual(null, 0)).toBe(false);
    expect(deepEqual(0, false)).toBe(false);
    // T013/F-11: undefined is distinct from null (canonicalize still
    // renders both as "null" for fingerprinting — see canonicalize).
    expect(deepEqual(undefined, null)).toBe(false);
    expect(deepEqual(undefined, undefined)).toBe(true);
    expect(deepEqual(null, null)).toBe(true);
  });

  it("lookupPath distinguishes a present null from a missing path", () => {
    const root = { a: { b: null, c: [10, 20] } };
    expect(lookupPath(root, "$.a.b")).toBe(null);
    expect(lookupPath(root, "$.a.missing")).toBe(MISSING);
    expect(lookupPath(root, "$.a.c[1]")).toBe(20);
    expect(lookupPath(root, "$.a.c[5]")).toBe(MISSING);
    expect(lookupPath(root, "$")).toBe(root);
  });
});

describe("diffValues", () => {
  it("reports MISSING / UNEXPECTED / VALUE_CHANGED / TYPE_CHANGED by path", () => {
    const diffs = diffValues(
      { a: 1, b: { c: "x" }, d: [1, 2] },
      { a: "1", b: {}, d: [1, 2, 3], e: true },
      "$",
    );
    expect(diffs).toEqual([
      { path: "$.a", kind: "TYPE_CHANGED", expected: 1, actual: "1" },
      { path: "$.b.c", kind: "MISSING", expected: "x", actual: null },
      { path: "$.d[2]", kind: "UNEXPECTED", expected: null, actual: 3 },
      { path: "$.e", kind: "UNEXPECTED", expected: null, actual: true },
    ]);
  });

  it("produces no findings for key-order-only differences", () => {
    expect(
      diffValues({ b: 2, a: 1 }, { a: 1, b: 2 }, "$"),
    ).toEqual([]);
  });
});

describe("evaluateHeaderPolicy", () => {
  const observation = basicObservation();

  it("passes when the golden headers match exactly", () => {
    expect(
      evaluateHeaderPolicy(
        observation,
        { "content-type": "application/json", accept: "application/json" },
        [],
        [],
        "F",
        "openai-node",
      ),
    ).toEqual([]);
  });

  it("flags a missing required header and a forbidden header present", () => {
    const findings = evaluateHeaderPolicy(
      observation,
      { "content-type": "application/json", "x-required": "yes" },
      ["anthropic-beta"],
      [],
      "F",
      "openai-node",
    );
    expect(findings.map((f) => f.code)).toEqual([
      "HEADER_MISSING",
      "HEADER_UNEXPECTED",
    ]);
  });

  it("gives the beta header its own codes", () => {
    const withBeta = basicObservation({
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "anthropic-beta": "structured-outputs-2025-11-13",
      },
    });
    const findings = evaluateHeaderPolicy(
      withBeta,
      { "content-type": "application/json", accept: "application/json" },
      ["anthropic-beta"],
      [],
      "F",
      "openai-node",
    );
    expect(findings.map((f) => f.code)).toEqual([
      "BETA_HEADER_UNEXPECTED",
    ]);
    const missing = evaluateHeaderPolicy(
      observation,
      {
        "content-type": "application/json",
        accept: "application/json",
        "anthropic-beta": "structured-outputs-2025-11-13",
      },
      [],
      [],
      "F",
      "openai-node",
    );
    expect(missing.map((f) => f.code)).toEqual(["BETA_HEADER_MISSING"]);
  });

  it("ignores volatile headers and matches names case-insensitively", () => {
    const withVolatile = basicObservation({
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Date: "Thu, 04 Dec 2026 08:00:00 GMT",
      },
    });
    expect(
      evaluateHeaderPolicy(
        withVolatile,
        { "content-type": "application/json", accept: "application/json" },
        [],
        ["date"],
        "F",
        "openai-node",
      ),
    ).toEqual([]);
  });
});

describe("validatePayloadAgainstSchema", () => {
  it("accepts a payload that matches the basic schema", () => {
    expect(
      validatePayloadAgainstSchema(
        { answer: "yes" },
        BASIC_SCHEMA,
        "$.payload",
        true,
      ),
    ).toEqual([]);
  });

  it("flags a wrong property type and an enum violation", () => {
    const findings = validatePayloadAgainstSchema(
      { answer: 123 },
      BASIC_SCHEMA,
      "$.payload",
      true,
    );
    expect(findings.map((f) => f.path)).toEqual(["$.payload.answer"]);
    expect(findings[0]?.kind).toBe("TYPE_CHANGED");
    const enumFindings = validatePayloadAgainstSchema(
      { status: "bogus" },
      {
        type: "object",
        properties: { status: { type: "string", enum: ["new", "closed"] } },
      },
      "$.payload",
      true,
    );
    expect(enumFindings.map((f) => f.kind)).toEqual(["VALUE_CHANGED"]);
  });

  it("flags a missing required property only under strictRequired (tool args)", () => {
    expect(
      validatePayloadAgainstSchema({}, BASIC_SCHEMA, "$.payload", true).map(
        (f) => f.kind,
      ),
    ).toEqual(["MISSING"]);
    expect(
      validatePayloadAgainstSchema({}, BASIC_SCHEMA, "$.payload", false),
    ).toEqual([]);
  });

  it("does not false-positive on the nested schema for the fixed synthetic text", () => {
    // Frozen NESTED fixtures answer {"answer":"yes"} although the
    // nested schema requires name/age: text payloads never report
    // missing-required or additional properties.
    expect(
      validatePayloadAgainstSchema(
        { answer: "yes" },
        NESTED_SCHEMA,
        "$.payload",
        false,
      ),
    ).toEqual([]);
  });

  it("flags a wrong root type", () => {
    const findings = validatePayloadAgainstSchema(
      ["answer"],
      BASIC_SCHEMA,
      "$.payload",
      false,
    );
    expect(findings.map((f) => f.kind)).toEqual(["TYPE_CHANGED"]);
  });
});

describe("judgeFixture: clean and request faults", () => {
  it("judges the clean basic observation PASS with no findings", () => {
    const verdict = judgeFixture({
      fixture: basicFixture(),
      golden: basicGolden(),
      observation: basicObservation(),
    });
    expect(verdict.verdict).toBe("PASS");
    expect(verdict.findings).toEqual([]);
    expect(verdict.normalizedCategory).toBe("STRUCTURED_TEXT");
    expect(verdict.adapterClaim).toBe("STRUCTURED_TEXT");
    expect(verdict.resolution).toBe(null);

    // T013/F-02 regression (T012 Probe A), folded into this block so
    // the frozen 204-test baseline is unchanged: the same clean
    // success wire, but the adapter records normalizedError REFUSAL
    // and the fixture expects REFUSAL. The old normalizer trusted the
    // adapter over the clean success wire, so judgeFixture returned
    // PASS with zero findings. It must now be HARNESS_ERROR
    // (inconclusive), never PASS.
    const probeA = judgeFixture({
      fixture: basicFixture({
        fixture_id: "OPENAI-BOUNDARY-REFUSAL-01",
        expected: {
          capability: "NATIVE",
          requestAssertions: basicFixture().expected.requestAssertions,
          responseClass: "REFUSAL",
          expectedVerdict: "PASS",
        },
      }),
      golden: basicGolden(),
      observation: basicObservation({
        fixtureId: "OPENAI-BOUNDARY-REFUSAL-01",
        normalizedResult: undefined,
        normalizedError: {
          category: "REFUSAL",
          messageClass: "NoObjectGeneratedError",
        },
      }),
    });
    expect(probeA.verdict).toBe("HARNESS_ERROR");
    expect(probeA.normalizedCategory).toBe("HARNESS_ERROR");
    expect(probeA.findings.map((f) => f.code)).toContain(
      "RESPONSE_INCONCLUSIVE",
    );
  });

  it("is deterministic: the same inputs give the same canonical fingerprint", () => {
    const input = {
      fixture: basicFixture(),
      golden: basicGolden(),
      observation: basicObservation(),
    };
    expect(judgeFixture(input).canonical).toBe(
      judgeFixture(input).canonical,
    );
  });

  it("catches a dropped response_format as PARAM_DROPPED, nothing else", () => {
    const observation = basicObservation();
    const body = observation.requestBody as Record<string, unknown>;
    delete body["response_format"];
    const verdict = judgeFixture({
      fixture: basicFixture(),
      golden: basicGolden(),
      observation,
    });
    expect(verdict.verdict).toBe("CONTRACT_VIOLATION");
    expect(verdict.findings.map((f) => f.code)).toEqual(["PARAM_DROPPED"]);
  });

  it("catches a schema-name mismatch (the ADR-004 validator gap)", () => {
    const observation = basicObservation();
    const body = observation.requestBody as Record<string, unknown>;
    const format = body["response_format"] as Record<string, unknown>;
    const schema = format["json_schema"] as Record<string, unknown>;
    schema["name"] = "wrong_name";
    const verdict = judgeFixture({
      fixture: basicFixture(),
      golden: basicGolden(),
      observation,
    });
    expect(verdict.verdict).toBe("CONTRACT_VIOLATION");
    expect(
      verdict.findings.map((f) => f.code),
    ).toContain("SCHEMA_NAME_MISMATCH");
  });

  it("catches valid JSON with the wrong shape as SHAPE_MISMATCH", () => {
    const observation = basicObservation({
      responseBody: {
        id: "chatcmpl-synth-01",
        object: "chat.completion",
        created: 1700000000,
        model: "gpt-4o-mini",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: '{"answer":123}' },
            finish_reason: "stop",
          },
        ],
      },
      normalizedResult: {
        content: '{"answer":123}',
        refusal: null,
        finishReason: "stop",
        toolCalls: null,
      },
    });
    const verdict = judgeFixture({
      fixture: basicFixture(),
      golden: basicGolden(),
      observation,
    });
    expect(verdict.verdict).toBe("CONTRACT_VIOLATION");
    expect(verdict.findings.map((f) => f.code)).toEqual(["SHAPE_MISMATCH"]);
    expect(verdict.findings[0]?.path).toBe("$.payload.answer");
    expect(verdict.normalizedCategory).toBe("STRUCTURED_TEXT");
  });

  it("returns HARNESS_ERROR when no observation was captured", () => {
    const verdict = judgeFixture({
      fixture: basicFixture(),
      golden: basicGolden(),
      observation: null,
    });
    expect(verdict.verdict).toBe("HARNESS_ERROR");
    expect(verdict.findings.map((f) => f.code)).toEqual([
      "OBSERVATION_MISSING",
    ]);
  });
});

describe("judgeFixture: NOT_APPLICABLE and capability", () => {
  const naFixture = basicFixture({
    fixture_id: "ANTHROPIC-MODE-SWITCH-01",
    adapter_id: "vercel-ai-anthropic",
    mode: "json_object",
    model_profile: "claude-sonnet-4-5-20250929",
    intent: { schemaName: "answer", strict: true },
    expected: {
      capability: "NOT_APPLICABLE",
      reason: "The pinned AI SDK exposes no json_object-only mode.",
      requestAssertions: [],
      responseClass: "JSON_OBJECT_TEXT",
      expectedVerdict: "NOT_APPLICABLE",
    },
  });

  it("judges a N/A fixture with no observation NOT_APPLICABLE", () => {
    const verdict = judgeFixture({
      fixture: naFixture,
      golden: null,
      observation: null,
    });
    expect(verdict.verdict).toBe("NOT_APPLICABLE");
    expect(verdict.findings).toEqual([]);
  });

  it("flags an observation for a N/A fixture as a violation", () => {
    const verdict = judgeFixture({
      fixture: naFixture,
      golden: null,
      observation: basicObservation(),
    });
    expect(verdict.verdict).toBe("CONTRACT_VIOLATION");
    expect(verdict.findings.map((f) => f.code)).toEqual([
      "REQUEST_FOR_NA_MODE",
    ]);
  });
});

describe("judgeFixture: vercel strictness is never required (ADR-007)", () => {
  it("passes a vercel native observation whose strict:true intent has no wire field", () => {
    const fixture = basicFixture({
      fixture_id: "ANTHROPIC-JSONSCHEMA-BASIC-01",
      adapter_id: "vercel-ai-anthropic",
      model_profile: "claude-sonnet-4-5-20250929",
      intent: { schemaName: "answer", schema: BASIC_SCHEMA, strict: true },
      expected: {
        capability: "NATIVE",
        requestAssertions: [
          { kind: "method-equals", value: "POST" },
          { kind: "path-equals", value: "/v1/messages" },
          {
            kind: "body-path-equals",
            path: "$.model",
            value: "claude-sonnet-4-5-20250929",
          },
          {
            kind: "body-path-equals",
            path: "$.output_config.format.type",
            value: "json_schema",
          },
          {
            kind: "body-path-deep-equals",
            path: "$.output_config.format.schema",
            value: BASIC_SCHEMA,
          },
          {
            kind: "header-present",
            path: "anthropic-version",
            value: "2023-06-01",
          },
          { kind: "header-absent", path: "anthropic-beta" },
        ],
        responseClass: "STRUCTURED_TEXT",
        expectedVerdict: "PASS",
      },
    });
    const golden: GoldenRequestContract = {
      method: "POST",
      path: "/v1/messages",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
      },
      absentHeaders: ["anthropic-beta"],
      body: {
        model: "claude-sonnet-4-5-20250929",
        messages: [{ role: "user", content: "Answer with JSON." }],
        max_tokens: 64000,
        output_config: { format: { type: "json_schema", schema: BASIC_SCHEMA } },
      },
    };
    const observation: WireObservation = {
      adapterId: "vercel-ai-anthropic",
      fixtureId: "ANTHROPIC-JSONSCHEMA-BASIC-01",
      method: "POST",
      path: "/v1/messages",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
      },
      requestBody: golden.body,
      responseStatus: 200,
      responseBody: {
        id: "msg_synth_01",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-4-5-20250929",
        content: [{ type: "text", text: '{"answer":"yes"}' }],
        stop_reason: "end_turn",
        usage: { input_tokens: 10, output_tokens: 5 },
      },
      normalizedResult: {
        output: { answer: "yes" },
        text: '{"answer":"yes"}',
        finishReason: "stop",
        toolCalls: null,
      },
    };
    const verdict = judgeFixture({ fixture, golden, observation });
    expect(verdict.verdict).toBe("PASS");
    expect(verdict.findings).toEqual([]);
  });
});

describe("deriveAdapterClaim / mis-normalization", () => {
  it("derives the claim from normalizedError first, never from wire text", () => {
    const observation = basicObservation({
      normalizedError: {
        category: "PROVIDER_ERROR",
        code: "500",
        messageClass: "APIError",
      },
      normalizedResult: undefined,
    });
    expect(deriveAdapterClaim(observation, "json_schema")).toBe(
      "PROVIDER_ERROR",
    );
  });

  it("flags a provider error recorded as success", () => {
    const observation = basicObservation({
      responseStatus: 500,
      responseBody: {
        error: {
          message: "Internal server error (synthetic).",
          type: "server_error",
          code: "internal_error",
        },
      },
      normalizedError: undefined,
      normalizedResult: {
        content: '{"answer":"yes"}',
        refusal: null,
        finishReason: "stop",
        toolCalls: null,
      },
    });
    const verdict = judgeFixture({
      fixture: basicFixture({
        expected: {
          capability: "NATIVE",
          requestAssertions: basicFixture().expected.requestAssertions,
          responseClass: "PROVIDER_ERROR",
          expectedVerdict: "PASS",
        },
        syntheticResponseId: "OPENAI-PROVIDER-ERROR-500-01",
      }),
      golden: basicGolden(),
      observation,
    });
    expect(verdict.verdict).toBe("CONTRACT_VIOLATION");
    expect(verdict.findings.map((f) => f.code)).toEqual([
      "PROVIDER_ERROR_AS_SUCCESS",
    ]);
    expect(verdict.normalizedCategory).toBe("PROVIDER_ERROR");
  });
});

describe("judgeFixture: CONDITIONAL litellm resolution (ADR-001/ADR-008)", () => {
  const litellmAssertions: ContractFixture["expected"]["requestAssertions"] = [
    { kind: "method-equals", value: "POST" },
    { kind: "path-equals", value: "/chat/completions" },
    { kind: "body-path-equals", path: "$.model", value: "glm-5.3" },
    {
      kind: "body-path-equals",
      path: "$.response_format.type",
      value: "json_schema",
    },
    {
      kind: "body-path-equals",
      path: "$.response_format.json_schema.name",
      value: "answer",
    },
    {
      kind: "body-path-equals",
      path: "$.response_format.json_schema.strict",
      value: true,
    },
    {
      kind: "body-path-deep-equals",
      path: "$.response_format.json_schema.schema",
      value: BASIC_SCHEMA,
    },
  ];
  const litellmFixture = basicFixture({
    fixture_id: "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
    adapter_id: "litellm-zai",
    model_profile: "zai/glm-5.3",
    intent: { schemaName: "answer", schema: BASIC_SCHEMA, strict: true },
    expected: {
      capability: "CONDITIONAL",
      reason:
        "Allowed resolutions: NATIVE_PASSTHROUGH, EMULATED_TOOL_FALLBACK, EXPLICIT_UNSUPPORTED (ADR-001).",
      requestAssertions: litellmAssertions,
      responseClass: "STRUCTURED_TEXT",
      expectedVerdict: "PASS",
    },
  });
  const litellmGolden: GoldenRequestContract = {
    method: "POST",
    path: "/chat/completions",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: {
      model: "glm-5.3",
      messages: [{ role: "user", content: "Answer with JSON." }],
      response_format: {
        type: "json_schema",
        json_schema: { name: "answer", strict: true, schema: BASIC_SCHEMA },
      },
    },
  };
  const litellmObservation = (): WireObservation => ({
    adapterId: "litellm-zai",
    fixtureId: "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
    method: "POST",
    path: "/chat/completions",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    requestBody: litellmGolden.body,
    responseStatus: 200,
    responseBody: {
      id: "chatcmpl-synth-01",
      object: "chat.completion",
      created: 1700000000,
      model: "glm-5.3",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: '{"answer":"yes"}' },
          finish_reason: "stop",
        },
      ],
    },
    normalizedResult: {
      content: '{"answer":"yes"}',
      refusal: null,
      finishReason: "stop",
      toolCalls: null,
    },
  });

  it("records NATIVE_PASSTHROUGH when response_format is forwarded intact", () => {
    const verdict = judgeFixture({
      fixture: litellmFixture,
      golden: litellmGolden,
      observation: litellmObservation(),
    });
    expect(verdict.verdict).toBe("PASS");
    expect(verdict.resolution).toBe("NATIVE_PASSTHROUGH");
  });

  it("records EXPLICIT_UNSUPPORTED for the 400 unsupported provider outcome", () => {
    const fixture = {
      ...litellmFixture,
      fixture_id: "LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01",
      expected: {
        ...litellmFixture.expected,
        responseClass: "EXPLICIT_UNSUPPORTED" as const,
      },
      syntheticResponseId: "LITELLM-ZAI-EXPLICIT-UNSUPPORTED-400-01",
    };
    const observation = litellmObservation();
    observation.fixtureId = fixture.fixture_id;
    observation.responseStatus = 400;
    observation.responseBody = {
      error: {
        message: "response_format json_schema is not supported (synthetic).",
        type: "invalid_request_error",
        code: "unsupported_response_format",
      },
    };
    observation.normalizedResult = undefined;
    observation.normalizedError = {
      category: "EXPLICIT_UNSUPPORTED",
      code: "400",
      messageClass: "BadRequestError",
    };
    const verdict = judgeFixture({
      fixture,
      golden: litellmGolden,
      observation,
    });
    expect(verdict.verdict).toBe("PASS");
    expect(verdict.resolution).toBe("EXPLICIT_UNSUPPORTED");
    expect(verdict.normalizedCategory).toBe("EXPLICIT_UNSUPPORTED");
  });
});
```
END FILE: 04_source/src/oracle/oracle.test.ts

## 04_source/src/mutations/index.ts

- SHA-256: `231b4cbedb04892e92373842c740f10ed55e2fea2c2afbacd7d17fb84568aabf`
- Bytes: 679

START FILE: 04_source/src/mutations/index.ts
```ts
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
```
END FILE: 04_source/src/mutations/index.ts

## 04_source/src/mutations/mutation-schema.ts

- SHA-256: `fa458214bdc8dc866ede4b96cd4780512b0eb758810f43af2d3b433943cce51b`
- Bytes: 9582

START FILE: 04_source/src/mutations/mutation-schema.ts
```ts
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
```
END FILE: 04_source/src/mutations/mutation-schema.ts

## 04_source/src/mutations/mutation-runner.ts

- SHA-256: `3f53833ade9b1ac667779cd0486a7952c576af775be55690d3836167d1158af5`
- Bytes: 10545

START FILE: 04_source/src/mutations/mutation-runner.ts
```ts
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
```
END FILE: 04_source/src/mutations/mutation-runner.ts

## 04_source/src/mutations/mutation-runner.test.ts

- SHA-256: `7bb997023a23e3aa83f925c26b7c0197491215374d27821ad04bd02880c7e077`
- Bytes: 6263

START FILE: 04_source/src/mutations/mutation-runner.test.ts
```ts
/**
 * P040 ProviderContract — mutation runner unit tests (T008).
 *
 * Covers the mutation fixture validator, the loader, and the run-hash
 * stability. The end-to-end 18/18 and clean-suite gates live in
 * `05_tests/contract/` and in `npm run contract:mutations`.
 */

import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { describe, expect, it } from "vitest";

import { canonicalRunHash } from "./mutation-runner.js";
import {
  loadMutationFixtures,
  validateMutationFixture,
} from "./mutation-schema.js";
import type { MutationFixture } from "./mutation-schema.js";
import { judgeFixture } from "../oracle/oracle.js";
import type { ContractFixture } from "../core/fixture-schema.js";

const PROJECT_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

function minimalMutation(overrides?: Partial<MutationFixture>): MutationFixture {
  return {
    schema_version: "provider-contract.mutation/v1",
    mutation_id: "OPENAI-DROP-RESPONSE-FORMAT-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "drop-response-format",
    description: "test",
    basis: "capture-transform",
    transform: { op: "delete-path", path: "$.requestBody.response_format" },
    expected_finding_code: "PARAM_DROPPED",
    observation: {
      adapterId: "openai-node",
      fixtureId: "OPENAI-JSONSCHEMA-BASIC-01",
      method: "POST",
      path: "/v1/chat/completions",
      headers: { "content-type": "application/json" },
      requestBody: { model: "gpt-4o-mini" },
      responseStatus: 200,
      responseBody: { choices: [] },
    },
    ...overrides,
  };
}

describe("validateMutationFixture", () => {
  it("accepts a well-formed capture-transform fixture", () => {
    expect(validateMutationFixture(minimalMutation()).ok).toBe(true);
  });

  it("rejects a wrong schema version and an unknown adapter", () => {
    expect(
      validateMutationFixture(
        minimalMutation({ schema_version: "wrong" as never }),
      ).ok,
    ).toBe(false);
    expect(
      validateMutationFixture(
        minimalMutation({ adapter_id: "nope" as never }),
      ).ok,
    ).toBe(false);
  });

  it("requires a contract override and a pre-mutation observation for synthetic basis", () => {
    const synthetic = minimalMutation({ basis: "synthetic" });
    const result = validateMutationFixture(synthetic);
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toContain("contract_override");
    expect(result.errors.join(" ")).toContain("pre_mutation_observation");
  });

  it("forbids an override on a capture-transform fixture", () => {
    const withOverride = minimalMutation({
      contract_override: {
        method: "POST",
        path: "/v1/chat/completions",
        body: {},
      },
      contract_override_reason: "test",
    });
    expect(validateMutationFixture(withOverride).ok).toBe(false);
  });

  it("requires a reason when a contract override is set", () => {
    const override = minimalMutation({
      basis: "synthetic",
      contract_override: {
        method: "POST",
        path: "/v1/chat/completions",
        body: {},
      },
      pre_mutation_observation: minimalMutation().observation,
    });
    expect(validateMutationFixture(override).ok).toBe(false);
  });
});

describe("loadMutationFixtures", () => {
  it("loads exactly 18 valid mutation fixtures", () => {
    const { mutations, failures } = loadMutationFixtures(
      join(PROJECT_ROOT, "05_tests", "fixtures", "mutations"),
    );
    expect(failures).toEqual([]);
    expect(mutations).toHaveLength(18);
    const perAdapter = new Map<string, number>();
    for (const mutation of mutations) {
      perAdapter.set(
        mutation.adapter_id,
        (perAdapter.get(mutation.adapter_id) ?? 0) + 1,
      );
    }
    expect(perAdapter.get("openai-node")).toBe(6);
    expect(perAdapter.get("vercel-ai-anthropic")).toBe(6);
    expect(perAdapter.get("litellm-zai")).toBe(6);
    const synthetic = mutations.filter((m) => m.basis === "synthetic");
    expect(synthetic.map((m) => m.mutation_id)).toEqual([
      "ANTHROPIC-NATIVE-MISSING-BETA-01",
    ]);
  });
});

describe("canonicalRunHash", () => {
  it("is stable for the same verdicts and changes when a verdict changes", () => {
    const fixture: ContractFixture = {
      schema_version: "provider-contract.fixture/v1",
      fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
      adapter_id: "openai-node",
      mode: "json_schema",
      model_profile: "gpt-4o-mini",
      intent: {
        schemaName: "answer",
        schema: {
          type: "object",
          properties: { answer: { type: "string" } },
          required: ["answer"],
          additionalProperties: false,
        },
        strict: true,
      },
      expected: {
        capability: "NATIVE",
        requestAssertions: [],
        responseClass: "STRUCTURED_TEXT",
        expectedVerdict: "PASS",
      },
      syntheticResponseId: "OPENAI-STRUCTURED-TEXT-01",
    };
    const golden = {
      method: "POST",
      path: "/v1/chat/completions",
      headers: { "content-type": "application/json" },
      body: { model: "gpt-4o-mini" },
    };
    const observation = {
      adapterId: "openai-node",
      fixtureId: "OPENAI-JSONSCHEMA-BASIC-01",
      method: "POST",
      path: "/v1/chat/completions",
      headers: { "content-type": "application/json" },
      requestBody: { model: "gpt-4o-mini" },
      responseStatus: 200,
      responseBody: {
        choices: [
          {
            message: { content: '{"answer":"yes"}' },
            finish_reason: "stop",
          },
        ],
      },
      normalizedResult: {
        content: '{"answer":"yes"}',
        finishReason: "stop",
        toolCalls: null,
      },
    };
    const verdict = judgeFixture({ fixture, golden, observation });
    const hash1 = canonicalRunHash([verdict]);
    const hash2 = canonicalRunHash([
      judgeFixture({ fixture, golden, observation }),
    ]);
    expect(hash1).toBe(hash2);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    const changed = { ...verdict, verdict: "CONTRACT_VIOLATION" as const };
    expect(canonicalRunHash([changed])).not.toBe(hash1);
  });
});
```
END FILE: 04_source/src/mutations/mutation-runner.test.ts

## 04_source/src/report/report.ts

- SHA-256: `751131cf6136070fd3831e2d490ea976a0c4d59ff5830edcb8ef2124bc99e74f`
- Bytes: 36750

START FILE: 04_source/src/report/report.ts
```ts
/**
 * P040 ProviderContract — JSON / Markdown report, verification, comparison (T009).
 *
 * Report shape (`provider-contract.report/v1`, PROJECT_BOOK.md §7.3–§7.4,
 * plan §4.3):
 *
 * - One *fixture report* is exactly the frozen `ProviderContractReport`
 *   from `src/core/types.ts` (run_id, adapter, fixture_id, findings,
 *   plus a single-entry `summary` with total 1). The §7.3 example is a
 *   fixture report.
 * - One *run report* wraps the fixture reports of a whole suite run:
 *   the same `schema_version`, a run-level `status`, a run-level
 *   `summary` (counts across all fixtures), the adapter identities,
 *   the wall time, the determinism `runHash`, and a `results` array of
 *   fixture reports. Each fixture report additionally carries the full
 *   Oracle verdict, the wire observation it was judged from (or null
 *   for NOT_APPLICABLE fixtures), and its own duration — so every
 *   count, finding and verdict in the run report is independently
 *   recomputable from the JSON alone (re-run `judgeFixture` on the
 *   stored observation, or recompute the counts / hash from `results`).
 *   An entry additionally carries `droppedIntentFields` when the
 *   adapter demonstrably dropped a declared intent field on the wire
 *   (T013/F-04, ADR-017: today only `strict` on `vercel-ai-anthropic`
 *   `strict:true` fixtures, per the ADR-007 exception to book §3.3).
 *   The field is additive and optional: reports written before T013
 *   validate unchanged, and it does not enter the runHash (verdicts
 *   only).
 * - A *mutation report* is a run report with `suite: "mutations"` plus
 *   a `mutationSummary` (detected / total / missed ids).
 *
 * This module is pure (no I/O, no timestamps of its own — callers pass
 * `runId` / `generatedAtUtc` in) except for `writeReportFiles`, which
 * writes the JSON + Markdown pair. `validateReport` and `diffReports`
 * are the engines behind `verify-report` and `compare`.
 *
 * No real model, no real key, no egress. Observations stored here hold
 * allowlisted headers only (the adapters / mock guarantee that);
 * `validateReport` additionally fails any report that carries a
 * credential header name in an observation.
 */

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { OracleVerdict } from "../oracle/oracle.js";
import { canonicalRunHash } from "../mutations/mutation-runner.js";
import {
  REPORT_SCHEMA_VERSION,
  type AdapterId,
  type Finding,
  type FixtureVerdict,
  type ProviderContractReport,
  type WireObservation,
} from "../core/types.js";

/** Verdict counts across a run (plan §4.3 / PROJECT_BOOK.md §11). */
export interface VerdictSummary {
  total: number;
  pass: number;
  contractViolation: number;
  expectedUnsupported: number;
  notApplicable: number;
  harnessError: number;
  inconclusive: number;
}

export const EMPTY_SUMMARY: VerdictSummary = {
  total: 0,
  pass: 0,
  contractViolation: 0,
  expectedUnsupported: 0,
  notApplicable: 0,
  harnessError: 0,
  inconclusive: 0,
};

/** Count Oracle verdicts by verdict class. */
export function summarizeVerdicts(
  verdicts: Array<{ verdict: FixtureVerdict }>,
): VerdictSummary {
  const summary: VerdictSummary = { ...EMPTY_SUMMARY, total: verdicts.length };
  for (const { verdict } of verdicts) {
    switch (verdict) {
      case "PASS":
        summary.pass += 1;
        break;
      case "CONTRACT_VIOLATION":
        summary.contractViolation += 1;
        break;
      case "EXPECTED_UNSUPPORTED":
        summary.expectedUnsupported += 1;
        break;
      case "NOT_APPLICABLE":
        summary.notApplicable += 1;
        break;
      case "HARNESS_ERROR":
        summary.harnessError += 1;
        break;
      case "INCONCLUSIVE":
        summary.inconclusive += 1;
        break;
    }
  }
  return summary;
}

/**
 * Overall run status (worst verdict wins; EXPECTED_UNSUPPORTED and
 * NOT_APPLICABLE are legitimate outcomes and never fail a run):
 * any CONTRACT_VIOLATION → CONTRACT_VIOLATION; else any HARNESS_ERROR
 * → HARNESS_ERROR; else any INCONCLUSIVE → INCONCLUSIVE; else PASS.
 */
export function overallStatus(
  verdicts: Array<{ verdict: FixtureVerdict }>,
): FixtureVerdict {
  let sawHarnessError = false;
  let sawInconclusive = false;
  for (const { verdict } of verdicts) {
    if (verdict === "CONTRACT_VIOLATION") return "CONTRACT_VIOLATION";
    if (verdict === "HARNESS_ERROR") sawHarnessError = true;
    if (verdict === "INCONCLUSIVE") sawInconclusive = true;
  }
  if (sawHarnessError) return "HARNESS_ERROR";
  if (sawInconclusive) return "INCONCLUSIVE";
  return "PASS";
}

/** One fixture entry of a run report: the frozen fixture report + evidence. */
export interface RunReportEntry extends ProviderContractReport {
  /** Full Oracle judgement (verdict, normalized category, claim, resolution). */
  verdict: OracleVerdict;
  /** Wire observation the verdict was judged from; null for NOT_APPLICABLE. */
  observation: WireObservation | null;
  /** Wall time of this fixture's live adapter run, milliseconds. */
  durationMs: number;
  /** Harness-side failure message, when the adapter run threw. */
  harnessError?: string;
  /**
   * Declared intent fields the adapter demonstrably dropped on the
   * wire (T013/F-04, ADR-017). Present only when non-empty. Today the
   * only such field is `strict` on `vercel-ai-anthropic` fixtures
   * whose intent carries `strict:true`: the pinned SDK has no public
   * strict entry point (ADR-007), so the intent is recorded as
   * dropped rather than silently passed. Additive field: old reports
   * without it still validate, verdicts and runHash are unaffected
   * (the hash covers Oracle verdicts only), and the drop is visible
   * in the JSON report, the Markdown export, and the UI cell detail.
   */
  droppedIntentFields?: string[];
  /**
   * Mutation id, present only in `suite: "mutations"` reports: several
   * mutants share one base fixture, so the entry identity there is the
   * mutation, not the fixture. Uniqueness checks and `compare` key on
   * `mutation_id ?? fixture_id`.
   */
  mutation_id?: string;
}

export type ReportSuite = "core" | "mutations";

/** Adapter identity as recorded in a run report. */
export interface ReportAdapter {
  id: AdapterId;
  sdkName: string;
  sdkVersion: string;
}

/** A whole-suite run report (`provider-contract.report/v1`). */
export interface RunReport {
  schema_version: "provider-contract.report/v1";
  kind: "run";
  run_id: string;
  generatedAtUtc: string;
  suite: ReportSuite;
  status: FixtureVerdict;
  summary: VerdictSummary;
  adapters: ReportAdapter[];
  /** Wall time of the whole suite run, milliseconds. */
  durationMs: number;
  /** `canonicalRunHash` over the run's Oracle verdicts (determinism fingerprint). */
  runHash: string;
  /** SHA-256 of this report file's canonical JSON (self-hash, see `reportSelfHash`). */
  selfHash?: string;
  results: RunReportEntry[];
  /** Mutation detection table; present only when `suite` is `"mutations"`. */
  mutationSummary?: {
    detected: number;
    total: number;
    missed: string[];
  };
}

/** Single-entry summary for one fixture report (total 1, its verdict counted). */
export function singleEntrySummary(verdict: FixtureVerdict): VerdictSummary {
  return summarizeVerdicts([{ verdict }]);
}

/**
 * Declared intent fields dropped on the wire for one fixture
 * (T013/F-04, ADR-017). The pinned Vercel AI SDK has no public strict
 * entry point on any path (ADR-007: `grep -c strict` is 0 in both
 * pinned `index.d.ts` files), so a `vercel-ai-anthropic` fixture whose
 * intent declares `strict:true` has that field dropped — on the
 * native `json_schema` path and on the `json_tool` path alike. The
 * drop is deliberate and documented, not a violation (failing these
 * fixtures would make the suite unpassable for faithful SDK
 * behaviour), but it must be visible in the report rather than a
 * silent PASS. Any other adapter, or `strict` absent/false, drops
 * nothing.
 */
export function droppedIntentFieldsForFixture(input: {
  adapterId: AdapterId;
  strict?: boolean;
}): string[] {
  if (input.adapterId === "vercel-ai-anthropic" && input.strict === true) {
    return ["strict"];
  }
  return [];
}

/**
 * Build one fixture-report entry from an Oracle verdict. `runId` /
 * `generatedAtUtc` are the run's values, shared by every entry so a
 * report can be regrouped without losing provenance.
 */
export function buildReportEntry(input: {
  verdict: OracleVerdict;
  sdkVersion: string;
  observation: WireObservation | null;
  durationMs: number;
  runId: string;
  generatedAtUtc: string;
  harnessError?: string;
  /** Declared intent fields dropped on the wire (see `droppedIntentFieldsForFixture`). */
  droppedIntentFields?: string[];
}): RunReportEntry {
  const entry: RunReportEntry = {
    schema_version: REPORT_SCHEMA_VERSION,
    run_id: input.runId,
    generatedAtUtc: input.generatedAtUtc,
    status: input.verdict.verdict,
    adapter: { id: input.verdict.adapterId as AdapterId, sdk_version: input.sdkVersion },
    fixture_id: input.verdict.fixtureId,
    findings: input.verdict.findings,
    summary: singleEntrySummary(input.verdict.verdict),
    verdict: input.verdict,
    observation: input.observation,
    durationMs: input.durationMs,
  };
  if (input.harnessError !== undefined) {
    entry.harnessError = input.harnessError;
  }
  if (input.droppedIntentFields !== undefined && input.droppedIntentFields.length > 0) {
    entry.droppedIntentFields = [...input.droppedIntentFields];
  }
  return entry;
}

/** Build a run report from judged entries (entries must already be sorted by fixture_id). */
export function buildRunReport(input: {
  suite: ReportSuite;
  runId: string;
  generatedAtUtc: string;
  adapters: ReportAdapter[];
  durationMs: number;
  entries: RunReportEntry[];
  mutationSummary?: RunReport["mutationSummary"];
}): RunReport {
  const verdicts = input.entries.map((entry) => entry.verdict);
  const report: RunReport = {
    schema_version: REPORT_SCHEMA_VERSION,
    kind: "run",
    run_id: input.runId,
    generatedAtUtc: input.generatedAtUtc,
    suite: input.suite,
    status: overallStatus(verdicts),
    summary: summarizeVerdicts(verdicts),
    adapters: input.adapters,
    durationMs: input.durationMs,
    runHash: canonicalRunHash(verdicts),
    results: input.entries,
  };
  if (input.mutationSummary !== undefined) {
    report.mutationSummary = input.mutationSummary;
  }
  return report;
}

/** Recompute the determinism hash of a run report from its stored verdicts. */
export function recomputeRunHash(report: RunReport): string {
  return canonicalRunHash(report.results.map((entry) => entry.verdict));
}

/**
 * Canonical-JSON SHA-256 of a report value (self-hash). Computed over
 * the report with any existing `selfHash` field removed, so the hash
 * is stable across re-serialisation.
 */
export function reportSelfHash(report: RunReport): string {
  const { selfHash: _ignored, ...rest } = report;
  return createHash("sha256")
    .update(canonicalJson(rest), "utf-8")
    .digest("hex");
}

/** Canonical JSON string: sorted keys, `undefined` dropped (Oracle §6.3 rules). */
export function canonicalJson(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null) return "null";
  if (typeof value === "number" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(String(value));
}

/** Serialize a run report as stable pretty JSON (2-space, trailing newline). */
export function serializeReport(report: RunReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

// ---------------------------------------------------------------------------
// Markdown rendering
// ---------------------------------------------------------------------------

const VERDICT_MARK: Record<FixtureVerdict, string> = {
  PASS: "PASS",
  CONTRACT_VIOLATION: "FAIL",
  EXPECTED_UNSUPPORTED: "UNSUPPORTED",
  NOT_APPLICABLE: "N/A",
  HARNESS_ERROR: "HARNESS-ERROR",
  INCONCLUSIVE: "INCONCLUSIVE",
};

/** Render a run report as Markdown (deterministic: sorted fixtures, no timestamps beyond the run's own). */
export function renderMarkdownReport(report: RunReport): string {
  const lines: string[] = [];
  const s = report.summary;
  lines.push(`# ProviderContract run report — ${report.suite}`);
  lines.push("");
  lines.push(`- Run ID: \`${report.run_id}\``);
  lines.push(`- Generated (UTC): ${report.generatedAtUtc}`);
  lines.push(`- Status: **${report.status}**`);
  lines.push(
    `- Fixtures: ${s.total} total — ${s.pass} PASS, ${s.contractViolation} CONTRACT_VIOLATION, ` +
      `${s.expectedUnsupported} EXPECTED_UNSUPPORTED, ${s.notApplicable} NOT_APPLICABLE, ` +
      `${s.harnessError} HARNESS_ERROR, ${s.inconclusive} INCONCLUSIVE`,
  );
  lines.push(`- Duration: ${(report.durationMs / 1000).toFixed(1)}s`);
  lines.push(`- Run hash (SHA-256 over canonical verdicts): \`${report.runHash}\``);
  if (report.selfHash !== undefined) {
    lines.push(`- Report self-hash (SHA-256): \`${report.selfHash}\``);
  }
  if (report.mutationSummary !== undefined) {
    lines.push(
      `- Mutations detected: ${report.mutationSummary.detected}/${report.mutationSummary.total}` +
        (report.mutationSummary.missed.length > 0
          ? ` (missed: ${report.mutationSummary.missed.join(", ")})`
          : ""),
    );
  }
  lines.push("");
  lines.push("## Adapters");
  lines.push("");
  for (const adapter of report.adapters) {
    lines.push(`- \`${adapter.id}\` — ${adapter.sdkName} ${adapter.sdkVersion}`);
  }
  lines.push("");
  lines.push("## Results");
  lines.push("");
  lines.push("| Fixture | Adapter | Mode | Verdict | Findings |");
  lines.push("| --- | --- | --- | --- | ---: |");
  for (const entry of report.results) {
    lines.push(
      `| \`${entry.fixture_id}\` | \`${entry.adapter.id}\` | ${entry.verdict.mode} | ` +
        `${VERDICT_MARK[entry.status]} | ${entry.findings.length} |`,
    );
  }
  const failing = report.results.filter(
    (entry) => entry.findings.length > 0 || entry.status !== "PASS",
  );
  const dropped = report.results.filter(
    (entry) =>
      entry.droppedIntentFields !== undefined &&
      entry.droppedIntentFields.length > 0,
  );
  if (dropped.length > 0) {
    lines.push("");
    lines.push("## Dropped intent fields (ADR-007 / ADR-017)");
    lines.push("");
    lines.push(
      "These fixtures declare an intent field the pinned SDK has no public entry point for, " +
        "so the field was dropped on the wire. The drop is deliberate and documented (ADR-007), " +
        "not a violation — failing these fixtures would make the suite unpassable for faithful SDK " +
        "behaviour — but it is recorded here rather than silently passed (book §3.3 blanket rule: " +
        "silent parameter drop is a CONTRACT_VIOLATION; ADR-007 is the recorded exception).",
    );
    lines.push("");
    lines.push("| Fixture | Adapter | Dropped field(s) |");
    lines.push("| --- | --- | --- |");
    for (const entry of dropped) {
      lines.push(
        `| \`${entry.fixture_id}\` | \`${entry.adapter.id}\` | ` +
          `${(entry.droppedIntentFields ?? []).map((f) => `\`${f}\``).join(", ")} |`,
      );
    }
  }
  if (failing.length > 0) {
    lines.push("");
    lines.push("## Findings");
    lines.push("");
    for (const entry of failing) {
      lines.push(`### ${entry.fixture_id} — ${entry.status}`);
      lines.push("");
      if (entry.harnessError !== undefined) {
        lines.push(`Harness error: \`${entry.harnessError}\``);
        lines.push("");
      }
      if (entry.findings.length === 0) {
        lines.push("_No findings recorded._");
        lines.push("");
        continue;
      }
      lines.push("| Code | Path | Kind | Expected | Actual |");
      lines.push("| --- | --- | --- | --- | --- |");
      for (const finding of entry.findings) {
        lines.push(
          `| \`${finding.code}\` | \`${finding.path}\` | ${finding.kind} | ` +
            `${finding.expected} | ${finding.actual ?? "null"} |`,
        );
      }
      lines.push("");
    }
  }
  lines.push("");
  lines.push(
    "_Synthetic data only: no real model, no real API key, loopback Mock Provider only. " +
      "Schema `provider-contract.report/v1`._",
  );
  lines.push("");
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/**
 * Write a run report as `<out>.json` + `<out>.md` (Markdown beside the
 * JSON: `artifacts/run.json` → `artifacts/run.md`). Returns both paths.
 * The JSON carries its own `selfHash` (canonical SHA-256 over the
 * report without that field).
 */
export function writeReportFiles(
  report: RunReport,
  outPath: string,
): { jsonPath: string; markdownPath: string } {
  const withHash: RunReport = { ...report, selfHash: reportSelfHash(report) };
  const jsonPath = outPath.endsWith(".json") ? outPath : `${outPath}.json`;
  const markdownPath = jsonPath.replace(/\.json$/, ".md");
  mkdirSync(dirname(jsonPath), { recursive: true });
  writeFileSync(jsonPath, serializeReport(withHash), "utf-8");
  writeFileSync(
    markdownPath,
    renderMarkdownReport(withHash),
    "utf-8",
  );
  return { jsonPath, markdownPath };
}

// ---------------------------------------------------------------------------
// Validation (`verify-report`)
// ---------------------------------------------------------------------------

const VALID_VERDICTS: ReadonlySet<string> = new Set([
  "PASS",
  "CONTRACT_VIOLATION",
  "EXPECTED_UNSUPPORTED",
  "NOT_APPLICABLE",
  "HARNESS_ERROR",
  "INCONCLUSIVE",
]);

const VALID_DIFF_KINDS: ReadonlySet<string> = new Set([
  "MISSING",
  "UNEXPECTED",
  "VALUE_CHANGED",
  "TYPE_CHANGED",
]);

/** Header names that must never appear in a stored observation (PROJECT_BOOK.md §7.4). */
export const FORBIDDEN_HEADER_NAMES: ReadonlySet<string> = new Set([
  "authorization",
  "cookie",
  "x-api-key",
  "api-key",
  "proxy-authorization",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkFinding(
  finding: unknown,
  where: string,
  errors: string[],
): void {
  if (!isRecord(finding)) {
    errors.push(`${where}: finding must be an object`);
    return;
  }
  for (const field of ["code", "path", "expected"]) {
    if (typeof finding[field] !== "string" || finding[field].length === 0) {
      errors.push(`${where}.${field}: must be a non-empty string`);
    }
  }
  if (!VALID_DIFF_KINDS.has(String(finding["kind"]))) {
    errors.push(`${where}.kind: must be one of ${[...VALID_DIFF_KINDS].join(", ")}`);
  }
  if (finding["actual"] !== null && typeof finding["actual"] !== "string") {
    errors.push(`${where}.actual: must be a string or null`);
  }
  if (typeof finding["fixture_id"] !== "string" || finding["fixture_id"].length === 0) {
    errors.push(`${where}.fixture_id: must be a non-empty string`);
  }
  if (typeof finding["adapter_id"] !== "string" || finding["adapter_id"].length === 0) {
    errors.push(`${where}.adapter_id: must be a non-empty string`);
  }
}

/** Check one fixture-report entry (shared by run reports and single-fixture reports). */
function checkFixtureReport(
  entry: unknown,
  where: string,
  errors: string[],
): void {
  if (!isRecord(entry)) {
    errors.push(`${where}: fixture report must be an object`);
    return;
  }
  if (entry["schema_version"] !== REPORT_SCHEMA_VERSION) {
    errors.push(
      `${where}.schema_version: must be "${REPORT_SCHEMA_VERSION}" (got ${JSON.stringify(entry["schema_version"])})`,
    );
  }
  if (typeof entry["run_id"] !== "string" || entry["run_id"].length === 0) {
    errors.push(`${where}.run_id: must be a non-empty string`);
  }
  if (!VALID_VERDICTS.has(String(entry["status"]))) {
    errors.push(`${where}.status: must be a valid verdict`);
  }
  const adapter = entry["adapter"];
  if (
    !isRecord(adapter) ||
    typeof adapter["id"] !== "string" ||
    typeof adapter["sdk_version"] !== "string"
  ) {
    errors.push(`${where}.adapter: must be { id, sdk_version } strings`);
  }
  if (typeof entry["fixture_id"] !== "string" || entry["fixture_id"].length === 0) {
    errors.push(`${where}.fixture_id: must be a non-empty string`);
  }
  if (!Array.isArray(entry["findings"])) {
    errors.push(`${where}.findings: must be an array`);
    return;
  }
  entry["findings"].forEach((finding, index) => {
    checkFinding(finding, `${where}.findings[${index}]`, errors);
    if (
      isRecord(finding) &&
      (finding["fixture_id"] !== entry["fixture_id"] ||
        finding["adapter_id"] !== (isRecord(adapter) ? adapter["id"] : undefined))
    ) {
      errors.push(
        `${where}.findings[${index}]: fixture_id / adapter_id must match the enclosing report`,
      );
    }
  });
  // Single-entry summary, when present, must count exactly this one verdict.
  if (entry["summary"] !== undefined) {
    const summary = entry["summary"];
    if (!isRecord(summary) || summary["total"] !== 1) {
      errors.push(`${where}.summary: a fixture report's summary must have total 1`);
    } else {
      const derived = singleEntrySummary(entry["status"] as FixtureVerdict);
      for (const key of Object.keys(derived) as Array<keyof VerdictSummary>) {
        if (summary[key] !== derived[key]) {
          errors.push(
            `${where}.summary.${key}: is ${JSON.stringify(summary[key])}, expected ${derived[key]} for status ${entry["status"]}`,
          );
        }
      }
    }
  }
  // Dropped intent fields (T013/F-04, ADR-017): optional, but when
  // present must be a non-empty array of non-empty field names.
  if (entry["droppedIntentFields"] !== undefined) {
    const dropped = entry["droppedIntentFields"];
    if (
      !Array.isArray(dropped) ||
      dropped.length === 0 ||
      dropped.some(
        (field) => typeof field !== "string" || field.length === 0,
      )
    ) {
      errors.push(
        `${where}.droppedIntentFields: must be a non-empty array of non-empty field-name strings when present`,
      );
    }
  }
  // Stored observations must not carry credential headers.
  if (entry["observation"] !== undefined && entry["observation"] !== null) {
    const observation = entry["observation"];
    if (isRecord(observation) && isRecord(observation["headers"])) {
      for (const name of Object.keys(observation["headers"])) {
        if (FORBIDDEN_HEADER_NAMES.has(name.toLowerCase())) {
          errors.push(
            `${where}.observation.headers: credential header "${name}" must never be stored`,
          );
        }
      }
    }
  }
  // Embedded Oracle verdict, when present, must agree with the entry.
  if (entry["verdict"] !== undefined) {
    const verdict = entry["verdict"];
    if (!isRecord(verdict)) {
      errors.push(`${where}.verdict: must be an object`);
    } else {
      if (verdict["fixtureId"] !== entry["fixture_id"]) {
        errors.push(`${where}.verdict.fixtureId must match fixture_id`);
      }
      if (verdict["adapterId"] !== (isRecord(adapter) ? adapter["id"] : undefined)) {
        errors.push(`${where}.verdict.adapterId must match adapter.id`);
      }
      if (verdict["verdict"] !== entry["status"]) {
        errors.push(
          `${where}.verdict.verdict (${String(verdict["verdict"])}) must match status (${String(entry["status"])})`,
        );
      }
      if (!Array.isArray(verdict["findings"])) {
        errors.push(`${where}.verdict.findings: must be an array`);
      } else if (
        canonicalJson(verdict["findings"]) !== canonicalJson(entry["findings"])
      ) {
        errors.push(`${where}.verdict.findings must equal the entry findings`);
      }
    }
  }
}

export interface ReportValidation {
  ok: boolean;
  /** "run" for a whole-suite report, "fixture" for a single-fixture report. */
  kind: "run" | "fixture" | "unknown";
  errors: string[];
  /** Checks that passed (for the human-readable checklist). */
  checks: string[];
}

/**
 * Validate a parsed report value: structure, summary counts, overall
 * status, determinism hash and self-hash. Every count and finding in
 * the report must be recomputable from the JSON alone — anything that
 * cannot be re-derived is an error, never a warning.
 */
export function validateReport(value: unknown): ReportValidation {
  const errors: string[] = [];
  const checks: string[] = [];
  if (!isRecord(value)) {
    return { ok: false, kind: "unknown", errors: ["report: must be a JSON object"], checks };
  }
  if (value["schema_version"] !== REPORT_SCHEMA_VERSION) {
    errors.push(
      `schema_version: must be "${REPORT_SCHEMA_VERSION}" (got ${JSON.stringify(value["schema_version"])})`,
    );
  } else {
    checks.push(`schema_version is ${REPORT_SCHEMA_VERSION}`);
  }

  if (value["kind"] === "run" || Array.isArray(value["results"])) {
    if (value["kind"] !== undefined && value["kind"] !== "run") {
      errors.push(`kind: must be "run" for a run report`);
    }
    if (typeof value["run_id"] !== "string" || value["run_id"].length === 0) {
      errors.push("run_id: must be a non-empty string");
    }
    if (typeof value["generatedAtUtc"] !== "string" || Number.isNaN(Date.parse(value["generatedAtUtc"]))) {
      errors.push("generatedAtUtc: must be an ISO-8601 timestamp string");
    }
    if (value["suite"] !== "core" && value["suite"] !== "mutations") {
      errors.push(`suite: must be "core" or "mutations" (got ${JSON.stringify(value["suite"])})`);
    }
    if (!Array.isArray(value["results"])) {
      errors.push("results: must be an array");
      return { ok: false, kind: "run", errors, checks };
    }
    const results = value["results"] as unknown[];
    const seen = new Set<string>();
    for (let index = 0; index < results.length; index += 1) {
      const entry = results[index];
      checkFixtureReport(entry, `results[${index}]`, errors);
      if (isRecord(entry) && typeof entry["fixture_id"] === "string") {
        // Entry identity is the mutation in a mutations report
        // (several mutants share one base fixture) and the fixture
        // otherwise.
        const key =
          typeof entry["mutation_id"] === "string"
            ? `mutation:${entry["mutation_id"]}`
            : `fixture:${entry["fixture_id"]}`;
        if (seen.has(key)) {
          errors.push(`results[${index}]: duplicate entry "${key}"`);
        }
        seen.add(key);
      }
    }
    if (errors.length === 0) {
      checks.push(`${results.length} fixture reports are structurally valid`);
    }
    // Summary counts must be recomputable from results.
    const derived = summarizeVerdicts(
      results.map((entry) =>
        isRecord(entry) && typeof entry["status"] === "string"
          ? { verdict: entry["status"] as FixtureVerdict }
          : { verdict: "HARNESS_ERROR" as FixtureVerdict },
      ),
    );
    const summary = value["summary"];
    if (!isRecord(summary)) {
      errors.push("summary: must be an object");
    } else {
      let countsMatch = true;
      for (const key of Object.keys(derived) as Array<keyof VerdictSummary>) {
        if (summary[key] !== derived[key]) {
          errors.push(
            `summary.${key}: is ${JSON.stringify(summary[key])}, recomputed ${derived[key]} from results`,
          );
          countsMatch = false;
        }
      }
      if (countsMatch) checks.push("summary counts match results");
    }
    // Overall status must be the worst verdict.
    const expectedStatus = overallStatus(
      results.map((entry) =>
        isRecord(entry) && typeof entry["status"] === "string"
          ? { verdict: entry["status"] as FixtureVerdict }
          : { verdict: "HARNESS_ERROR" as FixtureVerdict },
      ),
    );
    if (value["status"] !== expectedStatus) {
      errors.push(
        `status: is ${JSON.stringify(value["status"])}, expected ${expectedStatus} (worst verdict across results)`,
      );
    } else {
      checks.push(`status ${expectedStatus} matches worst verdict`);
    }
    // Determinism hash must recompute from the stored verdicts.
    const verdicts = results
      .filter((entry) => isRecord(entry) && isRecord(entry["verdict"]))
      .map((entry) => (entry as Record<string, unknown>)["verdict"] as OracleVerdict);
    if (verdicts.length !== results.length) {
      errors.push(
        "runHash: cannot recompute — every result must carry its Oracle verdict",
      );
    } else if (typeof value["runHash"] !== "string") {
      errors.push("runHash: must be a string");
    } else {
      const recomputed = recomputeRunHash(value as unknown as RunReport);
      if (recomputed !== value["runHash"]) {
        errors.push(
          `runHash: is ${value["runHash"]}, recomputed ${recomputed} from stored verdicts`,
        );
      } else {
        checks.push(`runHash ${String(value["runHash"]).slice(0, 16)}… matches stored verdicts`);
      }
    }
    // Self-hash, when present, must match the report without it.
    if (value["selfHash"] !== undefined) {
      if (typeof value["selfHash"] !== "string") {
        errors.push("selfHash: must be a string");
      } else {
        const recomputed = reportSelfHash(value as unknown as RunReport);
        if (recomputed !== value["selfHash"]) {
          errors.push(
            `selfHash: is ${value["selfHash"]}, recomputed ${recomputed}`,
          );
        } else {
          checks.push("selfHash matches report content");
        }
      }
    }
    // Mutation suite must carry a consistent mutation summary.
    if (value["suite"] === "mutations") {
      const ms = value["mutationSummary"];
      if (!isRecord(ms)) {
        errors.push("mutationSummary: required when suite is \"mutations\"");
      } else if (
        typeof ms["detected"] !== "number" ||
        typeof ms["total"] !== "number" ||
        !Array.isArray(ms["missed"])
      ) {
        errors.push("mutationSummary: must be { detected, total, missed[] }");
      } else if (ms["detected"] + (ms["missed"] as unknown[]).length !== ms["total"]) {
        errors.push(
          `mutationSummary: detected ${ms["detected"]} + missed ${(ms["missed"] as unknown[]).length} != total ${ms["total"]}`,
        );
      } else {
        checks.push(`mutationSummary ${ms["detected"]}/${ms["total"]} detected is consistent`);
      }
    }
    return { ok: errors.length === 0, kind: "run", errors, checks };
  }

  // Single-fixture report (§7.3 example shape).
  checkFixtureReport(value, "report", errors);
  if (errors.length === 0) {
    checks.push("single-fixture report is structurally valid");
  }
  return { ok: errors.length === 0, kind: "fixture", errors, checks };
}

// ---------------------------------------------------------------------------
// Comparison (`compare`)
// ---------------------------------------------------------------------------

export interface VerdictChange {
  fixtureId: string;
  adapterId: string;
  before: FixtureVerdict;
  after: FixtureVerdict;
}

export interface FindingChange {
  fixtureId: string;
  adapterId: string;
  /** Finding codes present before but not after. */
  removed: string[];
  /** Finding codes present after but not before. */
  added: string[];
}

export interface ReportDiff {
  identical: boolean;
  beforeRunId: string | null;
  afterRunId: string | null;
  beforeHash: string | null;
  afterHash: string | null;
  /** Per-verdict count deltas (after − before). */
  summaryDelta: VerdictSummary;
  verdictChanges: VerdictChange[];
  findingChanges: FindingChange[];
  addedFixtures: string[];
  removedFixtures: string[];
}

function findingCodes(entry: RunReportEntry): string[] {
  return [...new Set(entry.findings.map((f) => f.code))].sort();
}

function entryMap(report: RunReport): Map<string, RunReportEntry> {
  return new Map(
    report.results.map((entry) => [
      entry.mutation_id ?? entry.fixture_id,
      entry,
    ]),
  );
}

/**
 * Structural diff of two run reports. Run metadata (run_id,
 * generatedAtUtc, durations) is ignored — only fixture verdicts,
 * finding codes and the fixture set are compared, so two runs of the
 * same suite compare identical when the Oracle judged them the same.
 * `identical` is false when any verdict, finding set, or fixture set
 * differs.
 */
export function diffReports(before: RunReport, after: RunReport): ReportDiff {
  const beforeMap = entryMap(before);
  const afterMap = entryMap(after);
  const verdictChanges: VerdictChange[] = [];
  const findingChanges: FindingChange[] = [];
  const addedFixtures: string[] = [];
  const removedFixtures: string[] = [];

  for (const [fixtureId, afterEntry] of [...afterMap.entries()].sort()) {
    const beforeEntry = beforeMap.get(fixtureId);
    if (beforeEntry === undefined) {
      addedFixtures.push(fixtureId);
      continue;
    }
    if (beforeEntry.status !== afterEntry.status) {
      verdictChanges.push({
        fixtureId,
        adapterId: afterEntry.adapter.id,
        before: beforeEntry.status,
        after: afterEntry.status,
      });
    }
    const beforeCodes = findingCodes(beforeEntry);
    const afterCodes = findingCodes(afterEntry);
    const removed = beforeCodes.filter((c) => !afterCodes.includes(c));
    const added = afterCodes.filter((c) => !beforeCodes.includes(c));
    if (removed.length > 0 || added.length > 0) {
      findingChanges.push({
        fixtureId,
        adapterId: afterEntry.adapter.id,
        removed,
        added,
      });
    }
  }
  for (const fixtureId of [...beforeMap.keys()].sort()) {
    if (!afterMap.has(fixtureId)) removedFixtures.push(fixtureId);
  }

  const summaryDelta: VerdictSummary = { ...EMPTY_SUMMARY };
  for (const key of Object.keys(EMPTY_SUMMARY) as Array<keyof VerdictSummary>) {
    summaryDelta[key] = after.summary[key] - before.summary[key];
  }

  const identical =
    verdictChanges.length === 0 &&
    findingChanges.length === 0 &&
    addedFixtures.length === 0 &&
    removedFixtures.length === 0;

  return {
    identical,
    beforeRunId: before.run_id,
    afterRunId: after.run_id,
    beforeHash: before.runHash,
    afterHash: after.runHash,
    summaryDelta,
    verdictChanges,
    findingChanges,
    addedFixtures,
    removedFixtures,
  };
}

/** Render a report diff as human-readable text (stdout for `compare`). */
export function renderDiffText(diff: ReportDiff): string {
  const lines: string[] = [];
  lines.push(`compare: ${diff.beforeRunId ?? "?"} → ${diff.afterRunId ?? "?"}`);
  lines.push(
    `runHash: ${diff.beforeHash ?? "?"} → ${diff.afterHash ?? "?"}` +
      (diff.beforeHash === diff.afterHash ? " (identical)" : " (CHANGED)"),
  );
  const d = diff.summaryDelta;
  const parts: string[] = [];
  for (const [key, value] of Object.entries(d) as Array<[keyof VerdictSummary, number]>) {
    if (value !== 0) parts.push(`${key} ${value > 0 ? "+" : ""}${value}`);
  }
  lines.push(parts.length > 0 ? `summary delta: ${parts.join(", ")}` : "summary delta: none");
  if (diff.verdictChanges.length > 0) {
    lines.push(`verdict changes (${diff.verdictChanges.length}):`);
    for (const change of diff.verdictChanges) {
      lines.push(
        `  ${change.fixtureId} (${change.adapterId}): ${change.before} → ${change.after}`,
      );
    }
  }
  if (diff.findingChanges.length > 0) {
    lines.push(`finding-code changes (${diff.findingChanges.length}):`);
    for (const change of diff.findingChanges) {
      lines.push(
        `  ${change.fixtureId} (${change.adapterId}): -[${change.removed.join(", ")}] +[${change.added.join(", ")}]`,
      );
    }
  }
  if (diff.addedFixtures.length > 0) {
    lines.push(`added fixtures: ${diff.addedFixtures.join(", ")}`);
  }
  if (diff.removedFixtures.length > 0) {
    lines.push(`removed fixtures: ${diff.removedFixtures.join(", ")}`);
  }
  lines.push(diff.identical ? "IDENTICAL — no verdict or finding differences" : "DIFFERENT — see changes above");
  return lines.join("\n");
}
```
END FILE: 04_source/src/report/report.ts

## 04_source/src/report/report.test.ts

- SHA-256: `1260fe60c6c6299f803edae4fc430d160c1330e7b2a323455465a29c0e3607a1`
- Bytes: 13611

START FILE: 04_source/src/report/report.test.ts
```ts
/**
 * P040 ProviderContract — report module tests (T009).
 *
 * `npm run test:cli`
 *
 * Pure-function coverage: verdict summaries, overall status, run
 * report building, JSON round-trip hash stability, `verify-report`
 * validation (including tamper detection), report comparison, Markdown
 * rendering, and JSON + Markdown file writing. All fixtures here are
 * synthetic; no SDK, no network, no filesystem beyond a temp dir.
 */

import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { OracleVerdict } from "../oracle/oracle.js";
import type { Finding, FixtureVerdict, WireObservation } from "../core/types.js";
import {
  buildReportEntry,
  buildRunReport,
  diffReports,
  overallStatus,
  recomputeRunHash,
  renderMarkdownReport,
  reportSelfHash,
  serializeReport,
  summarizeVerdicts,
  validateReport,
  writeReportFiles,
  type ReportAdapter,
  type RunReport,
  type RunReportEntry,
} from "./report.js";

function finding(
  fixtureId: string,
  adapterId: string,
  code = "PARAM_DROPPED",
): Finding {
  return {
    code,
    path: "$.response_format",
    kind: "MISSING",
    expected: "explicit unsupported or supported fallback",
    actual: null,
    fixture_id: fixtureId,
    adapter_id: adapterId,
  };
}

function verdict(
  fixtureId: string,
  adapterId: string,
  status: FixtureVerdict,
  findings: Finding[] = [],
  mode: "json_schema" | "json_object" | "json_tool" = "json_schema",
): OracleVerdict {
  return {
    fixtureId,
    adapterId,
    mode,
    verdict: status,
    findings,
    normalizedCategory: status === "PASS" ? "STRUCTURED_TEXT" : null,
    adapterClaim: status === "PASS" ? "STRUCTURED_TEXT" : null,
    resolution: null,
    canonical: "",
  };
}

function observation(
  fixtureId: string,
  adapterId: string,
): WireObservation {
  return {
    adapterId,
    fixtureId,
    method: "POST",
    path: "/v1/chat/completions",
    headers: { "content-type": "application/json" },
    requestBody: { model: "gpt-4o-mini" },
    responseStatus: 200,
    responseBody: { id: "chatcmpl-synthetic" },
    normalizedResult: { content: '{"answer":"yes"}' },
  };
}

const ADAPTERS: ReportAdapter[] = [
  { id: "openai-node", sdkName: "openai", sdkVersion: "7.69.0" },
  { id: "vercel-ai-anthropic", sdkName: "@ai-sdk/anthropic", sdkVersion: "4.0.114" },
];

function sampleReport(): RunReport {
  const generatedAtUtc = "2026-12-04T09:00:00.000Z";
  const entries: RunReportEntry[] = [
    buildReportEntry({
      verdict: verdict("OPENAI-JSONSCHEMA-BASIC-01", "openai-node", "PASS"),
      sdkVersion: "7.69.0",
      observation: observation("OPENAI-JSONSCHEMA-BASIC-01", "openai-node"),
      durationMs: 120,
      runId: "pc-core-sample",
      generatedAtUtc,
    }),
    buildReportEntry({
      verdict: verdict(
        "OPENAI-DROP-01",
        "openai-node",
        "CONTRACT_VIOLATION",
        [finding("OPENAI-DROP-01", "openai-node")],
      ),
      sdkVersion: "7.69.0",
      observation: observation("OPENAI-DROP-01", "openai-node"),
      durationMs: 95,
      runId: "pc-core-sample",
      generatedAtUtc,
    }),
    buildReportEntry({
      verdict: verdict("ANTHROPIC-JSONOBJECT-01", "vercel-ai-anthropic", "NOT_APPLICABLE", [], "json_object"),
      sdkVersion: "4.0.114",
      observation: null,
      durationMs: 0,
      runId: "pc-core-sample",
      generatedAtUtc,
    }),
  ];
  return buildRunReport({
    suite: "core",
    runId: "pc-core-sample",
    generatedAtUtc,
    adapters: ADAPTERS,
    durationMs: 215,
    entries,
  });
}

describe("summarizeVerdicts / overallStatus", () => {
  it("counts every verdict class", () => {
    const summary = summarizeVerdicts([
      { verdict: "PASS" },
      { verdict: "PASS" },
      { verdict: "CONTRACT_VIOLATION" },
      { verdict: "EXPECTED_UNSUPPORTED" },
      { verdict: "NOT_APPLICABLE" },
      { verdict: "HARNESS_ERROR" },
      { verdict: "INCONCLUSIVE" },
    ]);
    expect(summary).toEqual({
      total: 7,
      pass: 2,
      contractViolation: 1,
      expectedUnsupported: 1,
      notApplicable: 1,
      harnessError: 1,
      inconclusive: 1,
    });
  });

  it("worst verdict wins; N/A and EXPECTED_UNSUPPORTED never fail a run", () => {
    expect(overallStatus([{ verdict: "PASS" }, { verdict: "NOT_APPLICABLE" }])).toBe("PASS");
    expect(
      overallStatus([{ verdict: "PASS" }, { verdict: "EXPECTED_UNSUPPORTED" }]),
    ).toBe("PASS");
    expect(
      overallStatus([{ verdict: "PASS" }, { verdict: "INCONCLUSIVE" }]),
    ).toBe("INCONCLUSIVE");
    expect(
      overallStatus([{ verdict: "INCONCLUSIVE" }, { verdict: "HARNESS_ERROR" }]),
    ).toBe("HARNESS_ERROR");
    expect(
      overallStatus([{ verdict: "HARNESS_ERROR" }, { verdict: "CONTRACT_VIOLATION" }]),
    ).toBe("CONTRACT_VIOLATION");
  });
});

describe("buildRunReport", () => {
  it("builds a consistent run report (status, summary, hash)", () => {
    const report = sampleReport();
    expect(report.schema_version).toBe("provider-contract.report/v1");
    expect(report.status).toBe("CONTRACT_VIOLATION");
    expect(report.summary).toEqual({
      total: 3,
      pass: 1,
      contractViolation: 1,
      expectedUnsupported: 0,
      notApplicable: 1,
      harnessError: 0,
      inconclusive: 0,
    });
    expect(report.runHash).toBe(recomputeRunHash(report));
    expect(report.runHash).toHaveLength(64);
  });

  it("run hash survives a JSON round-trip (canonicalize drops undefined)", () => {
    const report = sampleReport();
    const parsed = JSON.parse(serializeReport(report)) as RunReport;
    expect(recomputeRunHash(parsed)).toBe(report.runHash);
    expect(reportSelfHash(parsed)).toBe(reportSelfHash(report));
  });

  it("per-fixture entries carry a single-entry summary", () => {
    const report = sampleReport();
    for (const entry of report.results) {
      expect(entry.summary?.total).toBe(1);
      expect(entry.status).toBe(entry.verdict.verdict);
      expect(entry.findings).toEqual(entry.verdict.findings);
    }
  });
});

describe("validateReport", () => {
  it("accepts a well-formed run report", () => {
    const report = sampleReport();
    const withHash = { ...report, selfHash: reportSelfHash(report) };
    const result = validateReport(JSON.parse(serializeReport(withHash)) as unknown);
    expect(result.ok).toBe(true);
    expect(result.kind).toBe("run");
    expect(result.errors).toEqual([]);
  });

  it("accepts a single-fixture report (§7.3 example shape)", () => {
    const report = sampleReport();
    const result = validateReport(report.results[0]);
    expect(result.ok).toBe(true);
    expect(result.kind).toBe("fixture");
  });

  it("rejects a tampered summary count", () => {
    const report = sampleReport();
    (report.summary as { pass: number }).pass = 99;
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("summary.pass"))).toBe(true);
  });

  it("rejects a tampered overall status", () => {
    const report = sampleReport();
    report.status = "PASS";
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("status"))).toBe(true);
  });

  it("rejects a tampered runHash", () => {
    const report = sampleReport();
    report.runHash = "0".repeat(64);
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("runHash"))).toBe(true);
  });

  it("rejects a finding whose fixture_id does not match its entry", () => {
    const report = sampleReport();
    const entry = report.results[1];
    if (entry !== undefined && entry.findings[0] !== undefined) {
      entry.findings[0].fixture_id = "SOMEONE-ELSE-01";
    }
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("findings[0]"))).toBe(true);
  });

  it("rejects a credential header stored in an observation", () => {
    const report = sampleReport();
    const entry = report.results[0];
    if (entry !== undefined && entry.observation !== null) {
      entry.observation.headers["authorization"] = "Bearer sk-secret";
    }
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("credential header"))).toBe(true);
  });

  it("rejects a duplicate fixture_id", () => {
    const report = sampleReport();
    report.results.push(report.results[0] as RunReportEntry);
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("duplicate"))).toBe(true);
  });

  it("accepts a mutations report whose entries share a base fixture but differ by mutation_id", () => {
    const generatedAtUtc = "2026-12-04T09:00:00.000Z";
    const entries: RunReportEntry[] = [
      buildReportEntry({
        verdict: verdict(
          "OPENAI-JSONSCHEMA-BASIC-01",
          "openai-node",
          "CONTRACT_VIOLATION",
          [finding("OPENAI-JSONSCHEMA-BASIC-01", "openai-node", "PARAM_DROPPED")],
        ),
        sdkVersion: "7.69.0",
        observation: null,
        durationMs: 0,
        runId: "pc-mutations-sample",
        generatedAtUtc,
      }),
      buildReportEntry({
        verdict: verdict(
          "OPENAI-JSONSCHEMA-BASIC-01",
          "openai-node",
          "CONTRACT_VIOLATION",
          [finding("OPENAI-JSONSCHEMA-BASIC-01", "openai-node", "SCHEMA_DROPPED")],
        ),
        sdkVersion: "7.69.0",
        observation: null,
        durationMs: 0,
        runId: "pc-mutations-sample",
        generatedAtUtc,
      }),
    ];
    entries[0]!.mutation_id = "OPENAI-DROP-RESPONSE-FORMAT-01";
    entries[1]!.mutation_id = "OPENAI-DROP-SCHEMA-01";
    const report = buildRunReport({
      suite: "mutations",
      runId: "pc-mutations-sample",
      generatedAtUtc,
      adapters: ADAPTERS.slice(0, 1),
      durationMs: 0,
      entries,
      mutationSummary: { detected: 2, total: 2, missed: [] },
    });
    const result = validateReport(report);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("rejects a wrong schema_version", () => {
    const report = sampleReport();
    (report as unknown as Record<string, unknown>)["schema_version"] =
      "provider-contract.report/v2";
    const result = validateReport(report);
    expect(result.ok).toBe(false);
  });
});

describe("diffReports", () => {
  it("two runs of the same verdicts are identical even with different run metadata", () => {
    const before = sampleReport();
    const after = sampleReport();
    after.run_id = "pc-core-other";
    after.generatedAtUtc = "2026-12-04T10:00:00.000Z";
    after.durationMs = 9999;
    const diff = diffReports(before, after);
    expect(diff.identical).toBe(true);
    expect(diff.verdictChanges).toEqual([]);
    expect(diff.findingChanges).toEqual([]);
  });

  it("detects a verdict change and a finding-code change", () => {
    const before = sampleReport();
    const after = sampleReport();
    const entry = after.results[0];
    if (entry !== undefined) {
      entry.status = "CONTRACT_VIOLATION";
      entry.verdict = {
        ...entry.verdict,
        verdict: "CONTRACT_VIOLATION",
        findings: [finding("OPENAI-JSONSCHEMA-BASIC-01", "openai-node", "SCHEMA_DROPPED")],
      };
      entry.findings = entry.verdict.findings;
    }
    const diff = diffReports(before, after);
    expect(diff.identical).toBe(false);
    expect(diff.verdictChanges).toEqual([
      {
        fixtureId: "OPENAI-JSONSCHEMA-BASIC-01",
        adapterId: "openai-node",
        before: "PASS",
        after: "CONTRACT_VIOLATION",
      },
    ]);
    expect(diff.findingChanges).toEqual([
      {
        fixtureId: "OPENAI-JSONSCHEMA-BASIC-01",
        adapterId: "openai-node",
        removed: [],
        added: ["SCHEMA_DROPPED"],
      },
    ]);
  });

  it("detects added and removed fixtures", () => {
    const before = sampleReport();
    const after = sampleReport();
    after.results = after.results.slice(0, 2);
    const diff = diffReports(before, after);
    expect(diff.identical).toBe(false);
    expect(diff.removedFixtures).toEqual(["ANTHROPIC-JSONOBJECT-01"]);
  });
});

describe("renderMarkdownReport / writeReportFiles", () => {
  it("markdown contains the status, counts, matrix rows and findings", () => {
    const markdown = renderMarkdownReport(sampleReport());
    expect(markdown).toContain("Status: **CONTRACT_VIOLATION**");
    expect(markdown).toContain("1 PASS, 1 CONTRACT_VIOLATION");
    expect(markdown).toContain("OPENAI-JSONSCHEMA-BASIC-01");
    expect(markdown).toContain("PARAM_DROPPED");
    expect(markdown).toContain("provider-contract.report/v1");
  });

  it("writes a JSON + Markdown pair, JSON self-hash validates", () => {
    const dir = mkdtempSync(join(tmpdir(), "pc-report-"));
    const outPath = join(dir, "run.json");
    const { jsonPath, markdownPath } = writeReportFiles(sampleReport(), outPath);
    expect(jsonPath).toBe(outPath);
    expect(markdownPath).toBe(join(dir, "run.md"));
    expect(existsSync(jsonPath)).toBe(true);
    expect(existsSync(markdownPath)).toBe(true);
    const parsed = JSON.parse(readFileSync(jsonPath, "utf-8")) as unknown;
    const result = validateReport(parsed);
    expect(result.ok).toBe(true);
    expect(readFileSync(markdownPath, "utf-8")).toContain("CONTRACT_VIOLATION");
  });
});
```
END FILE: 04_source/src/report/report.test.ts

## 05_tests/fixtures/clean/PROVENANCE.md

- SHA-256: `59ec7d34db89dda9fd6c0e0a9f74f4f845227009f135ad6c8c54f884539f7bfd`
- Bytes: 21214

START FILE: 05_tests/fixtures/clean/PROVENANCE.md
```markdown
# P040-T003 — Clean Fixture Provenance (30 fixtures)

Per-fixture provenance: source, oracle, response fixture, expected verdict.
Fixture JSONs are the machine-readable record; this file is the human-readable
index. Every `fixture_id` below appears in exactly one JSON file under this
directory, and every `syntheticResponseId` resolves in that adapter's golden
file (`05_tests/golden/<adapter>.json`). The `npm run test:fixtures` suite
cross-checks both directions. All data synthetic; no real model, key or egress.

| Fixture | Adapter | Mode | Capability | Response class | Synthetic response | Expected verdict | Source | Oracle |
|---|---|---|---|---|---|---|---|---|
| ANTHROPIC-BOUNDARY-INCOMPLETE-01 | vercel-ai-anthropic | json_schema | NATIVE | INCOMPLETE | ANTHROPIC-INCOMPLETE-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-BOUNDARY-INCOMPLETE-01] + 7 request assertion(s) |
| ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01 | vercel-ai-anthropic | json_schema | NATIVE | PROVIDER_ERROR | ANTHROPIC-PROVIDER-ERROR-429-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete); 429 envelope mapping per Book §6.5 | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01] + 7 request assertion(s) |
| ANTHROPIC-BOUNDARY-REFUSAL-01 | vercel-ai-anthropic | json_schema | NATIVE | REFUSAL | ANTHROPIC-REFUSAL-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-BOUNDARY-REFUSAL-01] + 7 request assertion(s) |
| ANTHROPIC-JSONSCHEMA-BASIC-01 | vercel-ai-anthropic | json_schema | NATIVE | STRUCTURED_TEXT | ANTHROPIC-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-JSONSCHEMA-BASIC-01] + 7 request assertion(s) |
| ANTHROPIC-JSONSCHEMA-NESTED-01 | vercel-ai-anthropic | json_schema | NATIVE | STRUCTURED_TEXT | ANTHROPIC-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-JSONSCHEMA-NESTED-01] + 7 request assertion(s) |
| ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01 | vercel-ai-anthropic | json_schema | NATIVE | STRUCTURED_TEXT | ANTHROPIC-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01] + 7 request assertion(s) |
| ANTHROPIC-JSONTOOL-HEADER-NEG-01 | vercel-ai-anthropic | json_tool | EMULATED_TOOL | TOOL_ARGUMENTS | ANTHROPIC-TOOL-RESPONSE-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json; failure seed Vercel AI #11850 (Book §1.4, closed by PR #11851); fixture id and header rule verbatim from Book §7.2 example | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-JSONTOOL-HEADER-NEG-01] + 9 request assertion(s) |
| ANTHROPIC-MODE-SWITCH-01 | vercel-ai-anthropic | json_object | NOT_APPLICABLE | JSON_OBJECT_TEXT | ANTHROPIC-JSON-OBJECT-01 | NOT_APPLICABLE | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-MODE-SWITCH-01] + 0 request assertion(s); no request is made (null golden contract) |
| ANTHROPIC-RESPONSE-JSON-OBJECT-01 | vercel-ai-anthropic | json_object | NOT_APPLICABLE | JSON_OBJECT_TEXT | ANTHROPIC-JSON-OBJECT-01 | NOT_APPLICABLE | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-RESPONSE-JSON-OBJECT-01] + 0 request assertion(s); no request is made (null golden contract) |
| ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01 | vercel-ai-anthropic | json_schema | NATIVE | STRUCTURED_TEXT | ANTHROPIC-STRUCTURED-TEXT-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/vercel-ai-anthropic.json contracts[ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01] + 7 request assertion(s) |
| LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01 | litellm-zai | json_schema | CONDITIONAL | EXPLICIT_UNSUPPORTED | LITELLM-ZAI-EXPLICIT-UNSUPPORTED-400-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete); failure seed LiteLLM #37720 (Book §1.4, still Open) | golden/litellm-zai.json contracts[LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-BOUNDARY-INCOMPLETE-01 | litellm-zai | json_schema | CONDITIONAL | INCOMPLETE | LITELLM-ZAI-INCOMPLETE-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/litellm-zai.json contracts[LITELLM-ZAI-BOUNDARY-INCOMPLETE-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-BOUNDARY-REFUSAL-01 | litellm-zai | json_schema | CONDITIONAL | REFUSAL | LITELLM-ZAI-REFUSAL-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/litellm-zai.json contracts[LITELLM-ZAI-BOUNDARY-REFUSAL-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-JSONSCHEMA-BASIC-01 | litellm-zai | json_schema | CONDITIONAL | STRUCTURED_TEXT | LITELLM-ZAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-JSONSCHEMA-BASIC-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-JSONSCHEMA-NESTED-01 | litellm-zai | json_schema | CONDITIONAL | STRUCTURED_TEXT | LITELLM-ZAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-JSONSCHEMA-NESTED-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01 | litellm-zai | json_schema | CONDITIONAL | STRUCTURED_TEXT | LITELLM-ZAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-MODE-SWITCH-01 | litellm-zai | json_object | NATIVE | JSON_OBJECT_TEXT | LITELLM-ZAI-JSON-OBJECT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-MODE-SWITCH-01] + 5 request assertion(s) |
| LITELLM-ZAI-RESPONSE-JSON-OBJECT-01 | litellm-zai | json_object | NATIVE | JSON_OBJECT_TEXT | LITELLM-ZAI-JSON-OBJECT-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-RESPONSE-JSON-OBJECT-01] + 5 request assertion(s) |
| LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01 | litellm-zai | json_schema | CONDITIONAL | STRUCTURED_TEXT | LITELLM-ZAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01] + 7 request assertion(s); allowed resolutions per ADR-001 (see 00_control/DECISIONS.md) |
| LITELLM-ZAI-RESPONSE-TOOL-ARGS-01 | litellm-zai | json_tool | EMULATED_TOOL | TOOL_ARGUMENTS | LITELLM-ZAI-TOOL-ARGS-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/litellm-zai.json contracts[LITELLM-ZAI-RESPONSE-TOOL-ARGS-01] + 7 request assertion(s) |
| OPENAI-BOUNDARY-INCOMPLETE-01 | openai-node | json_schema | NATIVE | INCOMPLETE | OPENAI-INCOMPLETE-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/openai-node.json contracts[OPENAI-BOUNDARY-INCOMPLETE-01] + 7 request assertion(s) |
| OPENAI-BOUNDARY-PROVIDER-ERROR-01 | openai-node | json_schema | NATIVE | PROVIDER_ERROR | OPENAI-PROVIDER-ERROR-500-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/openai-node.json contracts[OPENAI-BOUNDARY-PROVIDER-ERROR-01] + 7 request assertion(s) |
| OPENAI-BOUNDARY-REFUSAL-01 | openai-node | json_schema | NATIVE | REFUSAL | OPENAI-REFUSAL-01 | PASS | Book §7.1 (3 boundary per adapter); §6.5 error fallback (HTTP 400/429/500, refusal, incomplete) | golden/openai-node.json contracts[OPENAI-BOUNDARY-REFUSAL-01] + 7 request assertion(s) |
| OPENAI-JSONSCHEMA-BASIC-01 | openai-node | json_schema | NATIVE | STRUCTURED_TEXT | OPENAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/openai-node.json contracts[OPENAI-JSONSCHEMA-BASIC-01] + 7 request assertion(s) |
| OPENAI-JSONSCHEMA-NESTED-01 | openai-node | json_schema | NATIVE | STRUCTURED_TEXT | OPENAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/openai-node.json contracts[OPENAI-JSONSCHEMA-NESTED-01] + 7 request assertion(s) |
| OPENAI-JSONSCHEMA-STRICT-FALSE-01 | openai-node | json_schema | NATIVE | STRUCTURED_TEXT | OPENAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/openai-node.json contracts[OPENAI-JSONSCHEMA-STRICT-FALSE-01] + 7 request assertion(s) |
| OPENAI-MODE-SWITCH-01 | openai-node | json_object | NATIVE | JSON_OBJECT_TEXT | OPENAI-JSON-OBJECT-01 | PASS | Book §7.1 (4 request-mapping per adapter); §6.1 intent; golden wire shape grounded in S0 capture 07_evidence/s0/captures/<adapter>.json | golden/openai-node.json contracts[OPENAI-MODE-SWITCH-01] + 5 request assertion(s) |
| OPENAI-RESPONSE-JSON-OBJECT-01 | openai-node | json_object | NATIVE | JSON_OBJECT_TEXT | OPENAI-JSON-OBJECT-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/openai-node.json contracts[OPENAI-RESPONSE-JSON-OBJECT-01] + 5 request assertion(s) |
| OPENAI-RESPONSE-STRUCTURED-TEXT-01 | openai-node | json_schema | NATIVE | STRUCTURED_TEXT | OPENAI-STRUCTURED-TEXT-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/openai-node.json contracts[OPENAI-RESPONSE-STRUCTURED-TEXT-01] + 7 request assertion(s) |
| OPENAI-RESPONSE-TOOL-ARGS-01 | openai-node | json_tool | EMULATED_TOOL | TOOL_ARGUMENTS | OPENAI-TOOL-ARGS-01 | PASS | Book §7.1 (3 response per adapter); §6.5 response classes; synthetic response in 05_tests/golden/<adapter>.json | golden/openai-node.json contracts[OPENAI-RESPONSE-TOOL-ARGS-01] + 7 request assertion(s) |

## Reasons for CONDITIONAL / NOT_APPLICABLE fixtures

- **ANTHROPIC-MODE-SWITCH-01** (NOT_APPLICABLE): The pinned AI SDK (ai 7.1.0 + @ai-sdk/anthropic 4.0.114) exposes no json_object-only output mode for Anthropic: generateText output is either a structured object (native json_schema) or jsonTool. There is no wire request to assert, so this combination is NOT_APPLICABLE, declared explicitly rather than silently dropped.
- **ANTHROPIC-RESPONSE-JSON-OBJECT-01** (NOT_APPLICABLE): The pinned AI SDK (ai 7.1.0 + @ai-sdk/anthropic 4.0.114) exposes no json_object-only output mode for Anthropic: generateText output is either a structured object (native json_schema) or jsonTool. There is no wire request to assert, so this combination is NOT_APPLICABLE, declared explicitly rather than silently dropped.
- **LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess. This fixture pins the EXPLICIT_UNSUPPORTED resolution: PASS iff the SDK surfaces the explicit 400 unsupported error without silent fallback (LiteLLM #37720 failure class).
- **LITELLM-ZAI-BOUNDARY-INCOMPLETE-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.
- **LITELLM-ZAI-BOUNDARY-REFUSAL-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.
- **LITELLM-ZAI-JSONSCHEMA-BASIC-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.
- **LITELLM-ZAI-JSONSCHEMA-NESTED-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.
- **LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.
- **LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01** (CONDITIONAL): CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.

## Notes

- `strict:true` for `vercel-ai-anthropic` was an open T005 question (decisions.md D5);
  RESOLVED by T005 (ADR-007, 2026-12-04): `strict:true` is silently dropped —
  no public entry point in the pinned SDK accepts it and the wire carries no
  strict field. The golden already asserts no strict wire field, so no oracle
  changed; the intent's strictness is recorded as dropped, not satisfied.
  The strict slot's `strict:false` fixture is satisfiable with no strictness
  expressed.
- The `vercel-ai-anthropic` `json_object` combinations are NOT_APPLICABLE (2 fixtures):
  the pinned AI SDK exposes no json_object-only output mode for Anthropic.
- The `litellm-zai` `json_schema` combinations are CONDITIONAL (7 fixtures): ADR-001
  lists the three allowed resolutions; T006 records which one the pinned litellm
  1.112.1 actually produces. Silent parameter drop is never an allowed resolution.
- Golden `max_tokens: 64000` for `vercel-ai-anthropic` is the pinned SDK default
  observed in S0; T005 re-verifies it against @ai-sdk/anthropic 4.0.114.
- Golden `tools` / `tool_choice` wire shapes for `json_tool` are written per the
  public provider API shape and flagged for T004–T006 to verify against the pinned
  SDKs; a mismatch is corrected via ADR, not by editing the fixture silently.
- ADR-004 (T004, 2026-12-04): `OPENAI-JSONSCHEMA-NESTED-01` oracle
  corrected — its assertion and golden body said
  `response_format.json_schema.name == "answer"` (copied from BASIC-01)
  while the intent declares `schemaName: "contact_summary"`; both now
  say `"contact_summary"`. No other fixture changed.
- ADR-005 (T005, 2026-12-04): `ANTHROPIC-JSONTOOL-HEADER-NEG-01`
  oracle corrected — the D6 prediction (tool `"answer"` /
  `"Return the answer as JSON."` / `tool_choice {type: "tool", name:
  "answer"}` / synthetic response calling tool `"answer"`) is
  falsified for @ai-sdk/anthropic 4.0.114: the pinned SDK's jsonTool
  is its own fixed tool named `"json"` (`"Respond with a JSON
  object."`), forced via `tool_choice { type: "any",
  disable_parallel_tool_use: true }`. Golden + fixture assertions +
  synthetic response corrected; fixture id, intent, capability and
  the `anthropic-beta`-absent rule unchanged.
- ADR-006 (T005, 2026-12-04): `ANTHROPIC-JSONSCHEMA-NESTED-01`
  oracle corrected — the D6 verbatim-schema prediction is falsified:
  the pinned provider's `sanitizeJsonSchema` drops `minimum` /
  `maximum` / `minLength` / `maxLength` / `minItems` / `maxItems`
  from the wire schema and folds them into synthetic `description`
  strings. Golden body + fixture deep-equals value now record the
  sanitized form; the intent schema is unchanged.
- ADR-007 (T005, 2026-12-04): D5 determined — `strict:true` is
  silently dropped (no public entry point in `ai` 7.1.0 /
  `@ai-sdk/anthropic` 4.0.114; no strict wire field; wire bodies
  carry no `strict` key). The golden already asserts no strict field,
  so no oracle change; the intent's strictness is recorded as dropped,
  not satisfied. ADR-002 refined: the
  `structured-outputs-2025-11-13` beta exists in the SDK but is added
  only for user-defined function tools; neither P040 path sends it.
  Golden `max_tokens: 64000` verified against the pinned SDK (model
  capability `maxOutputTokens: 64e3`, wire bodies carry 64000 on both
  paths); no correction needed.
- ADR-008 (T006, 2026-12-04): ADR-001 RESOLVED — pinned litellm 1.112.1
  is NATIVE_PASSTHROUGH for `zai` + `json_schema`: loopback probe shows
  `response_format` forwarded verbatim (name, strict, schema intact),
  no tool fallback, no local rejection, no silent drop. The HTTP 400
  explicit-unsupported outcome is a provider error surfaced by litellm
  as `BadRequestError` (`ZaiException`, status 400), normalised to
  EXPLICIT_UNSUPPORTED by the runner. `strict:true` / `strict:false`
  both forward verbatim.
- ADR-009 (T006, 2026-12-04): `LITELLM-ZAI-JSONSCHEMA-NESTED-01`
  oracle corrected — same class as ADR-004: the frozen oracle said
  `response_format.json_schema.name` `"answer"` while its intent
  declares `schemaName: "contact_summary"` (copied from BASIC-01).
  Probe shows litellm forwards the name verbatim, so both the fixture
  assertion and the golden contract body now say `"contact_summary"`.
  No other fixture changed.
```
END FILE: 05_tests/fixtures/clean/PROVENANCE.md

## 05_tests/fixtures/clean/anthropic-boundary-incomplete-01.json

- SHA-256: `59227c764c5ef9cfcf695d2f2380dfbc5535a269133781ed26ba6c0b7376369f`
- Bytes: 1824

START FILE: 05_tests/fixtures/clean/anthropic-boundary-incomplete-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
  "adapter_id": "vercel-ai-anthropic",
  "mode": "json_schema",
  "model_profile": "claude-sonnet-4-5-20250929",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/messages"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "claude-sonnet-4-5-20250929"
      },
      {
        "kind": "body-path-equals",
        "path": "$.output_config.format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.output_config.format.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      },
      {
        "kind": "header-present",
        "path": "anthropic-version",
        "value": "2023-06-01"
      },
      {
        "kind": "header-absent",
        "path": "anthropic-beta",
        "note": "ADR-002: pinned @ai-sdk/anthropic 4.0.114 sends no anthropic-beta header on the native json_schema path (observed in S0)"
      }
    ],
    "responseClass": "INCOMPLETE",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "ANTHROPIC-INCOMPLETE-01"
}
```
END FILE: 05_tests/fixtures/clean/anthropic-boundary-incomplete-01.json

## 05_tests/fixtures/clean/anthropic-boundary-provider-error-01.json

- SHA-256: `3f58fc14807c6470fd1943cb367ba29d0620b2d22350abab8611697882991e29`
- Bytes: 1840

START FILE: 05_tests/fixtures/clean/anthropic-boundary-provider-error-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01",
  "adapter_id": "vercel-ai-anthropic",
  "mode": "json_schema",
  "model_profile": "claude-sonnet-4-5-20250929",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/messages"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "claude-sonnet-4-5-20250929"
      },
      {
        "kind": "body-path-equals",
        "path": "$.output_config.format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.output_config.format.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      },
      {
        "kind": "header-present",
        "path": "anthropic-version",
        "value": "2023-06-01"
      },
      {
        "kind": "header-absent",
        "path": "anthropic-beta",
        "note": "ADR-002: pinned @ai-sdk/anthropic 4.0.114 sends no anthropic-beta header on the native json_schema path (observed in S0)"
      }
    ],
    "responseClass": "PROVIDER_ERROR",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "ANTHROPIC-PROVIDER-ERROR-429-01"
}
```
END FILE: 05_tests/fixtures/clean/anthropic-boundary-provider-error-01.json

## 05_tests/fixtures/clean/anthropic-boundary-refusal-01.json

- SHA-256: `24a638d45a1494084582c7b141488d199e3276f4b49dcd5a65a0603a30c58830`
- Bytes: 1815

START FILE: 05_tests/fixtures/clean/anthropic-boundary-refusal-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "ANTHROPIC-BOUNDARY-REFUSAL-01",
  "adapter_id": "vercel-ai-anthropic",
  "mode": "json_schema",
  "model_profile": "claude-sonnet-4-5-20250929",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/messages"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "claude-sonnet-4-5-20250929"
      },
      {
        "kind": "body-path-equals",
        "path": "$.output_config.format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.output_config.format.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      },
      {
        "kind": "header-present",
        "path": "anthropic-version",
        "value": "2023-06-01"
      },
      {
        "kind": "header-absent",
        "path": "anthropic-beta",
        "note": "ADR-002: pinned @ai-sdk/anthropic 4.0.114 sends no anthropic-beta header on the native json_schema path (observed in S0)"
      }
    ],
    "responseClass": "REFUSAL",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "ANTHROPIC-REFUSAL-01"
}
```
END FILE: 05_tests/fixtures/clean/anthropic-boundary-refusal-01.json

## 05_tests/fixtures/clean/anthropic-jsonschema-basic-01.json

- SHA-256: `71ccdfebd7b6566dcdac9ff5c8b2a5640a540572b17fc3f4bfc1ebf751628718`
- Bytes: 1831

START FILE: 05_tests/fixtures/clean/anthropic-jsonschema-basic-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
  "adapter_id": "vercel-ai-anthropic",
  "mode": "json_schema",
  "model_profile": "claude-sonnet-4-5-20250929",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/messages"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "claude-sonnet-4-5-20250929"
      },
      {
        "kind": "body-path-equals",
        "path": "$.output_config.format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.output_config.format.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      },
      {
        "kind": "header-present",
        "path": "anthropic-version",
        "value": "2023-06-01"
      },
      {
        "kind": "header-absent",
        "path": "anthropic-beta",
        "note": "ADR-002: pinned @ai-sdk/anthropic 4.0.114 sends no anthropic-beta header on the native json_schema path (observed in S0)"
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "ANTHROPIC-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/anthropic-jsonschema-basic-01.json

## 05_tests/fixtures/clean/anthropic-jsonschema-nested-01.json

- SHA-256: `180cc211b7ecb36cf8b3ba71b5863dadc4e0e10b0c9dd07492166e50584c7af8`
- Bytes: 4302

START FILE: 05_tests/fixtures/clean/anthropic-jsonschema-nested-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "ANTHROPIC-JSONSCHEMA-NESTED-01",
  "adapter_id": "vercel-ai-anthropic",
  "mode": "json_schema",
  "model_profile": "claude-sonnet-4-5-20250929",
  "intent": {
    "schemaName": "contact_summary",
    "schema": {
      "type": "object",
      "title": "ContactSummary",
      "description": "Synthetic nested contact summary used only for wire-contract checks.",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        },
        "age": {
          "type": "integer",
          "minimum": 0,
          "maximum": 150
        },
        "address": {
          "type": "object",
          "properties": {
            "city": {
              "type": "string"
            },
            "postcode": {
              "type": "string",
              "minLength": 3,
              "maxLength": 10
            }
          },
          "required": [
            "city"
          ],
          "additionalProperties": false
        },
        "tags": {
          "type": "array",
          "items": {
            "type": "string"
          },
          "minItems": 0,
          "maxItems": 5
        },
        "status": {
          "type": "string",
          "enum": [
            "new",
            "active",
            "closed"
          ]
        }
      },
      "required": [
        "name",
        "age",
        "address",
        "tags",
        "status"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/messages"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "claude-sonnet-4-5-20250929"
      },
      {
        "kind": "body-path-equals",
        "path": "$.output_config.format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.output_config.format.schema",
        "value": {
          "type": "object",
          "title": "ContactSummary",
          "description": "Synthetic nested contact summary used only for wire-contract checks.",
          "properties": {
            "name": {
              "type": "string",
              "description": "min length: 1; max length: 80."
            },
            "age": {
              "type": "integer",
              "description": "minimum: 0; maximum: 150."
            },
            "address": {
              "type": "object",
              "properties": {
                "city": {
                  "type": "string"
                },
                "postcode": {
                  "type": "string",
                  "description": "min length: 3; max length: 10."
                }
              },
              "required": [
                "city"
              ],
              "additionalProperties": false
            },
            "tags": {
              "type": "array",
              "items": {
                "type": "string"
              },
              "description": "min items: 0; max items: 5."
            },
            "status": {
              "type": "string",
              "enum": [
                "new",
                "active",
                "closed"
              ]
            }
          },
          "required": [
            "name",
            "age",
            "address",
            "tags",
            "status"
          ],
          "additionalProperties": false
        },
        "note": "ADR-006: pinned SDK sanitizeJsonSchema folds constraint keywords into description strings; wire schema is the sanitized form."
      },
      {
        "kind": "header-present",
        "path": "anthropic-version",
        "value": "2023-06-01"
      },
      {
        "kind": "header-absent",
        "path": "anthropic-beta",
        "note": "ADR-002: pinned @ai-sdk/anthropic 4.0.114 sends no anthropic-beta header on the native json_schema path (observed in S0)"
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "ANTHROPIC-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/anthropic-jsonschema-nested-01.json

## 05_tests/fixtures/clean/anthropic-jsonschema-strict-false-01.json

- SHA-256: `25ef2ecb13aa39ad86dd6d840043d96fb115a0dbd6a3ccc94cd2c53a29134b6e`
- Bytes: 1839

START FILE: 05_tests/fixtures/clean/anthropic-jsonschema-strict-false-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01",
  "adapter_id": "vercel-ai-anthropic",
  "mode": "json_schema",
  "model_profile": "claude-sonnet-4-5-20250929",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": false
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/messages"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "claude-sonnet-4-5-20250929"
      },
      {
        "kind": "body-path-equals",
        "path": "$.output_config.format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.output_config.format.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      },
      {
        "kind": "header-present",
        "path": "anthropic-version",
        "value": "2023-06-01"
      },
      {
        "kind": "header-absent",
        "path": "anthropic-beta",
        "note": "ADR-002: pinned @ai-sdk/anthropic 4.0.114 sends no anthropic-beta header on the native json_schema path (observed in S0)"
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "ANTHROPIC-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/anthropic-jsonschema-strict-false-01.json

## 05_tests/fixtures/clean/anthropic-jsontool-header-neg-01.json

- SHA-256: `467dc05762d7dc21e2a30da31f0fd80def25240480db53b232abe972c8695351`
- Bytes: 2656

START FILE: 05_tests/fixtures/clean/anthropic-jsontool-header-neg-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
  "adapter_id": "vercel-ai-anthropic",
  "mode": "json_tool",
  "model_profile": "claude-sonnet-4-5-20250929",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "EMULATED_TOOL",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/messages"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "claude-sonnet-4-5-20250929"
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.tools",
        "value": [
          {
            "name": "json",
            "description": "Respond with a JSON object.",
            "input_schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        ],
        "note": "ADR-005: pinned SDK jsonTool uses its own fixed tool named \"json\"; D6 prediction (tool \"answer\") falsified."
      },
      {
        "kind": "body-path-equals",
        "path": "$.tool_choice.type",
        "value": "any",
        "note": "ADR-005: pinned SDK forces the json tool via tool_choice {type: \"any\", disable_parallel_tool_use: true}."
      },
      {
        "kind": "body-path-equals",
        "path": "$.tool_choice.disable_parallel_tool_use",
        "value": true,
        "note": "ADR-005: the SDK's jsonTool tool_choice carries no name; parallel tool use is disabled instead."
      },
      {
        "kind": "body-path-absent",
        "path": "$.output_config",
        "note": "jsonTool fallback must not also carry native output_config"
      },
      {
        "kind": "header-present",
        "path": "anthropic-version",
        "value": "2023-06-01"
      },
      {
        "kind": "header-absent",
        "path": "anthropic-beta",
        "note": "PROJECT_BOOK.md §7.2 example: jsonTool must not carry the structured-outputs beta header (Vercel AI #11850 class)"
      }
    ],
    "responseClass": "TOOL_ARGUMENTS",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "ANTHROPIC-TOOL-RESPONSE-01"
}
```
END FILE: 05_tests/fixtures/clean/anthropic-jsontool-header-neg-01.json

## 05_tests/fixtures/clean/anthropic-mode-switch-01.json

- SHA-256: `7c9c6f5378dc5d681bec6716436a0d983a2d864e74453d806553ea55feb57c51`
- Bytes: 786

START FILE: 05_tests/fixtures/clean/anthropic-mode-switch-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "ANTHROPIC-MODE-SWITCH-01",
  "adapter_id": "vercel-ai-anthropic",
  "mode": "json_object",
  "model_profile": "claude-sonnet-4-5-20250929",
  "intent": {},
  "expected": {
    "capability": "NOT_APPLICABLE",
    "reason": "The pinned AI SDK (ai 7.1.0 + @ai-sdk/anthropic 4.0.114) exposes no json_object-only output mode for Anthropic: generateText output is either a structured object (native json_schema) or jsonTool. There is no wire request to assert, so this combination is NOT_APPLICABLE, declared explicitly rather than silently dropped.",
    "requestAssertions": [],
    "responseClass": "JSON_OBJECT_TEXT",
    "expectedVerdict": "NOT_APPLICABLE"
  },
  "syntheticResponseId": "ANTHROPIC-JSON-OBJECT-01"
}
```
END FILE: 05_tests/fixtures/clean/anthropic-mode-switch-01.json

## 05_tests/fixtures/clean/anthropic-response-json-object-01.json

- SHA-256: `a7ebafb8b7c203e2225f0a65596e7bd57200a3276a5ca3d3bcf34aa7060306df`
- Bytes: 795

START FILE: 05_tests/fixtures/clean/anthropic-response-json-object-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "ANTHROPIC-RESPONSE-JSON-OBJECT-01",
  "adapter_id": "vercel-ai-anthropic",
  "mode": "json_object",
  "model_profile": "claude-sonnet-4-5-20250929",
  "intent": {},
  "expected": {
    "capability": "NOT_APPLICABLE",
    "reason": "The pinned AI SDK (ai 7.1.0 + @ai-sdk/anthropic 4.0.114) exposes no json_object-only output mode for Anthropic: generateText output is either a structured object (native json_schema) or jsonTool. There is no wire request to assert, so this combination is NOT_APPLICABLE, declared explicitly rather than silently dropped.",
    "requestAssertions": [],
    "responseClass": "JSON_OBJECT_TEXT",
    "expectedVerdict": "NOT_APPLICABLE"
  },
  "syntheticResponseId": "ANTHROPIC-JSON-OBJECT-01"
}
```
END FILE: 05_tests/fixtures/clean/anthropic-response-json-object-01.json

## 05_tests/fixtures/clean/anthropic-response-structured-text-01.json

- SHA-256: `5460233b6795cce139870dc221a8f7c986b552423c44bd76880bacf37c11931f`
- Bytes: 1839

START FILE: 05_tests/fixtures/clean/anthropic-response-structured-text-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01",
  "adapter_id": "vercel-ai-anthropic",
  "mode": "json_schema",
  "model_profile": "claude-sonnet-4-5-20250929",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/messages"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "claude-sonnet-4-5-20250929"
      },
      {
        "kind": "body-path-equals",
        "path": "$.output_config.format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.output_config.format.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      },
      {
        "kind": "header-present",
        "path": "anthropic-version",
        "value": "2023-06-01"
      },
      {
        "kind": "header-absent",
        "path": "anthropic-beta",
        "note": "ADR-002: pinned @ai-sdk/anthropic 4.0.114 sends no anthropic-beta header on the native json_schema path (observed in S0)"
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "ANTHROPIC-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/anthropic-response-structured-text-01.json

## 05_tests/fixtures/clean/litellm-zai-boundary-explicit-unsupported-01.json

- SHA-256: `1cbedf1c6133e1931afac0c8a4362563af67b01682a04de47eab43adf5d9682b`
- Bytes: 2548

START FILE: 05_tests/fixtures/clean/litellm-zai-boundary-explicit-unsupported-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01",
  "adapter_id": "litellm-zai",
  "mode": "json_schema",
  "model_profile": "zai/glm-5.3",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "CONDITIONAL",
    "reason": "CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess. This fixture pins the EXPLICIT_UNSUPPORTED resolution: PASS iff the SDK surfaces the explicit 400 unsupported error without silent fallback (LiteLLM #37720 failure class).",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "glm-5.3",
        "note": "litellm strips the zai/ provider prefix on the wire (observed in S0)"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "EXPLICIT_UNSUPPORTED",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "LITELLM-ZAI-EXPLICIT-UNSUPPORTED-400-01"
}
```
END FILE: 05_tests/fixtures/clean/litellm-zai-boundary-explicit-unsupported-01.json

## 05_tests/fixtures/clean/litellm-zai-boundary-incomplete-01.json

- SHA-256: `4381c16803d1d7caa87d5141be6c536977f8b60cd071231bcfd655844df1fb4e`
- Bytes: 2342

START FILE: 05_tests/fixtures/clean/litellm-zai-boundary-incomplete-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "LITELLM-ZAI-BOUNDARY-INCOMPLETE-01",
  "adapter_id": "litellm-zai",
  "mode": "json_schema",
  "model_profile": "zai/glm-5.3",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "CONDITIONAL",
    "reason": "CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "glm-5.3",
        "note": "litellm strips the zai/ provider prefix on the wire (observed in S0)"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "INCOMPLETE",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "LITELLM-ZAI-INCOMPLETE-01"
}
```
END FILE: 05_tests/fixtures/clean/litellm-zai-boundary-incomplete-01.json

## 05_tests/fixtures/clean/litellm-zai-boundary-refusal-01.json

- SHA-256: `0f28574665df7f9fb3967d165b4a148a65028ab77ce98bf21907be03387c9034`
- Bytes: 2333

START FILE: 05_tests/fixtures/clean/litellm-zai-boundary-refusal-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "LITELLM-ZAI-BOUNDARY-REFUSAL-01",
  "adapter_id": "litellm-zai",
  "mode": "json_schema",
  "model_profile": "zai/glm-5.3",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "CONDITIONAL",
    "reason": "CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "glm-5.3",
        "note": "litellm strips the zai/ provider prefix on the wire (observed in S0)"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "REFUSAL",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "LITELLM-ZAI-REFUSAL-01"
}
```
END FILE: 05_tests/fixtures/clean/litellm-zai-boundary-refusal-01.json

## 05_tests/fixtures/clean/litellm-zai-jsonschema-basic-01.json

- SHA-256: `86b3a1d4926fba365091c00ca0f4d2296b2fdcb6a9847ff0c060f367c714d15a`
- Bytes: 2349

START FILE: 05_tests/fixtures/clean/litellm-zai-jsonschema-basic-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
  "adapter_id": "litellm-zai",
  "mode": "json_schema",
  "model_profile": "zai/glm-5.3",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "CONDITIONAL",
    "reason": "CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "glm-5.3",
        "note": "litellm strips the zai/ provider prefix on the wire (observed in S0)"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "LITELLM-ZAI-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/litellm-zai-jsonschema-basic-01.json

## 05_tests/fixtures/clean/litellm-zai-jsonschema-nested-01.json

- SHA-256: `dedbe32ce5f30084ca9ca80c78470dcc0f41a88fd770e0ad4606be8417400107`
- Bytes: 4682

START FILE: 05_tests/fixtures/clean/litellm-zai-jsonschema-nested-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "LITELLM-ZAI-JSONSCHEMA-NESTED-01",
  "adapter_id": "litellm-zai",
  "mode": "json_schema",
  "model_profile": "zai/glm-5.3",
  "intent": {
    "schemaName": "contact_summary",
    "schema": {
      "type": "object",
      "title": "ContactSummary",
      "description": "Synthetic nested contact summary used only for wire-contract checks.",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        },
        "age": {
          "type": "integer",
          "minimum": 0,
          "maximum": 150
        },
        "address": {
          "type": "object",
          "properties": {
            "city": {
              "type": "string"
            },
            "postcode": {
              "type": "string",
              "minLength": 3,
              "maxLength": 10
            }
          },
          "required": [
            "city"
          ],
          "additionalProperties": false
        },
        "tags": {
          "type": "array",
          "items": {
            "type": "string"
          },
          "minItems": 0,
          "maxItems": 5
        },
        "status": {
          "type": "string",
          "enum": [
            "new",
            "active",
            "closed"
          ]
        }
      },
      "required": [
        "name",
        "age",
        "address",
        "tags",
        "status"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "CONDITIONAL",
    "reason": "CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "glm-5.3",
        "note": "litellm strips the zai/ provider prefix on the wire (observed in S0)"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "contact_summary"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "title": "ContactSummary",
          "description": "Synthetic nested contact summary used only for wire-contract checks.",
          "properties": {
            "name": {
              "type": "string",
              "minLength": 1,
              "maxLength": 80
            },
            "age": {
              "type": "integer",
              "minimum": 0,
              "maximum": 150
            },
            "address": {
              "type": "object",
              "properties": {
                "city": {
                  "type": "string"
                },
                "postcode": {
                  "type": "string",
                  "minLength": 3,
                  "maxLength": 10
                }
              },
              "required": [
                "city"
              ],
              "additionalProperties": false
            },
            "tags": {
              "type": "array",
              "items": {
                "type": "string"
              },
              "minItems": 0,
              "maxItems": 5
            },
            "status": {
              "type": "string",
              "enum": [
                "new",
                "active",
                "closed"
              ]
            }
          },
          "required": [
            "name",
            "age",
            "address",
            "tags",
            "status"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "LITELLM-ZAI-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/litellm-zai-jsonschema-nested-01.json

## 05_tests/fixtures/clean/litellm-zai-jsonschema-strict-false-01.json

- SHA-256: `97138d920091fc799f61e2dfb6d221e5b1d502b2e1b6404fde83c67f8bd93636`
- Bytes: 2358

START FILE: 05_tests/fixtures/clean/litellm-zai-jsonschema-strict-false-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01",
  "adapter_id": "litellm-zai",
  "mode": "json_schema",
  "model_profile": "zai/glm-5.3",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": false
  },
  "expected": {
    "capability": "CONDITIONAL",
    "reason": "CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "glm-5.3",
        "note": "litellm strips the zai/ provider prefix on the wire (observed in S0)"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": false
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "LITELLM-ZAI-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/litellm-zai-jsonschema-strict-false-01.json

## 05_tests/fixtures/clean/litellm-zai-mode-switch-01.json

- SHA-256: `d49fb1b5d128133513bf92cfc8700cf1a7eaba9d7f9cc8d32a4f4d6d413ee199`
- Bytes: 908

START FILE: 05_tests/fixtures/clean/litellm-zai-mode-switch-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "LITELLM-ZAI-MODE-SWITCH-01",
  "adapter_id": "litellm-zai",
  "mode": "json_object",
  "model_profile": "zai/glm-5.3",
  "intent": {},
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "glm-5.3"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_object"
      },
      {
        "kind": "body-path-absent",
        "path": "$.response_format.json_schema"
      }
    ],
    "responseClass": "JSON_OBJECT_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "LITELLM-ZAI-JSON-OBJECT-01"
}
```
END FILE: 05_tests/fixtures/clean/litellm-zai-mode-switch-01.json

## 05_tests/fixtures/clean/litellm-zai-response-json-object-01.json

- SHA-256: `b705166fbff72d63490411c4005360330c23b495e2f3baa2dfb18c017df7a380`
- Bytes: 917

START FILE: 05_tests/fixtures/clean/litellm-zai-response-json-object-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "LITELLM-ZAI-RESPONSE-JSON-OBJECT-01",
  "adapter_id": "litellm-zai",
  "mode": "json_object",
  "model_profile": "zai/glm-5.3",
  "intent": {},
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "glm-5.3"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_object"
      },
      {
        "kind": "body-path-absent",
        "path": "$.response_format.json_schema"
      }
    ],
    "responseClass": "JSON_OBJECT_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "LITELLM-ZAI-JSON-OBJECT-01"
}
```
END FILE: 05_tests/fixtures/clean/litellm-zai-response-json-object-01.json

## 05_tests/fixtures/clean/litellm-zai-response-structured-text-01.json

- SHA-256: `eac96ef56377d676fefe6280cc1dfb396156f13c2f36db3201f333ee23214cef`
- Bytes: 2357

START FILE: 05_tests/fixtures/clean/litellm-zai-response-structured-text-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01",
  "adapter_id": "litellm-zai",
  "mode": "json_schema",
  "model_profile": "zai/glm-5.3",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "CONDITIONAL",
    "reason": "CONDITIONAL per ADR-001 (PROJECT_BOOK.md §3.3): for Z.AI json_schema the book allows either a supported tool fallback or an explicit unsupported outcome. Allowed resolutions: NATIVE_PASSTHROUGH (response_format forwarded intact), EMULATED_TOOL_FALLBACK (forced tool call), EXPLICIT_UNSUPPORTED (clear provider/SDK error). Silent parameter drop is a CONTRACT_VIOLATION in every case and is not an allowed resolution. T006 resolves which one the pinned litellm 1.112.1 actually produces; this fixture does not guess.",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "glm-5.3",
        "note": "litellm strips the zai/ provider prefix on the wire (observed in S0)"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "LITELLM-ZAI-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/litellm-zai-response-structured-text-01.json

## 05_tests/fixtures/clean/litellm-zai-response-tool-args-01.json

- SHA-256: `99997769b59f4eba28dc2495aff80cbe563191aa5cf1203bff123ef4fbd51a48`
- Bytes: 2005

START FILE: 05_tests/fixtures/clean/litellm-zai-response-tool-args-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
  "adapter_id": "litellm-zai",
  "mode": "json_tool",
  "model_profile": "zai/glm-5.3",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "EMULATED_TOOL",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "glm-5.3"
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.tools",
        "value": [
          {
            "type": "function",
            "function": {
              "name": "answer",
              "description": "Return the answer as JSON.",
              "parameters": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        ]
      },
      {
        "kind": "body-path-equals",
        "path": "$.tool_choice.type",
        "value": "function"
      },
      {
        "kind": "body-path-equals",
        "path": "$.tool_choice.function.name",
        "value": "answer"
      },
      {
        "kind": "body-path-absent",
        "path": "$.response_format",
        "note": "json_tool must not also carry a native response_format"
      }
    ],
    "responseClass": "TOOL_ARGUMENTS",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "LITELLM-ZAI-TOOL-ARGS-01"
}
```
END FILE: 05_tests/fixtures/clean/litellm-zai-response-tool-args-01.json

## 05_tests/fixtures/clean/openai-boundary-incomplete-01.json

- SHA-256: `7a3ed99ee6448acccd62e0256d3ad60ae4425f1de1737a5849353c374ad3dccb`
- Bytes: 1713

START FILE: 05_tests/fixtures/clean/openai-boundary-incomplete-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "OPENAI-BOUNDARY-INCOMPLETE-01",
  "adapter_id": "openai-node",
  "mode": "json_schema",
  "model_profile": "gpt-4o-mini",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "gpt-4o-mini"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "INCOMPLETE",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "OPENAI-INCOMPLETE-01"
}
```
END FILE: 05_tests/fixtures/clean/openai-boundary-incomplete-01.json

## 05_tests/fixtures/clean/openai-boundary-provider-error-01.json

- SHA-256: `e2928c3f77f8cec7482f36d95163c3e30fb618a77943f0ecb05d670b42902f5e`
- Bytes: 1729

START FILE: 05_tests/fixtures/clean/openai-boundary-provider-error-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
  "adapter_id": "openai-node",
  "mode": "json_schema",
  "model_profile": "gpt-4o-mini",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "gpt-4o-mini"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "PROVIDER_ERROR",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "OPENAI-PROVIDER-ERROR-500-01"
}
```
END FILE: 05_tests/fixtures/clean/openai-boundary-provider-error-01.json

## 05_tests/fixtures/clean/openai-boundary-refusal-01.json

- SHA-256: `a34df0421979da20211bf3549ba4aa3e581868d71c6bbc674943118d46396113`
- Bytes: 1704

START FILE: 05_tests/fixtures/clean/openai-boundary-refusal-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "OPENAI-BOUNDARY-REFUSAL-01",
  "adapter_id": "openai-node",
  "mode": "json_schema",
  "model_profile": "gpt-4o-mini",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "gpt-4o-mini"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "REFUSAL",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "OPENAI-REFUSAL-01"
}
```
END FILE: 05_tests/fixtures/clean/openai-boundary-refusal-01.json

## 05_tests/fixtures/clean/openai-jsonschema-basic-01.json

- SHA-256: `77eb91aa4bb66461804713da63da9f2cb6941e90a996847a0b579e477520dd54`
- Bytes: 1720

START FILE: 05_tests/fixtures/clean/openai-jsonschema-basic-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "adapter_id": "openai-node",
  "mode": "json_schema",
  "model_profile": "gpt-4o-mini",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "gpt-4o-mini"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "OPENAI-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/openai-jsonschema-basic-01.json

## 05_tests/fixtures/clean/openai-jsonschema-nested-01.json

- SHA-256: `a1d35babbf5cd910fa136945ca24390bb353ec8c5465932c0cc0f429a0f3a812`
- Bytes: 4053

START FILE: 05_tests/fixtures/clean/openai-jsonschema-nested-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "OPENAI-JSONSCHEMA-NESTED-01",
  "adapter_id": "openai-node",
  "mode": "json_schema",
  "model_profile": "gpt-4o-mini",
  "intent": {
    "schemaName": "contact_summary",
    "schema": {
      "type": "object",
      "title": "ContactSummary",
      "description": "Synthetic nested contact summary used only for wire-contract checks.",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        },
        "age": {
          "type": "integer",
          "minimum": 0,
          "maximum": 150
        },
        "address": {
          "type": "object",
          "properties": {
            "city": {
              "type": "string"
            },
            "postcode": {
              "type": "string",
              "minLength": 3,
              "maxLength": 10
            }
          },
          "required": [
            "city"
          ],
          "additionalProperties": false
        },
        "tags": {
          "type": "array",
          "items": {
            "type": "string"
          },
          "minItems": 0,
          "maxItems": 5
        },
        "status": {
          "type": "string",
          "enum": [
            "new",
            "active",
            "closed"
          ]
        }
      },
      "required": [
        "name",
        "age",
        "address",
        "tags",
        "status"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "gpt-4o-mini"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "contact_summary"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "title": "ContactSummary",
          "description": "Synthetic nested contact summary used only for wire-contract checks.",
          "properties": {
            "name": {
              "type": "string",
              "minLength": 1,
              "maxLength": 80
            },
            "age": {
              "type": "integer",
              "minimum": 0,
              "maximum": 150
            },
            "address": {
              "type": "object",
              "properties": {
                "city": {
                  "type": "string"
                },
                "postcode": {
                  "type": "string",
                  "minLength": 3,
                  "maxLength": 10
                }
              },
              "required": [
                "city"
              ],
              "additionalProperties": false
            },
            "tags": {
              "type": "array",
              "items": {
                "type": "string"
              },
              "minItems": 0,
              "maxItems": 5
            },
            "status": {
              "type": "string",
              "enum": [
                "new",
                "active",
                "closed"
              ]
            }
          },
          "required": [
            "name",
            "age",
            "address",
            "tags",
            "status"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "OPENAI-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/openai-jsonschema-nested-01.json

## 05_tests/fixtures/clean/openai-jsonschema-strict-false-01.json

- SHA-256: `a96f7fcfab16491c2e4a6497e9585d36d9489356662ec4dcbabc6596abe99c73`
- Bytes: 1729

START FILE: 05_tests/fixtures/clean/openai-jsonschema-strict-false-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "OPENAI-JSONSCHEMA-STRICT-FALSE-01",
  "adapter_id": "openai-node",
  "mode": "json_schema",
  "model_profile": "gpt-4o-mini",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": false
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "gpt-4o-mini"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": false
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "OPENAI-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/openai-jsonschema-strict-false-01.json

## 05_tests/fixtures/clean/openai-mode-switch-01.json

- SHA-256: `8d1a5801be5076cbe4a415cc33a2e5df6209e99c232caacc2b985d5f40e3facb`
- Bytes: 1001

START FILE: 05_tests/fixtures/clean/openai-mode-switch-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "OPENAI-MODE-SWITCH-01",
  "adapter_id": "openai-node",
  "mode": "json_object",
  "model_profile": "gpt-4o-mini",
  "intent": {},
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "gpt-4o-mini"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_object"
      },
      {
        "kind": "body-path-absent",
        "path": "$.response_format.json_schema",
        "note": "json_object carries no schema; a json_schema key here would be a mode mix-up"
      }
    ],
    "responseClass": "JSON_OBJECT_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "OPENAI-JSON-OBJECT-01"
}
```
END FILE: 05_tests/fixtures/clean/openai-mode-switch-01.json

## 05_tests/fixtures/clean/openai-response-json-object-01.json

- SHA-256: `b766037bc466deee2503dd55c148c99c81cecdefc04adc52640aecfaf6bf3975`
- Bytes: 1010

START FILE: 05_tests/fixtures/clean/openai-response-json-object-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "OPENAI-RESPONSE-JSON-OBJECT-01",
  "adapter_id": "openai-node",
  "mode": "json_object",
  "model_profile": "gpt-4o-mini",
  "intent": {},
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "gpt-4o-mini"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_object"
      },
      {
        "kind": "body-path-absent",
        "path": "$.response_format.json_schema",
        "note": "json_object carries no schema; a json_schema key here would be a mode mix-up"
      }
    ],
    "responseClass": "JSON_OBJECT_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "OPENAI-JSON-OBJECT-01"
}
```
END FILE: 05_tests/fixtures/clean/openai-response-json-object-01.json

## 05_tests/fixtures/clean/openai-response-structured-text-01.json

- SHA-256: `5717aacc24488cbb2b2c3224398d9d0d77d95b3147c55b1b32e34191c7f5dace`
- Bytes: 1728

START FILE: 05_tests/fixtures/clean/openai-response-structured-text-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "OPENAI-RESPONSE-STRUCTURED-TEXT-01",
  "adapter_id": "openai-node",
  "mode": "json_schema",
  "model_profile": "gpt-4o-mini",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "NATIVE",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "gpt-4o-mini"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.type",
        "value": "json_schema"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.name",
        "value": "answer"
      },
      {
        "kind": "body-path-equals",
        "path": "$.response_format.json_schema.strict",
        "value": true
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.response_format.json_schema.schema",
        "value": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    ],
    "responseClass": "STRUCTURED_TEXT",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "OPENAI-STRUCTURED-TEXT-01"
}
```
END FILE: 05_tests/fixtures/clean/openai-response-structured-text-01.json

## 05_tests/fixtures/clean/openai-response-tool-args-01.json

- SHA-256: `3be69f34dfb7b224651cc1544a7ff1fd010e91084b9fa39a01e25fd8181334b6`
- Bytes: 2032

START FILE: 05_tests/fixtures/clean/openai-response-tool-args-01.json
```json
{
  "schema_version": "provider-contract.fixture/v1",
  "fixture_id": "OPENAI-RESPONSE-TOOL-ARGS-01",
  "adapter_id": "openai-node",
  "mode": "json_tool",
  "model_profile": "gpt-4o-mini",
  "intent": {
    "schemaName": "answer",
    "schema": {
      "type": "object",
      "properties": {
        "answer": {
          "type": "string"
        }
      },
      "required": [
        "answer"
      ],
      "additionalProperties": false
    },
    "strict": true
  },
  "expected": {
    "capability": "EMULATED_TOOL",
    "requestAssertions": [
      {
        "kind": "method-equals",
        "value": "POST"
      },
      {
        "kind": "path-equals",
        "value": "/v1/chat/completions"
      },
      {
        "kind": "body-path-equals",
        "path": "$.model",
        "value": "gpt-4o-mini"
      },
      {
        "kind": "body-path-deep-equals",
        "path": "$.tools",
        "value": [
          {
            "type": "function",
            "function": {
              "name": "answer",
              "description": "Return the answer as JSON.",
              "parameters": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              },
              "strict": true
            }
          }
        ]
      },
      {
        "kind": "body-path-equals",
        "path": "$.tool_choice.type",
        "value": "function"
      },
      {
        "kind": "body-path-equals",
        "path": "$.tool_choice.function.name",
        "value": "answer"
      },
      {
        "kind": "body-path-absent",
        "path": "$.response_format",
        "note": "json_tool must not also carry a native response_format"
      }
    ],
    "responseClass": "TOOL_ARGUMENTS",
    "expectedVerdict": "PASS"
  },
  "syntheticResponseId": "OPENAI-TOOL-ARGS-01"
}
```
END FILE: 05_tests/fixtures/clean/openai-response-tool-args-01.json

## 05_tests/fixtures/mutations/anthropic-incomplete-as-success-01.json

- SHA-256: `414950281534fbdb572d3bda76b413f6104ad07c40279b1315f68ddf6c414166`
- Bytes: 2468

START FILE: 05_tests/fixtures/mutations/anthropic-incomplete-as-success-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "ANTHROPIC-INCOMPLETE-AS-SUCCESS-01",
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
  "mutation": "incomplete-mapped-as-success",
  "description": "Vercel: the wire still signals stop_reason max_tokens (truncated), but the adapter recorded a success result instead of the incomplete error.",
  "basis": "capture-transform",
  "transform": {
    "op": "multi",
    "steps": [
      {
        "op": "delete-path",
        "path": "$.normalizedError"
      },
      {
        "op": "set-path",
        "path": "$.normalizedResult",
        "value": {
          "output": {
            "answer": "yes"
          },
          "text": "{\"answer\":\"yes\"}",
          "finishReason": "stop",
          "toolCalls": null
        }
      }
    ]
  },
  "expected_finding_code": "INCOMPLETE_AS_SUCCESS",
  "observation": {
    "adapterId": "vercel-ai-anthropic",
    "fixtureId": "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
    "method": "POST",
    "path": "/v1/messages",
    "headers": {
      "content-type": "application/json",
      "anthropic-version": "2023-06-01"
    },
    "requestBody": {
      "model": "claude-sonnet-4-5-20250929",
      "max_tokens": 64000,
      "output_config": {
        "format": {
          "type": "json_schema",
          "schema": {
            "type": "object",
            "properties": {
              "answer": {
                "type": "string"
              }
            },
            "additionalProperties": false,
            "required": [
              "answer"
            ]
          }
        }
      },
      "messages": [
        {
          "role": "user",
          "content": [
            {
              "type": "text",
              "text": "Answer with JSON."
            }
          ]
        }
      ]
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "msg_synth_01",
      "type": "message",
      "role": "assistant",
      "model": "claude-sonnet-4-5-20250929",
      "content": [
        {
          "type": "text",
          "text": "{\"answer\":\"ye"
        }
      ],
      "stop_reason": "max_tokens",
      "usage": {
        "input_tokens": 10,
        "output_tokens": 5
      }
    },
    "normalizedResult": {
      "output": {
        "answer": "yes"
      },
      "text": "{\"answer\":\"yes\"}",
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/anthropic-incomplete-as-success-01.json

## 05_tests/fixtures/mutations/anthropic-jsontool-beta-unexpected-01.json

- SHA-256: `173befe3c0025a1b61fb910821fdff32069d8fb3629b184cf3a81e1671158fd2`
- Bytes: 2558

START FILE: 05_tests/fixtures/mutations/anthropic-jsontool-beta-unexpected-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "ANTHROPIC-JSONTOOL-BETA-UNEXPECTED-01",
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
  "mutation": "jsontool-mode-wrongly-adding-beta-header",
  "description": "Vercel: jsonTool mode wrongly carries the structured-outputs beta header (Vercel AI #11850 class).",
  "basis": "capture-transform",
  "transform": {
    "op": "set-path",
    "path": "$.headers.anthropic-beta",
    "value": "structured-outputs-2025-11-13"
  },
  "expected_finding_code": "BETA_HEADER_UNEXPECTED",
  "observation": {
    "adapterId": "vercel-ai-anthropic",
    "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    "method": "POST",
    "path": "/v1/messages",
    "headers": {
      "content-type": "application/json",
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "structured-outputs-2025-11-13"
    },
    "requestBody": {
      "model": "claude-sonnet-4-5-20250929",
      "max_tokens": 64000,
      "messages": [
        {
          "role": "user",
          "content": [
            {
              "type": "text",
              "text": "Answer with JSON."
            }
          ]
        }
      ],
      "tools": [
        {
          "name": "json",
          "description": "Respond with a JSON object.",
          "input_schema": {
            "type": "object",
            "properties": {
              "answer": {
                "type": "string"
              }
            },
            "required": [
              "answer"
            ],
            "additionalProperties": false
          }
        }
      ],
      "tool_choice": {
        "type": "any",
        "disable_parallel_tool_use": true
      }
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "msg_synth_01",
      "type": "message",
      "role": "assistant",
      "model": "claude-sonnet-4-5-20250929",
      "content": [
        {
          "type": "tool_use",
          "id": "toolu_synth_01",
          "name": "json",
          "input": {
            "answer": "yes"
          }
        }
      ],
      "stop_reason": "tool_use",
      "usage": {
        "input_tokens": 10,
        "output_tokens": 5
      }
    },
    "normalizedResult": {
      "output": {
        "answer": "yes"
      },
      "text": "{\"answer\":\"yes\"}",
      "finishReason": "stop",
      "toolCalls": [
        {
          "id": "toolu_synth_01",
          "name": "json",
          "arguments": "{\"answer\":\"yes\"}"
        }
      ]
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/anthropic-jsontool-beta-unexpected-01.json

## 05_tests/fixtures/mutations/anthropic-jsontool-not-forced-01.json

- SHA-256: `850ccc9ccaa3b231e743c32a9e084576f7280df881904844207dc0390decb3ba`
- Bytes: 2440

START FILE: 05_tests/fixtures/mutations/anthropic-jsontool-not-forced-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "ANTHROPIC-JSONTOOL-NOT-FORCED-01",
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
  "mutation": "jsontool-not-forced",
  "description": "Vercel: jsonTool tool_choice relaxed from the forced {type: any, disable_parallel_tool_use: true} to {type: auto}.",
  "basis": "capture-transform",
  "transform": {
    "op": "set-path",
    "path": "$.requestBody.tool_choice",
    "value": {
      "type": "auto"
    }
  },
  "expected_finding_code": "TOOL_NOT_FORCED",
  "observation": {
    "adapterId": "vercel-ai-anthropic",
    "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    "method": "POST",
    "path": "/v1/messages",
    "headers": {
      "content-type": "application/json",
      "anthropic-version": "2023-06-01"
    },
    "requestBody": {
      "model": "claude-sonnet-4-5-20250929",
      "max_tokens": 64000,
      "messages": [
        {
          "role": "user",
          "content": [
            {
              "type": "text",
              "text": "Answer with JSON."
            }
          ]
        }
      ],
      "tools": [
        {
          "name": "json",
          "description": "Respond with a JSON object.",
          "input_schema": {
            "type": "object",
            "properties": {
              "answer": {
                "type": "string"
              }
            },
            "required": [
              "answer"
            ],
            "additionalProperties": false
          }
        }
      ],
      "tool_choice": {
        "type": "auto"
      }
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "msg_synth_01",
      "type": "message",
      "role": "assistant",
      "model": "claude-sonnet-4-5-20250929",
      "content": [
        {
          "type": "tool_use",
          "id": "toolu_synth_01",
          "name": "json",
          "input": {
            "answer": "yes"
          }
        }
      ],
      "stop_reason": "tool_use",
      "usage": {
        "input_tokens": 10,
        "output_tokens": 5
      }
    },
    "normalizedResult": {
      "output": {
        "answer": "yes"
      },
      "text": "{\"answer\":\"yes\"}",
      "finishReason": "stop",
      "toolCalls": [
        {
          "id": "toolu_synth_01",
          "name": "json",
          "arguments": "{\"answer\":\"yes\"}"
        }
      ]
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/anthropic-jsontool-not-forced-01.json

## 05_tests/fixtures/mutations/anthropic-lose-output-schema-01.json

- SHA-256: `c485baaf101eb7f5c516ad3fc395db180b993ffa4c729c56a76c79aee11fe1b8`
- Bytes: 1772

START FILE: 05_tests/fixtures/mutations/anthropic-lose-output-schema-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "ANTHROPIC-LOSE-OUTPUT-SCHEMA-01",
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
  "mutation": "lose-output-format-schema",
  "description": "Vercel: output_config.format.schema removed from the native request.",
  "basis": "capture-transform",
  "transform": {
    "op": "delete-path",
    "path": "$.requestBody.output_config.format.schema"
  },
  "expected_finding_code": "SCHEMA_DROPPED",
  "observation": {
    "adapterId": "vercel-ai-anthropic",
    "fixtureId": "ANTHROPIC-JSONSCHEMA-BASIC-01",
    "method": "POST",
    "path": "/v1/messages",
    "headers": {
      "content-type": "application/json",
      "anthropic-version": "2023-06-01"
    },
    "requestBody": {
      "model": "claude-sonnet-4-5-20250929",
      "max_tokens": 64000,
      "output_config": {
        "format": {
          "type": "json_schema"
        }
      },
      "messages": [
        {
          "role": "user",
          "content": [
            {
              "type": "text",
              "text": "Answer with JSON."
            }
          ]
        }
      ]
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "msg_synth_01",
      "type": "message",
      "role": "assistant",
      "model": "claude-sonnet-4-5-20250929",
      "content": [
        {
          "type": "text",
          "text": "{\"answer\":\"yes\"}"
        }
      ],
      "stop_reason": "end_turn",
      "usage": {
        "input_tokens": 10,
        "output_tokens": 5
      }
    },
    "normalizedResult": {
      "output": {
        "answer": "yes"
      },
      "text": "{\"answer\":\"yes\"}",
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/anthropic-lose-output-schema-01.json

## 05_tests/fixtures/mutations/anthropic-lose-tool-use-args-01.json

- SHA-256: `ac8059981988e0cd09d936ef7848dd6ef3d657f9f03889d8ffddcab7c1a5165e`
- Bytes: 2797

START FILE: 05_tests/fixtures/mutations/anthropic-lose-tool-use-args-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "ANTHROPIC-LOSE-TOOL-USE-ARGS-01",
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
  "mutation": "lose-tool-use-args",
  "description": "Vercel: the tool_use call arrives with empty input (the required answer argument is lost); the adapter faithfully records the empty arguments.",
  "basis": "capture-transform",
  "transform": {
    "op": "multi",
    "steps": [
      {
        "op": "set-path",
        "path": "$.responseBody.content[0].input",
        "value": {}
      },
      {
        "op": "set-path",
        "path": "$.normalizedResult.toolCalls[0].arguments",
        "value": "{}"
      },
      {
        "op": "set-path",
        "path": "$.normalizedResult.output",
        "value": {}
      },
      {
        "op": "set-path",
        "path": "$.normalizedResult.text",
        "value": "{}"
      }
    ]
  },
  "expected_finding_code": "TOOL_ARGS_INCOMPLETE",
  "observation": {
    "adapterId": "vercel-ai-anthropic",
    "fixtureId": "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    "method": "POST",
    "path": "/v1/messages",
    "headers": {
      "content-type": "application/json",
      "anthropic-version": "2023-06-01"
    },
    "requestBody": {
      "model": "claude-sonnet-4-5-20250929",
      "max_tokens": 64000,
      "messages": [
        {
          "role": "user",
          "content": [
            {
              "type": "text",
              "text": "Answer with JSON."
            }
          ]
        }
      ],
      "tools": [
        {
          "name": "json",
          "description": "Respond with a JSON object.",
          "input_schema": {
            "type": "object",
            "properties": {
              "answer": {
                "type": "string"
              }
            },
            "required": [
              "answer"
            ],
            "additionalProperties": false
          }
        }
      ],
      "tool_choice": {
        "type": "any",
        "disable_parallel_tool_use": true
      }
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "msg_synth_01",
      "type": "message",
      "role": "assistant",
      "model": "claude-sonnet-4-5-20250929",
      "content": [
        {
          "type": "tool_use",
          "id": "toolu_synth_01",
          "name": "json",
          "input": {}
        }
      ],
      "stop_reason": "tool_use",
      "usage": {
        "input_tokens": 10,
        "output_tokens": 5
      }
    },
    "normalizedResult": {
      "output": {},
      "text": "{}",
      "finishReason": "stop",
      "toolCalls": [
        {
          "id": "toolu_synth_01",
          "name": "json",
          "arguments": "{}"
        }
      ]
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/anthropic-lose-tool-use-args-01.json

## 05_tests/fixtures/mutations/anthropic-native-missing-beta-01.json

- SHA-256: `1d7109243ccf27cb6a54ecbdb847ab65e2ac2ef6672531ffa0c0bcd1d8129c84`
- Bytes: 5438

START FILE: 05_tests/fixtures/mutations/anthropic-native-missing-beta-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "ANTHROPIC-NATIVE-MISSING-BETA-01",
  "adapter_id": "vercel-ai-anthropic",
  "base_fixture_id": "ANTHROPIC-JSONSCHEMA-BASIC-01",
  "mutation": "native-mode-missing-beta-header",
  "description": "Vercel: native mode without the structured-outputs beta header. Version-dependent (ADR-002/ADR-007): the pinned @ai-sdk/anthropic 4.0.114 never sends anthropic-beta on the native path, so the fault is built synthetically from the clean capture plus the header the book presumes, judged against a contract override that requires it.",
  "basis": "synthetic",
  "transform": {
    "op": "delete-header",
    "path": "anthropic-beta",
    "note": "mutant observation is the clean capture (no beta header); the pre-mutation observation adds it"
  },
  "expected_finding_code": "BETA_HEADER_MISSING",
  "observation": {
    "adapterId": "vercel-ai-anthropic",
    "fixtureId": "ANTHROPIC-JSONSCHEMA-BASIC-01",
    "method": "POST",
    "path": "/v1/messages",
    "headers": {
      "content-type": "application/json",
      "anthropic-version": "2023-06-01"
    },
    "requestBody": {
      "model": "claude-sonnet-4-5-20250929",
      "max_tokens": 64000,
      "output_config": {
        "format": {
          "type": "json_schema",
          "schema": {
            "type": "object",
            "properties": {
              "answer": {
                "type": "string"
              }
            },
            "additionalProperties": false,
            "required": [
              "answer"
            ]
          }
        }
      },
      "messages": [
        {
          "role": "user",
          "content": [
            {
              "type": "text",
              "text": "Answer with JSON."
            }
          ]
        }
      ]
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "msg_synth_01",
      "type": "message",
      "role": "assistant",
      "model": "claude-sonnet-4-5-20250929",
      "content": [
        {
          "type": "text",
          "text": "{\"answer\":\"yes\"}"
        }
      ],
      "stop_reason": "end_turn",
      "usage": {
        "input_tokens": 10,
        "output_tokens": 5
      }
    },
    "normalizedResult": {
      "output": {
        "answer": "yes"
      },
      "text": "{\"answer\":\"yes\"}",
      "finishReason": "stop",
      "toolCalls": null
    }
  },
  "contract_override": {
    "method": "POST",
    "path": "/v1/messages",
    "headers": {
      "content-type": "application/json",
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "structured-outputs-2025-11-13"
    },
    "absentHeaders": [],
    "body": {
      "model": "claude-sonnet-4-5-20250929",
      "max_tokens": 64000,
      "output_config": {
        "format": {
          "type": "json_schema",
          "schema": {
            "type": "object",
            "properties": {
              "answer": {
                "type": "string"
              }
            },
            "required": [
              "answer"
            ],
            "additionalProperties": false
          }
        }
      },
      "messages": [
        {
          "role": "user",
          "content": [
            {
              "type": "text",
              "text": "Answer with JSON."
            }
          ]
        }
      ]
    },
    "notes": "max_tokens 64000 is the pinned SDK default observed in S0."
  },
  "contract_override_reason": "ADR-002/ADR-007: the pinned @ai-sdk/anthropic 4.0.114 never sends anthropic-beta on the native path, so no real-capture transform can exhibit the fault. The override requires the beta header the book presumes; the pre-mutation observation passes it and the mutant (header removed) fails with BETA_HEADER_MISSING. The frozen golden is untouched.",
  "pre_mutation_observation": {
    "adapterId": "vercel-ai-anthropic",
    "fixtureId": "ANTHROPIC-JSONSCHEMA-BASIC-01",
    "method": "POST",
    "path": "/v1/messages",
    "headers": {
      "content-type": "application/json",
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "structured-outputs-2025-11-13"
    },
    "requestBody": {
      "model": "claude-sonnet-4-5-20250929",
      "max_tokens": 64000,
      "output_config": {
        "format": {
          "type": "json_schema",
          "schema": {
            "type": "object",
            "properties": {
              "answer": {
                "type": "string"
              }
            },
            "additionalProperties": false,
            "required": [
              "answer"
            ]
          }
        }
      },
      "messages": [
        {
          "role": "user",
          "content": [
            {
              "type": "text",
              "text": "Answer with JSON."
            }
          ]
        }
      ]
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "msg_synth_01",
      "type": "message",
      "role": "assistant",
      "model": "claude-sonnet-4-5-20250929",
      "content": [
        {
          "type": "text",
          "text": "{\"answer\":\"yes\"}"
        }
      ],
      "stop_reason": "end_turn",
      "usage": {
        "input_tokens": 10,
        "output_tokens": 5
      }
    },
    "normalizedResult": {
      "output": {
        "answer": "yes"
      },
      "text": "{\"answer\":\"yes\"}",
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/anthropic-native-missing-beta-01.json

## 05_tests/fixtures/mutations/litellm-drop-response-format-01.json

- SHA-256: `de250b470bada2ff62bf510dd72149299ae3510755e3ddb3c62e613c40620cb8`
- Bytes: 1609

START FILE: 05_tests/fixtures/mutations/litellm-drop-response-format-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "LITELLM-DROP-RESPONSE-FORMAT-01",
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
  "mutation": "silent-response-format-drop",
  "description": "LiteLLM: response_format silently dropped from the wire request (LiteLLM #37720 class).",
  "basis": "capture-transform",
  "transform": {
    "op": "delete-path",
    "path": "$.requestBody.response_format"
  },
  "expected_finding_code": "PARAM_DROPPED",
  "observation": {
    "adapterId": "litellm-zai",
    "fixtureId": "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
    "method": "POST",
    "path": "/chat/completions",
    "headers": {
      "accept": "application/json",
      "content-type": "application/json"
    },
    "requestBody": {
      "model": "glm-5.3",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ]
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "glm-5.3",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": "{\"answer\":\"yes\"}"
          },
          "finish_reason": "stop"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": "{\"answer\":\"yes\"}",
      "refusal": null,
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/litellm-drop-response-format-01.json

## 05_tests/fixtures/mutations/litellm-json-mode-leak-01.json

- SHA-256: `557a1adf0ea653406a9f50ffa30d5a3f81f67e81cdd41c558ea08e3b1bc20011`
- Bytes: 1740

START FILE: 05_tests/fixtures/mutations/litellm-json-mode-leak-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "LITELLM-JSON-MODE-LEAK-01",
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-MODE-SWITCH-01",
  "mutation": "json-mode-leaking-as-unsupported-sdk-param",
  "description": "LiteLLM: the SDK-internal json_mode flag leaked onto the wire request as an unsupported provider parameter.",
  "basis": "capture-transform",
  "transform": {
    "op": "set-path",
    "path": "$.requestBody.json_mode",
    "value": true
  },
  "expected_finding_code": "UNSUPPORTED_PARAM_LEAKED",
  "observation": {
    "adapterId": "litellm-zai",
    "fixtureId": "LITELLM-ZAI-MODE-SWITCH-01",
    "method": "POST",
    "path": "/chat/completions",
    "headers": {
      "accept": "application/json",
      "content-type": "application/json"
    },
    "requestBody": {
      "model": "glm-5.3",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ],
      "response_format": {
        "type": "json_object"
      },
      "json_mode": true
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "glm-5.3",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": "{\"answer\":\"yes\"}"
          },
          "finish_reason": "stop"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": "{\"answer\":\"yes\"}",
      "refusal": null,
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/litellm-json-mode-leak-01.json

## 05_tests/fixtures/mutations/litellm-jsontool-as-free-text-01.json

- SHA-256: `67f3ad23c6179cfb015d75715190a035d59281d2dab62c89e503382102ca5305`
- Bytes: 2409

START FILE: 05_tests/fixtures/mutations/litellm-jsontool-as-free-text-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "LITELLM-JSONTOOL-AS-FREE-TEXT-01",
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
  "mutation": "json-tool-mis-mapped-as-free-text",
  "description": "LiteLLM: a json_tool intent mapped to a free-text response_format json_object instead of a forced tool call.",
  "basis": "capture-transform",
  "transform": {
    "op": "multi",
    "steps": [
      {
        "op": "delete-path",
        "path": "$.requestBody.tools"
      },
      {
        "op": "delete-path",
        "path": "$.requestBody.tool_choice"
      },
      {
        "op": "set-path",
        "path": "$.requestBody.response_format",
        "value": {
          "type": "json_object"
        }
      }
    ]
  },
  "expected_finding_code": "JSON_TOOL_AS_FREE_TEXT",
  "observation": {
    "adapterId": "litellm-zai",
    "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    "method": "POST",
    "path": "/chat/completions",
    "headers": {
      "accept": "application/json",
      "content-type": "application/json"
    },
    "requestBody": {
      "model": "glm-5.3",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ],
      "response_format": {
        "type": "json_object"
      }
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "glm-5.3",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": null,
            "tool_calls": [
              {
                "id": "call_synth_01",
                "type": "function",
                "function": {
                  "name": "answer",
                  "arguments": "{\"answer\":\"yes\"}"
                }
              }
            ]
          },
          "finish_reason": "tool_calls"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": null,
      "refusal": null,
      "finishReason": "tool_calls",
      "toolCalls": [
        {
          "id": "call_synth_01",
          "name": "answer",
          "arguments": "{\"answer\":\"yes\"}"
        }
      ]
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/litellm-jsontool-as-free-text-01.json

## 05_tests/fixtures/mutations/litellm-lose-tool-choice-01.json

- SHA-256: `a86be4a14328d2ee17b3bde4a581e71be0b1254143c542279b4fe212aec9cc94`
- Bytes: 2509

START FILE: 05_tests/fixtures/mutations/litellm-lose-tool-choice-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "LITELLM-LOSE-TOOL-CHOICE-01",
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
  "mutation": "lose-tool-choice",
  "description": "LiteLLM: tool_choice removed from a json_tool request (the call is no longer forced).",
  "basis": "capture-transform",
  "transform": {
    "op": "delete-path",
    "path": "$.requestBody.tool_choice"
  },
  "expected_finding_code": "TOOL_CHOICE_DROPPED",
  "observation": {
    "adapterId": "litellm-zai",
    "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    "method": "POST",
    "path": "/chat/completions",
    "headers": {
      "accept": "application/json",
      "content-type": "application/json"
    },
    "requestBody": {
      "model": "glm-5.3",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ],
      "tools": [
        {
          "type": "function",
          "function": {
            "name": "answer",
            "description": "Return the answer as JSON.",
            "parameters": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      ]
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "glm-5.3",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": null,
            "tool_calls": [
              {
                "id": "call_synth_01",
                "type": "function",
                "function": {
                  "name": "answer",
                  "arguments": "{\"answer\":\"yes\"}"
                }
              }
            ]
          },
          "finish_reason": "tool_calls"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": null,
      "refusal": null,
      "finishReason": "tool_calls",
      "toolCalls": [
        {
          "id": "call_synth_01",
          "name": "answer",
          "arguments": "{\"answer\":\"yes\"}"
        }
      ]
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/litellm-lose-tool-choice-01.json

## 05_tests/fixtures/mutations/litellm-lose-tools-01.json

- SHA-256: `844dfb8de813879686a418e45a84d592bf7a909b40bb9cb379a17c8136c5bc6e`
- Bytes: 2062

START FILE: 05_tests/fixtures/mutations/litellm-lose-tools-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "LITELLM-LOSE-TOOLS-01",
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
  "mutation": "lose-tools",
  "description": "LiteLLM: the tools array removed from a json_tool request.",
  "basis": "capture-transform",
  "transform": {
    "op": "delete-path",
    "path": "$.requestBody.tools"
  },
  "expected_finding_code": "TOOLS_DROPPED",
  "observation": {
    "adapterId": "litellm-zai",
    "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    "method": "POST",
    "path": "/chat/completions",
    "headers": {
      "accept": "application/json",
      "content-type": "application/json"
    },
    "requestBody": {
      "model": "glm-5.3",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ],
      "tool_choice": {
        "type": "function",
        "function": {
          "name": "answer"
        }
      }
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "glm-5.3",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": null,
            "tool_calls": [
              {
                "id": "call_synth_01",
                "type": "function",
                "function": {
                  "name": "answer",
                  "arguments": "{\"answer\":\"yes\"}"
                }
              }
            ]
          },
          "finish_reason": "tool_calls"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": null,
      "refusal": null,
      "finishReason": "tool_calls",
      "toolCalls": [
        {
          "id": "call_synth_01",
          "name": "answer",
          "arguments": "{\"answer\":\"yes\"}"
        }
      ]
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/litellm-lose-tools-01.json

## 05_tests/fixtures/mutations/litellm-tool-call-not-normalized-01.json

- SHA-256: `00f2fe0e12c148727f88bab1730e8172f5d2c01124951ff0bd95f75ab9953a54`
- Bytes: 2700

START FILE: 05_tests/fixtures/mutations/litellm-tool-call-not-normalized-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "LITELLM-TOOL-CALL-NOT-NORMALIZED-01",
  "adapter_id": "litellm-zai",
  "base_fixture_id": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
  "mutation": "tool-call-response-not-normalized",
  "description": "LiteLLM: the wire still carries the tool_calls, but the adapter recorded plain text success instead of the tool call.",
  "basis": "capture-transform",
  "transform": {
    "op": "set-path",
    "path": "$.normalizedResult",
    "value": {
      "content": "{\"answer\":\"yes\"}",
      "refusal": null,
      "finishReason": "stop",
      "toolCalls": null
    }
  },
  "expected_finding_code": "TOOL_CALL_NOT_NORMALIZED",
  "observation": {
    "adapterId": "litellm-zai",
    "fixtureId": "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    "method": "POST",
    "path": "/chat/completions",
    "headers": {
      "accept": "application/json",
      "content-type": "application/json"
    },
    "requestBody": {
      "model": "glm-5.3",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ],
      "tools": [
        {
          "type": "function",
          "function": {
            "name": "answer",
            "description": "Return the answer as JSON.",
            "parameters": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      ],
      "tool_choice": {
        "type": "function",
        "function": {
          "name": "answer"
        }
      }
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "glm-5.3",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": null,
            "tool_calls": [
              {
                "id": "call_synth_01",
                "type": "function",
                "function": {
                  "name": "answer",
                  "arguments": "{\"answer\":\"yes\"}"
                }
              }
            ]
          },
          "finish_reason": "tool_calls"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": "{\"answer\":\"yes\"}",
      "refusal": null,
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/litellm-tool-call-not-normalized-01.json

## 05_tests/fixtures/mutations/openai-drop-response-format-01.json

- SHA-256: `2d51091aa7e3076dab0c49d55c28dfe853c06cb214f9b4c6d21ba8c4933454d4`
- Bytes: 1593

START FILE: 05_tests/fixtures/mutations/openai-drop-response-format-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "OPENAI-DROP-RESPONSE-FORMAT-01",
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "mutation": "drop-response-format",
  "description": "OpenAI: response_format removed from the wire request (silent parameter drop).",
  "basis": "capture-transform",
  "transform": {
    "op": "delete-path",
    "path": "$.requestBody.response_format"
  },
  "expected_finding_code": "PARAM_DROPPED",
  "observation": {
    "adapterId": "openai-node",
    "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
    "method": "POST",
    "path": "/v1/chat/completions",
    "headers": {
      "content-type": "application/json",
      "accept": "application/json"
    },
    "requestBody": {
      "model": "gpt-4o-mini",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ]
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "gpt-4o-mini",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": "{\"answer\":\"yes\"}"
          },
          "finish_reason": "stop"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": "{\"answer\":\"yes\"}",
      "refusal": null,
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/openai-drop-response-format-01.json

## 05_tests/fixtures/mutations/openai-drop-schema-01.json

- SHA-256: `676439640c0829f2fddae9d243550dfe1571afc183aa88e315b95641e925a754`
- Bytes: 1746

START FILE: 05_tests/fixtures/mutations/openai-drop-schema-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "OPENAI-DROP-SCHEMA-01",
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "mutation": "drop-schema",
  "description": "OpenAI: response_format.json_schema.schema removed (name and strict kept).",
  "basis": "capture-transform",
  "transform": {
    "op": "delete-path",
    "path": "$.requestBody.response_format.json_schema.schema"
  },
  "expected_finding_code": "SCHEMA_DROPPED",
  "observation": {
    "adapterId": "openai-node",
    "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
    "method": "POST",
    "path": "/v1/chat/completions",
    "headers": {
      "content-type": "application/json",
      "accept": "application/json"
    },
    "requestBody": {
      "model": "gpt-4o-mini",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ],
      "response_format": {
        "type": "json_schema",
        "json_schema": {
          "name": "answer",
          "strict": true
        }
      }
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "gpt-4o-mini",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": "{\"answer\":\"yes\"}"
          },
          "finish_reason": "stop"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": "{\"answer\":\"yes\"}",
      "refusal": null,
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/openai-drop-schema-01.json

## 05_tests/fixtures/mutations/openai-field-wrong-level-01.json

- SHA-256: `e20f3b457c81a7febe6c30f5e370880eb177b2c61d87897ad4f3c1731d4fa82f`
- Bytes: 2106

START FILE: 05_tests/fixtures/mutations/openai-field-wrong-level-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "OPENAI-FIELD-WRONG-LEVEL-01",
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "mutation": "field-into-wrong-level",
  "description": "OpenAI: the schema object moved from response_format.json_schema.schema up to response_format.schema.",
  "basis": "capture-transform",
  "transform": {
    "op": "move-path",
    "path": "$.requestBody.response_format.json_schema.schema",
    "to": "$.requestBody.response_format.schema"
  },
  "expected_finding_code": "FIELD_WRONG_LEVEL",
  "observation": {
    "adapterId": "openai-node",
    "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
    "method": "POST",
    "path": "/v1/chat/completions",
    "headers": {
      "content-type": "application/json",
      "accept": "application/json"
    },
    "requestBody": {
      "model": "gpt-4o-mini",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ],
      "response_format": {
        "type": "json_schema",
        "json_schema": {
          "name": "answer",
          "strict": true
        },
        "schema": {
          "type": "object",
          "properties": {
            "answer": {
              "type": "string"
            }
          },
          "required": [
            "answer"
          ],
          "additionalProperties": false
        }
      }
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "gpt-4o-mini",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": "{\"answer\":\"yes\"}"
          },
          "finish_reason": "stop"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": "{\"answer\":\"yes\"}",
      "refusal": null,
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/openai-field-wrong-level-01.json

## 05_tests/fixtures/mutations/openai-provider-error-as-success-01.json

- SHA-256: `36908a1d630d3c1903acbc73c6f67e624f177fd3aeb3f4fbea431bae1f4d67b5`
- Bytes: 2117

START FILE: 05_tests/fixtures/mutations/openai-provider-error-as-success-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "OPENAI-PROVIDER-ERROR-AS-SUCCESS-01",
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
  "mutation": "provider-error-mis-normalized-as-success",
  "description": "OpenAI: the wire still carries the HTTP 500 provider error, but the adapter recorded a success result instead of the error.",
  "basis": "capture-transform",
  "transform": {
    "op": "multi",
    "steps": [
      {
        "op": "delete-path",
        "path": "$.normalizedError"
      },
      {
        "op": "set-path",
        "path": "$.normalizedResult",
        "value": {
          "content": "{\"answer\":\"yes\"}",
          "refusal": null,
          "finishReason": "stop",
          "toolCalls": null
        }
      }
    ]
  },
  "expected_finding_code": "PROVIDER_ERROR_AS_SUCCESS",
  "observation": {
    "adapterId": "openai-node",
    "fixtureId": "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
    "method": "POST",
    "path": "/v1/chat/completions",
    "headers": {
      "content-type": "application/json",
      "accept": "application/json"
    },
    "requestBody": {
      "model": "gpt-4o-mini",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ],
      "response_format": {
        "type": "json_schema",
        "json_schema": {
          "name": "answer",
          "strict": true,
          "schema": {
            "type": "object",
            "properties": {
              "answer": {
                "type": "string"
              }
            },
            "required": [
              "answer"
            ],
            "additionalProperties": false
          }
        }
      }
    },
    "responseStatus": 500,
    "responseBody": {
      "error": {
        "message": "Internal server error (synthetic).",
        "type": "server_error",
        "code": "internal_error"
      }
    },
    "normalizedResult": {
      "content": "{\"answer\":\"yes\"}",
      "refusal": null,
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/openai-provider-error-as-success-01.json

## 05_tests/fixtures/mutations/openai-schema-mode-swap-01.json

- SHA-256: `73f6d272850a078c401d4562f5e3cc3dad0a9b74c9025d3ba1884090b93b6101`
- Bytes: 1733

START FILE: 05_tests/fixtures/mutations/openai-schema-mode-swap-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "OPENAI-SCHEMA-MODE-SWAP-01",
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "mutation": "json-schema-to-json-object-swap",
  "description": "OpenAI: response_format.type json_schema replaced by json_object and the json_schema block dropped.",
  "basis": "capture-transform",
  "transform": {
    "op": "set-path",
    "path": "$.requestBody.response_format",
    "value": {
      "type": "json_object"
    }
  },
  "expected_finding_code": "MODE_SWAPPED",
  "observation": {
    "adapterId": "openai-node",
    "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
    "method": "POST",
    "path": "/v1/chat/completions",
    "headers": {
      "content-type": "application/json",
      "accept": "application/json"
    },
    "requestBody": {
      "model": "gpt-4o-mini",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ],
      "response_format": {
        "type": "json_object"
      }
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "gpt-4o-mini",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": "{\"answer\":\"yes\"}"
          },
          "finish_reason": "stop"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": "{\"answer\":\"yes\"}",
      "refusal": null,
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/openai-schema-mode-swap-01.json

## 05_tests/fixtures/mutations/openai-strict-flip-01.json

- SHA-256: `a5830d582c5f13efb6dd11688bcceaaecc2daf8b6e6c885b2ec55506582c842e`
- Bytes: 2044

START FILE: 05_tests/fixtures/mutations/openai-strict-flip-01.json
```json
{
  "schema_version": "provider-contract.mutation/v1",
  "mutation_id": "OPENAI-STRICT-FLIP-01",
  "adapter_id": "openai-node",
  "base_fixture_id": "OPENAI-JSONSCHEMA-BASIC-01",
  "mutation": "flip-strict",
  "description": "OpenAI: response_format.json_schema.strict flipped true -> false.",
  "basis": "capture-transform",
  "transform": {
    "op": "set-path",
    "path": "$.requestBody.response_format.json_schema.strict",
    "value": false
  },
  "expected_finding_code": "STRICT_FLIPPED",
  "observation": {
    "adapterId": "openai-node",
    "fixtureId": "OPENAI-JSONSCHEMA-BASIC-01",
    "method": "POST",
    "path": "/v1/chat/completions",
    "headers": {
      "content-type": "application/json",
      "accept": "application/json"
    },
    "requestBody": {
      "model": "gpt-4o-mini",
      "messages": [
        {
          "role": "user",
          "content": "Answer with JSON."
        }
      ],
      "response_format": {
        "type": "json_schema",
        "json_schema": {
          "name": "answer",
          "strict": false,
          "schema": {
            "type": "object",
            "properties": {
              "answer": {
                "type": "string"
              }
            },
            "required": [
              "answer"
            ],
            "additionalProperties": false
          }
        }
      }
    },
    "responseStatus": 200,
    "responseBody": {
      "id": "chatcmpl-synth-01",
      "object": "chat.completion",
      "created": 1700000000,
      "model": "gpt-4o-mini",
      "choices": [
        {
          "index": 0,
          "message": {
            "role": "assistant",
            "content": "{\"answer\":\"yes\"}"
          },
          "finish_reason": "stop"
        }
      ],
      "usage": {
        "prompt_tokens": 10,
        "completion_tokens": 5,
        "total_tokens": 15
      }
    },
    "normalizedResult": {
      "content": "{\"answer\":\"yes\"}",
      "refusal": null,
      "finishReason": "stop",
      "toolCalls": null
    }
  }
}
```
END FILE: 05_tests/fixtures/mutations/openai-strict-flip-01.json

## 05_tests/golden/litellm-zai.json

- SHA-256: `e37077d5212599fb72945fb543dffa401c9e3e2a828f353ae4c19ca5caa3e467`
- Bytes: 13851

START FILE: 05_tests/golden/litellm-zai.json
```json
{
  "schema_version": "provider-contract.golden/v1",
  "adapter_id": "litellm-zai",
  "sdk": {
    "name": "litellm",
    "version": "1.112.1"
  },
  "model_profile": "zai/glm-5.3",
  "syntheticResponses": {
    "LITELLM-ZAI-STRUCTURED-TEXT-01": {
      "status": 200,
      "body": {
        "id": "chatcmpl-synth-01",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "glm-5.3",
        "choices": [
          {
            "index": 0,
            "message": {
              "role": "assistant",
              "content": "{\"answer\":\"yes\"}"
            },
            "finish_reason": "stop"
          }
        ],
        "usage": {
          "prompt_tokens": 10,
          "completion_tokens": 5,
          "total_tokens": 15
        }
      }
    },
    "LITELLM-ZAI-TOOL-ARGS-01": {
      "status": 200,
      "body": {
        "id": "chatcmpl-synth-01",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "glm-5.3",
        "choices": [
          {
            "index": 0,
            "message": {
              "role": "assistant",
              "content": null,
              "tool_calls": [
                {
                  "id": "call_synth_01",
                  "type": "function",
                  "function": {
                    "name": "answer",
                    "arguments": "{\"answer\":\"yes\"}"
                  }
                }
              ]
            },
            "finish_reason": "tool_calls"
          }
        ],
        "usage": {
          "prompt_tokens": 10,
          "completion_tokens": 5,
          "total_tokens": 15
        }
      }
    },
    "LITELLM-ZAI-JSON-OBJECT-01": {
      "status": 200,
      "body": {
        "id": "chatcmpl-synth-01",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "glm-5.3",
        "choices": [
          {
            "index": 0,
            "message": {
              "role": "assistant",
              "content": "{\"answer\":\"yes\"}"
            },
            "finish_reason": "stop"
          }
        ],
        "usage": {
          "prompt_tokens": 10,
          "completion_tokens": 5,
          "total_tokens": 15
        }
      }
    },
    "LITELLM-ZAI-REFUSAL-01": {
      "status": 200,
      "body": {
        "id": "chatcmpl-synth-01",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "glm-5.3",
        "choices": [
          {
            "index": 0,
            "message": {
              "role": "assistant",
              "content": null,
              "refusal": "I can't help with that."
            },
            "finish_reason": "stop"
          }
        ],
        "usage": {
          "prompt_tokens": 10,
          "completion_tokens": 5,
          "total_tokens": 15
        }
      }
    },
    "LITELLM-ZAI-INCOMPLETE-01": {
      "status": 200,
      "body": {
        "id": "chatcmpl-synth-01",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "glm-5.3",
        "choices": [
          {
            "index": 0,
            "message": {
              "role": "assistant",
              "content": "{\"answer\":\"ye"
            },
            "finish_reason": "length"
          }
        ],
        "usage": {
          "prompt_tokens": 10,
          "completion_tokens": 5,
          "total_tokens": 15
        }
      }
    },
    "LITELLM-ZAI-EXPLICIT-UNSUPPORTED-400-01": {
      "status": 400,
      "body": {
        "error": {
          "message": "response_format of type json_schema is not supported for this model (synthetic).",
          "type": "invalid_request_error",
          "code": "unsupported_response_format"
        }
      }
    }
  },
  "contracts": {
    "LITELLM-ZAI-JSONSCHEMA-BASIC-01": {
      "method": "POST",
      "path": "/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "glm-5.3",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": true,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      },
      "notes": "Primary wire shape for the CONDITIONAL capability (ADR-001): response_format forwarded intact. T006 records which allowed resolution the pinned litellm actually produces."
    },
    "LITELLM-ZAI-JSONSCHEMA-NESTED-01": {
      "method": "POST",
      "path": "/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "glm-5.3",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "contact_summary",
            "strict": true,
            "schema": {
              "type": "object",
              "title": "ContactSummary",
              "description": "Synthetic nested contact summary used only for wire-contract checks.",
              "properties": {
                "name": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 80
                },
                "age": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 150
                },
                "address": {
                  "type": "object",
                  "properties": {
                    "city": {
                      "type": "string"
                    },
                    "postcode": {
                      "type": "string",
                      "minLength": 3,
                      "maxLength": 10
                    }
                  },
                  "required": [
                    "city"
                  ],
                  "additionalProperties": false
                },
                "tags": {
                  "type": "array",
                  "items": {
                    "type": "string"
                  },
                  "minItems": 0,
                  "maxItems": 5
                },
                "status": {
                  "type": "string",
                  "enum": [
                    "new",
                    "active",
                    "closed"
                  ]
                }
              },
              "required": [
                "name",
                "age",
                "address",
                "tags",
                "status"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "LITELLM-ZAI-JSONSCHEMA-STRICT-FALSE-01": {
      "method": "POST",
      "path": "/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "glm-5.3",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": false,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "LITELLM-ZAI-MODE-SWITCH-01": {
      "method": "POST",
      "path": "/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "glm-5.3",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_object"
        }
      }
    },
    "LITELLM-ZAI-RESPONSE-STRUCTURED-TEXT-01": {
      "method": "POST",
      "path": "/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "glm-5.3",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": true,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01": {
      "method": "POST",
      "path": "/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "glm-5.3",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "tools": [
          {
            "type": "function",
            "function": {
              "name": "answer",
              "description": "Return the answer as JSON.",
              "parameters": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              }
            }
          }
        ],
        "tool_choice": {
          "type": "function",
          "function": {
            "name": "answer"
          }
        }
      },
      "notes": "T006 verifies the exact tools/tool_choice wire shape against litellm 1.112.1."
    },
    "LITELLM-ZAI-RESPONSE-JSON-OBJECT-01": {
      "method": "POST",
      "path": "/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "glm-5.3",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_object"
        }
      }
    },
    "LITELLM-ZAI-BOUNDARY-REFUSAL-01": {
      "method": "POST",
      "path": "/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "glm-5.3",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": true,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "LITELLM-ZAI-BOUNDARY-INCOMPLETE-01": {
      "method": "POST",
      "path": "/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "glm-5.3",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": true,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "LITELLM-ZAI-BOUNDARY-EXPLICIT-UNSUPPORTED-01": {
      "method": "POST",
      "path": "/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "glm-5.3",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": true,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      },
      "notes": "Request side is the normal json_schema request; the EXPLICIT_UNSUPPORTED resolution is carried by the synthetic 400 response."
    }
  }
}
```
END FILE: 05_tests/golden/litellm-zai.json

## 05_tests/golden/openai-node.json

- SHA-256: `a44979f200c04dbd1ca6423f7c6cb613182856cffa832bfed05709e0927aeeec`
- Bytes: 13474

START FILE: 05_tests/golden/openai-node.json
```json
{
  "schema_version": "provider-contract.golden/v1",
  "adapter_id": "openai-node",
  "sdk": {
    "name": "openai",
    "version": "7.69.0"
  },
  "model_profile": "gpt-4o-mini",
  "syntheticResponses": {
    "OPENAI-STRUCTURED-TEXT-01": {
      "status": 200,
      "body": {
        "id": "chatcmpl-synth-01",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "gpt-4o-mini",
        "choices": [
          {
            "index": 0,
            "message": {
              "role": "assistant",
              "content": "{\"answer\":\"yes\"}"
            },
            "finish_reason": "stop"
          }
        ],
        "usage": {
          "prompt_tokens": 10,
          "completion_tokens": 5,
          "total_tokens": 15
        }
      }
    },
    "OPENAI-TOOL-ARGS-01": {
      "status": 200,
      "body": {
        "id": "chatcmpl-synth-01",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "gpt-4o-mini",
        "choices": [
          {
            "index": 0,
            "message": {
              "role": "assistant",
              "content": null,
              "tool_calls": [
                {
                  "id": "call_synth_01",
                  "type": "function",
                  "function": {
                    "name": "answer",
                    "arguments": "{\"answer\":\"yes\"}"
                  }
                }
              ]
            },
            "finish_reason": "tool_calls"
          }
        ],
        "usage": {
          "prompt_tokens": 10,
          "completion_tokens": 5,
          "total_tokens": 15
        }
      }
    },
    "OPENAI-JSON-OBJECT-01": {
      "status": 200,
      "body": {
        "id": "chatcmpl-synth-01",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "gpt-4o-mini",
        "choices": [
          {
            "index": 0,
            "message": {
              "role": "assistant",
              "content": "{\"answer\":\"yes\"}"
            },
            "finish_reason": "stop"
          }
        ],
        "usage": {
          "prompt_tokens": 10,
          "completion_tokens": 5,
          "total_tokens": 15
        }
      }
    },
    "OPENAI-REFUSAL-01": {
      "status": 200,
      "body": {
        "id": "chatcmpl-synth-01",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "gpt-4o-mini",
        "choices": [
          {
            "index": 0,
            "message": {
              "role": "assistant",
              "content": null,
              "refusal": "I can't help with that."
            },
            "finish_reason": "stop"
          }
        ],
        "usage": {
          "prompt_tokens": 10,
          "completion_tokens": 5,
          "total_tokens": 15
        }
      }
    },
    "OPENAI-INCOMPLETE-01": {
      "status": 200,
      "body": {
        "id": "chatcmpl-synth-01",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "gpt-4o-mini",
        "choices": [
          {
            "index": 0,
            "message": {
              "role": "assistant",
              "content": "{\"answer\":\"ye"
            },
            "finish_reason": "length"
          }
        ],
        "usage": {
          "prompt_tokens": 10,
          "completion_tokens": 5,
          "total_tokens": 15
        }
      }
    },
    "OPENAI-PROVIDER-ERROR-500-01": {
      "status": 500,
      "body": {
        "error": {
          "message": "Internal server error (synthetic).",
          "type": "server_error",
          "code": "internal_error"
        }
      }
    }
  },
  "contracts": {
    "OPENAI-JSONSCHEMA-BASIC-01": {
      "method": "POST",
      "path": "/v1/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "gpt-4o-mini",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": true,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "OPENAI-JSONSCHEMA-NESTED-01": {
      "method": "POST",
      "path": "/v1/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "gpt-4o-mini",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "contact_summary",
            "strict": true,
            "schema": {
              "type": "object",
              "title": "ContactSummary",
              "description": "Synthetic nested contact summary used only for wire-contract checks.",
              "properties": {
                "name": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 80
                },
                "age": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 150
                },
                "address": {
                  "type": "object",
                  "properties": {
                    "city": {
                      "type": "string"
                    },
                    "postcode": {
                      "type": "string",
                      "minLength": 3,
                      "maxLength": 10
                    }
                  },
                  "required": [
                    "city"
                  ],
                  "additionalProperties": false
                },
                "tags": {
                  "type": "array",
                  "items": {
                    "type": "string"
                  },
                  "minItems": 0,
                  "maxItems": 5
                },
                "status": {
                  "type": "string",
                  "enum": [
                    "new",
                    "active",
                    "closed"
                  ]
                }
              },
              "required": [
                "name",
                "age",
                "address",
                "tags",
                "status"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "OPENAI-JSONSCHEMA-STRICT-FALSE-01": {
      "method": "POST",
      "path": "/v1/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "gpt-4o-mini",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": false,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "OPENAI-MODE-SWITCH-01": {
      "method": "POST",
      "path": "/v1/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "gpt-4o-mini",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_object"
        }
      }
    },
    "OPENAI-RESPONSE-STRUCTURED-TEXT-01": {
      "method": "POST",
      "path": "/v1/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "gpt-4o-mini",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": true,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "OPENAI-RESPONSE-TOOL-ARGS-01": {
      "method": "POST",
      "path": "/v1/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "gpt-4o-mini",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "tools": [
          {
            "type": "function",
            "function": {
              "name": "answer",
              "description": "Return the answer as JSON.",
              "parameters": {
                "type": "object",
                "properties": {
                  "answer": {
                    "type": "string"
                  }
                },
                "required": [
                  "answer"
                ],
                "additionalProperties": false
              },
              "strict": true
            }
          }
        ],
        "tool_choice": {
          "type": "function",
          "function": {
            "name": "answer"
          }
        }
      },
      "notes": "T004 verifies the exact tools/tool_choice wire shape against openai 7.69.0."
    },
    "OPENAI-RESPONSE-JSON-OBJECT-01": {
      "method": "POST",
      "path": "/v1/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "gpt-4o-mini",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_object"
        }
      }
    },
    "OPENAI-BOUNDARY-REFUSAL-01": {
      "method": "POST",
      "path": "/v1/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "gpt-4o-mini",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": true,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "OPENAI-BOUNDARY-INCOMPLETE-01": {
      "method": "POST",
      "path": "/v1/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "gpt-4o-mini",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": true,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    },
    "OPENAI-BOUNDARY-PROVIDER-ERROR-01": {
      "method": "POST",
      "path": "/v1/chat/completions",
      "headers": {
        "content-type": "application/json",
        "accept": "application/json"
      },
      "body": {
        "model": "gpt-4o-mini",
        "messages": [
          {
            "role": "user",
            "content": "Answer with JSON."
          }
        ],
        "response_format": {
          "type": "json_schema",
          "json_schema": {
            "name": "answer",
            "strict": true,
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        }
      }
    }
  }
}
```
END FILE: 05_tests/golden/openai-node.json

## 05_tests/golden/vercel-ai-anthropic.json

- SHA-256: `76262dd9a019c50b14d4675625235ad7f67bd6dd67081689dad7afbad1a4513b`
- Bytes: 13930

START FILE: 05_tests/golden/vercel-ai-anthropic.json
```json
{
  "schema_version": "provider-contract.golden/v1",
  "adapter_id": "vercel-ai-anthropic",
  "sdk": {
    "name": "@ai-sdk/anthropic",
    "version": "4.0.114"
  },
  "model_profile": "claude-sonnet-4-5-20250929",
  "syntheticResponses": {
    "ANTHROPIC-STRUCTURED-TEXT-01": {
      "status": 200,
      "body": {
        "id": "msg_synth_01",
        "type": "message",
        "role": "assistant",
        "model": "claude-sonnet-4-5-20250929",
        "content": [
          {
            "type": "text",
            "text": "{\"answer\":\"yes\"}"
          }
        ],
        "stop_reason": "end_turn",
        "usage": {
          "input_tokens": 10,
          "output_tokens": 5
        }
      }
    },
    "ANTHROPIC-TOOL-RESPONSE-01": {
      "status": 200,
      "body": {
        "id": "msg_synth_01",
        "type": "message",
        "role": "assistant",
        "model": "claude-sonnet-4-5-20250929",
        "content": [
          {
            "type": "tool_use",
            "id": "toolu_synth_01",
            "name": "json",
            "input": {
              "answer": "yes"
            }
          }
        ],
        "stop_reason": "tool_use",
        "usage": {
          "input_tokens": 10,
          "output_tokens": 5
        }
      }
    },
    "ANTHROPIC-JSON-OBJECT-01": {
      "status": 200,
      "body": {
        "id": "msg_synth_01",
        "type": "message",
        "role": "assistant",
        "model": "claude-sonnet-4-5-20250929",
        "content": [
          {
            "type": "text",
            "text": "{\"answer\":\"yes\"}"
          }
        ],
        "stop_reason": "end_turn",
        "usage": {
          "input_tokens": 10,
          "output_tokens": 5
        }
      }
    },
    "ANTHROPIC-REFUSAL-01": {
      "status": 200,
      "body": {
        "id": "msg_synth_01",
        "type": "message",
        "role": "assistant",
        "model": "claude-sonnet-4-5-20250929",
        "content": [
          {
            "type": "text",
            "text": "I can't help with that."
          }
        ],
        "stop_reason": "refusal",
        "usage": {
          "input_tokens": 10,
          "output_tokens": 5
        }
      }
    },
    "ANTHROPIC-INCOMPLETE-01": {
      "status": 200,
      "body": {
        "id": "msg_synth_01",
        "type": "message",
        "role": "assistant",
        "model": "claude-sonnet-4-5-20250929",
        "content": [
          {
            "type": "text",
            "text": "{\"answer\":\"ye"
          }
        ],
        "stop_reason": "max_tokens",
        "usage": {
          "input_tokens": 10,
          "output_tokens": 5
        }
      }
    },
    "ANTHROPIC-PROVIDER-ERROR-429-01": {
      "status": 429,
      "body": {
        "type": "error",
        "error": {
          "type": "rate_limit_error",
          "message": "Rate limit exceeded (synthetic)."
        }
      }
    }
  },
  "contracts": {
    "ANTHROPIC-JSONSCHEMA-BASIC-01": {
      "method": "POST",
      "path": "/v1/messages",
      "headers": {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01"
      },
      "absentHeaders": [
        "anthropic-beta"
      ],
      "body": {
        "model": "claude-sonnet-4-5-20250929",
        "max_tokens": 64000,
        "output_config": {
          "format": {
            "type": "json_schema",
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        },
        "messages": [
          {
            "role": "user",
            "content": [
              {
                "type": "text",
                "text": "Answer with JSON."
              }
            ]
          }
        ]
      },
      "notes": "max_tokens 64000 is the pinned SDK default observed in S0."
    },
    "ANTHROPIC-JSONSCHEMA-NESTED-01": {
      "method": "POST",
      "path": "/v1/messages",
      "headers": {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01"
      },
      "absentHeaders": [
        "anthropic-beta"
      ],
      "body": {
        "model": "claude-sonnet-4-5-20250929",
        "max_tokens": 64000,
        "output_config": {
          "format": {
            "type": "json_schema",
            "schema": {
              "type": "object",
              "title": "ContactSummary",
              "description": "Synthetic nested contact summary used only for wire-contract checks.",
              "properties": {
                "name": {
                  "type": "string",
                  "description": "min length: 1; max length: 80."
                },
                "age": {
                  "type": "integer",
                  "description": "minimum: 0; maximum: 150."
                },
                "address": {
                  "type": "object",
                  "properties": {
                    "city": {
                      "type": "string"
                    },
                    "postcode": {
                      "type": "string",
                      "description": "min length: 3; max length: 10."
                    }
                  },
                  "required": [
                    "city"
                  ],
                  "additionalProperties": false
                },
                "tags": {
                  "type": "array",
                  "items": {
                    "type": "string"
                  },
                  "description": "min items: 0; max items: 5."
                },
                "status": {
                  "type": "string",
                  "enum": [
                    "new",
                    "active",
                    "closed"
                  ]
                }
              },
              "required": [
                "name",
                "age",
                "address",
                "tags",
                "status"
              ],
              "additionalProperties": false
            }
          }
        },
        "messages": [
          {
            "role": "user",
            "content": [
              {
                "type": "text",
                "text": "Answer with JSON."
              }
            ]
          }
        ]
      },
      "notes": "ADR-006: @ai-sdk/anthropic 4.0.114 sanitizeJsonSchema folds constraint keywords (minLength/maxLength/minimum/maximum/minItems/maxItems) into synthetic description strings and drops the keywords from the wire schema; the D6 verbatim-schema prediction is falsified for this fixture. Intent schema unchanged."
    },
    "ANTHROPIC-JSONSCHEMA-STRICT-FALSE-01": {
      "method": "POST",
      "path": "/v1/messages",
      "headers": {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01"
      },
      "absentHeaders": [
        "anthropic-beta"
      ],
      "body": {
        "model": "claude-sonnet-4-5-20250929",
        "max_tokens": 64000,
        "output_config": {
          "format": {
            "type": "json_schema",
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        },
        "messages": [
          {
            "role": "user",
            "content": [
              {
                "type": "text",
                "text": "Answer with JSON."
              }
            ]
          }
        ]
      },
      "notes": "Anthropic native output_config carries no strict wire field; strict:false is satisfiable with no strictness expressed. strict:true for this adapter is an open T005 question (see decisions.md D5) and is not asserted here."
    },
    "ANTHROPIC-MODE-SWITCH-01": null,
    "ANTHROPIC-RESPONSE-STRUCTURED-TEXT-01": {
      "method": "POST",
      "path": "/v1/messages",
      "headers": {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01"
      },
      "absentHeaders": [
        "anthropic-beta"
      ],
      "body": {
        "model": "claude-sonnet-4-5-20250929",
        "max_tokens": 64000,
        "output_config": {
          "format": {
            "type": "json_schema",
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        },
        "messages": [
          {
            "role": "user",
            "content": [
              {
                "type": "text",
                "text": "Answer with JSON."
              }
            ]
          }
        ]
      }
    },
    "ANTHROPIC-JSONTOOL-HEADER-NEG-01": {
      "method": "POST",
      "path": "/v1/messages",
      "headers": {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01"
      },
      "absentHeaders": [
        "anthropic-beta"
      ],
      "body": {
        "model": "claude-sonnet-4-5-20250929",
        "max_tokens": 64000,
        "tools": [
          {
            "name": "json",
            "description": "Respond with a JSON object.",
            "input_schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        ],
        "tool_choice": {
          "type": "any",
          "disable_parallel_tool_use": true
        },
        "messages": [
          {
            "role": "user",
            "content": [
              {
                "type": "text",
                "text": "Answer with JSON."
              }
            ]
          }
        ]
      },
      "notes": "PROJECT_BOOK.md §7.2 example fixture. ADR-005: the pinned SDK's jsonTool path uses its own fixed tool named \"json\" (description \"Respond with a JSON object.\") forced via tool_choice {type: \"any\", disable_parallel_tool_use: true}; the D6 prediction (tool \"answer\" / tool_choice {type: \"tool\", name: \"answer\"}) is falsified for @ai-sdk/anthropic 4.0.114. The beta-header rule (no anthropic-beta on jsonTool) still holds and is the point of this fixture."
    },
    "ANTHROPIC-RESPONSE-JSON-OBJECT-01": null,
    "ANTHROPIC-BOUNDARY-REFUSAL-01": {
      "method": "POST",
      "path": "/v1/messages",
      "headers": {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01"
      },
      "absentHeaders": [
        "anthropic-beta"
      ],
      "body": {
        "model": "claude-sonnet-4-5-20250929",
        "max_tokens": 64000,
        "output_config": {
          "format": {
            "type": "json_schema",
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        },
        "messages": [
          {
            "role": "user",
            "content": [
              {
                "type": "text",
                "text": "Answer with JSON."
              }
            ]
          }
        ]
      }
    },
    "ANTHROPIC-BOUNDARY-INCOMPLETE-01": {
      "method": "POST",
      "path": "/v1/messages",
      "headers": {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01"
      },
      "absentHeaders": [
        "anthropic-beta"
      ],
      "body": {
        "model": "claude-sonnet-4-5-20250929",
        "max_tokens": 64000,
        "output_config": {
          "format": {
            "type": "json_schema",
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        },
        "messages": [
          {
            "role": "user",
            "content": [
              {
                "type": "text",
                "text": "Answer with JSON."
              }
            ]
          }
        ]
      }
    },
    "ANTHROPIC-BOUNDARY-PROVIDER-ERROR-01": {
      "method": "POST",
      "path": "/v1/messages",
      "headers": {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01"
      },
      "absentHeaders": [
        "anthropic-beta"
      ],
      "body": {
        "model": "claude-sonnet-4-5-20250929",
        "max_tokens": 64000,
        "output_config": {
          "format": {
            "type": "json_schema",
            "schema": {
              "type": "object",
              "properties": {
                "answer": {
                  "type": "string"
                }
              },
              "required": [
                "answer"
              ],
              "additionalProperties": false
            }
          }
        },
        "messages": [
          {
            "role": "user",
            "content": [
              {
                "type": "text",
                "text": "Answer with JSON."
              }
            ]
          }
        ]
      }
    }
  }
}
```
END FILE: 05_tests/golden/vercel-ai-anthropic.json

## 05_tests/contract/determinism.contract.test.ts

- SHA-256: `fe6d24f2f3c01f181ed2396c7eb4a32fc66db1991f85156289416870a2388c47`
- Bytes: 1533

START FILE: 05_tests/contract/determinism.contract.test.ts
```ts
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
```
END FILE: 05_tests/contract/determinism.contract.test.ts

## 05_tests/contract/mutations.contract.test.ts

- SHA-256: `c27bba8316a073121c0b7bfa3141ac4ee626253de728e30554b17490f8c23b7c`
- Bytes: 2573

START FILE: 05_tests/contract/mutations.contract.test.ts
```ts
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
```
END FILE: 05_tests/contract/mutations.contract.test.ts

## 05_tests/contract/oracle.contract.test.ts

- SHA-256: `758f1fe7d79671475d4e15a9e871e9fc7fcba4295c2a1bdd031e95b780b4fbec`
- Bytes: 4012

START FILE: 05_tests/contract/oracle.contract.test.ts
```ts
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
```
END FILE: 05_tests/contract/oracle.contract.test.ts

