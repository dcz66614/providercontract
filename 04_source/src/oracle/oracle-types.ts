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
