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
