/**
 * P040 ProviderContract — deterministic JSON / Header diff (T010).
 *
 * Pure, browser-safe differ used by the cell detail view. Compares
 * the frozen golden request body against the captured actual request
 * body with the book §6.3 rules: object keys order-insensitive,
 * arrays order-sensitive, types strictly distinguished (`1` !== `"1"`).
 * Diff kinds are exactly the book §5.2 set: MISSING / UNEXPECTED /
 * VALUE_CHANGED / TYPE_CHANGED. Header names compare case-insensitively.
 */

import type { DiffKind } from "../core/types.js";

export interface JsonDiffRow {
  path: string;
  kind: DiffKind;
  expected: string;
  actual: string;
}

export interface HeaderDiffRow {
  name: string;
  expected: string | null;
  actual: string | null;
  result: "MATCH" | "MISSING" | "UNEXPECTED" | "VALUE_CHANGED";
}

function display(value: unknown): string {
  if (value === undefined) return "(absent)";
  return JSON.stringify(value) ?? String(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Recursive JSON diff between an expected and an actual value. */
export function diffJson(
  expected: unknown,
  actual: unknown,
  path = "$",
  rows: JsonDiffRow[] = [],
): JsonDiffRow[] {
  if (expected === undefined) {
    if (actual !== undefined) {
      rows.push({ path, kind: "UNEXPECTED", expected: "(absent)", actual: display(actual) });
    }
    return rows;
  }
  if (actual === undefined) {
    rows.push({ path, kind: "MISSING", expected: display(expected), actual: "(absent)" });
    return rows;
  }
  if (typeof expected !== typeof actual) {
    rows.push({ path, kind: "TYPE_CHANGED", expected: display(expected), actual: display(actual) });
    return rows;
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    const max = Math.max(expected.length, actual.length);
    for (let i = 0; i < max; i += 1) {
      diffJson(expected[i], actual[i], `${path}[${i}]`, rows);
    }
    return rows;
  }
  if (isRecord(expected) && isRecord(actual)) {
    const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort();
    for (const key of keys) {
      diffJson(expected[key], actual[key], `${path}.${key}`, rows);
    }
    return rows;
  }
  if (expected !== actual) {
    rows.push({ path, kind: "VALUE_CHANGED", expected: display(expected), actual: display(actual) });
  }
  return rows;
}

/**
 * Header diff. `expectedPresent` maps lower-cased names to exact values;
 * `expectedAbsent` lists names that must not be sent. Actual names are
 * lower-cased before comparison (book §5.2: header names case-insensitive,
 * values strict).
 */
export function diffHeaders(
  expectedPresent: Record<string, string>,
  expectedAbsent: string[],
  actual: Record<string, string>,
): HeaderDiffRow[] {
  const actualLower: Record<string, string> = {};
  for (const [name, value] of Object.entries(actual)) {
    actualLower[name.toLowerCase()] = value;
  }
  const rows: HeaderDiffRow[] = [];
  const seen = new Set<string>();
  for (const [name, value] of Object.entries(expectedPresent)) {
    const lower = name.toLowerCase();
    seen.add(lower);
    if (!(lower in actualLower)) {
      rows.push({ name: lower, expected: value, actual: null, result: "MISSING" });
    } else if (actualLower[lower] !== value) {
      rows.push({ name: lower, expected: value, actual: actualLower[lower] ?? null, result: "VALUE_CHANGED" });
    } else {
      rows.push({ name: lower, expected: value, actual: actualLower[lower] ?? null, result: "MATCH" });
    }
  }
  for (const name of expectedAbsent) {
    const lower = name.toLowerCase();
    seen.add(lower);
    if (lower in actualLower) {
      rows.push({ name: lower, expected: "(absent)", actual: actualLower[lower] ?? null, result: "UNEXPECTED" });
    } else {
      rows.push({ name: lower, expected: "(absent)", actual: null, result: "MATCH" });
    }
  }
  for (const [name, value] of Object.entries(actualLower)) {
    if (!seen.has(name)) {
      rows.push({ name, expected: null, actual: value, result: "UNEXPECTED" });
    }
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}
