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
