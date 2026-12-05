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
