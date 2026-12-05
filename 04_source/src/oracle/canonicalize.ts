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
