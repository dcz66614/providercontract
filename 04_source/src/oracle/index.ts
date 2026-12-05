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
