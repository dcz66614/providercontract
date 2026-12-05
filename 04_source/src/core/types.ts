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
