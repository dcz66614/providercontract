/**
 * P040 ProviderContract — browser-safe report import validation (T010).
 *
 * Mirrors the structural checks of `validateReport` in
 * `src/report/report.ts` without any Node dependency: JSON.parse plus
 * structural validation only. Imported content is never executed,
 * never passed to eval / Function / script injection, and never
 * fetched from anywhere (PROJECT_BOOK.md §5.2, §12).
 */

import type { FixtureVerdict, RunReportLike } from "./types.js";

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

/** Header names that must never appear in a stored observation (§7.4). */
export const FORBIDDEN_HEADER_NAMES: ReadonlySet<string> = new Set([
  "authorization",
  "cookie",
  "x-api-key",
  "api-key",
  "proxy-authorization",
]);

export interface ImportValidation {
  ok: boolean;
  errors: string[];
  report: RunReportLike | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Worst-verdict rule: any violation fails the run; N/A and EXPECTED_UNSUPPORTED never fail it. */
export function overallStatus(
  verdicts: FixtureVerdict[],
): FixtureVerdict {
  let sawHarnessError = false;
  let sawInconclusive = false;
  for (const verdict of verdicts) {
    if (verdict === "CONTRACT_VIOLATION") return "CONTRACT_VIOLATION";
    if (verdict === "HARNESS_ERROR") sawHarnessError = true;
    if (verdict === "INCONCLUSIVE") sawInconclusive = true;
  }
  if (sawHarnessError) return "HARNESS_ERROR";
  if (sawInconclusive) return "INCONCLUSIVE";
  return "PASS";
}

/**
 * Parse and structurally validate a report JSON string. Returns the
 * typed report on success; on failure `report` is null and `errors`
 * lists every structural problem found (fail-closed: any error rejects
 * the whole import).
 */
export function parseAndValidateReport(text: string): ImportValidation {
  const errors: string[] = [];
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (error) {
    return {
      ok: false,
      errors: [`Invalid JSON: ${error instanceof Error ? error.message : String(error)}`],
      report: null,
    };
  }
  if (!isRecord(value)) {
    return { ok: false, errors: ["Report must be a JSON object"], report: null };
  }
  if (value["schema_version"] !== "provider-contract.report/v1") {
    errors.push(
      `schema_version must be "provider-contract.report/v1" (got ${JSON.stringify(value["schema_version"])})`,
    );
  }
  if (value["kind"] !== "run") {
    errors.push(`kind must be "run" for a run report (got ${JSON.stringify(value["kind"])})`);
  }
  if (typeof value["run_id"] !== "string" || value["run_id"].length === 0) {
    errors.push("run_id must be a non-empty string");
  }
  if (typeof value["generatedAtUtc"] !== "string" || Number.isNaN(Date.parse(value["generatedAtUtc"]))) {
    errors.push("generatedAtUtc must be an ISO-8601 timestamp string");
  }
  if (value["suite"] !== "core" && value["suite"] !== "mutations") {
    errors.push(`suite must be "core" or "mutations" (got ${JSON.stringify(value["suite"])})`);
  }
  if (!Array.isArray(value["results"])) {
    errors.push("results must be an array");
    return { ok: false, errors, report: null };
  }
  const results = value["results"] as unknown[];
  const seen = new Set<string>();
  const verdicts: FixtureVerdict[] = [];
  results.forEach((entry, index) => {
    const where = `results[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${where}: entry must be an object`);
      return;
    }
    if (entry["schema_version"] !== "provider-contract.report/v1") {
      errors.push(`${where}.schema_version must be "provider-contract.report/v1"`);
    }
    if (typeof entry["fixture_id"] !== "string" || entry["fixture_id"].length === 0) {
      errors.push(`${where}.fixture_id must be a non-empty string`);
    }
    if (!VALID_VERDICTS.has(String(entry["status"]))) {
      errors.push(`${where}.status must be a valid verdict`);
    } else {
      verdicts.push(entry["status"] as FixtureVerdict);
    }
    const adapter = entry["adapter"];
    if (
      !isRecord(adapter) ||
      typeof adapter["id"] !== "string" ||
      typeof adapter["sdk_version"] !== "string"
    ) {
      errors.push(`${where}.adapter must be { id, sdk_version } strings`);
    }
    if (!Array.isArray(entry["findings"])) {
      errors.push(`${where}.findings must be an array`);
    } else {
      entry["findings"].forEach((finding, findingIndex) => {
        const fwhere = `${where}.findings[${findingIndex}]`;
        if (!isRecord(finding)) {
          errors.push(`${fwhere}: finding must be an object`);
          return;
        }
        for (const field of ["code", "path", "expected"]) {
          if (typeof finding[field] !== "string" || (finding[field] as string).length === 0) {
            errors.push(`${fwhere}.${field} must be a non-empty string`);
          }
        }
        if (!VALID_DIFF_KINDS.has(String(finding["kind"]))) {
          errors.push(`${fwhere}.kind must be one of MISSING, UNEXPECTED, VALUE_CHANGED, TYPE_CHANGED`);
        }
        if (finding["actual"] !== null && typeof finding["actual"] !== "string") {
          errors.push(`${fwhere}.actual must be a string or null`);
        }
        if (finding["fixture_id"] !== entry["fixture_id"]) {
          errors.push(`${fwhere}.fixture_id must match the enclosing entry`);
        }
        if (finding["adapter_id"] !== (isRecord(adapter) ? adapter["id"] : undefined)) {
          errors.push(`${fwhere}.adapter_id must match the enclosing entry adapter`);
        }
      });
    }
    const key =
      typeof entry["mutation_id"] === "string"
        ? `mutation:${entry["mutation_id"]}`
        : `fixture:${String(entry["fixture_id"])}`;
    if (seen.has(key)) errors.push(`${where}: duplicate entry "${key}"`);
    seen.add(key);
    if (entry["observation"] !== undefined && entry["observation"] !== null) {
      const observation = entry["observation"];
      if (isRecord(observation) && isRecord(observation["headers"])) {
        for (const name of Object.keys(observation["headers"])) {
          if (FORBIDDEN_HEADER_NAMES.has(name.toLowerCase())) {
            errors.push(`${where}.observation.headers: credential header "${name}" must never be stored`);
          }
        }
      }
    }
    if (entry["verdict"] !== undefined) {
      const verdict = entry["verdict"];
      if (!isRecord(verdict)) {
        errors.push(`${where}.verdict must be an object`);
      } else if (
        verdict["fixtureId"] !== entry["fixture_id"] ||
        verdict["verdict"] !== entry["status"]
      ) {
        errors.push(`${where}.verdict must agree with fixture_id and status`);
      }
    }
  });
  // Summary counts must recompute from results.
  const summary = value["summary"];
  const derived = {
    total: verdicts.length,
    pass: verdicts.filter((v) => v === "PASS").length,
    contractViolation: verdicts.filter((v) => v === "CONTRACT_VIOLATION").length,
    expectedUnsupported: verdicts.filter((v) => v === "EXPECTED_UNSUPPORTED").length,
    notApplicable: verdicts.filter((v) => v === "NOT_APPLICABLE").length,
    harnessError: verdicts.filter((v) => v === "HARNESS_ERROR").length,
    inconclusive: verdicts.filter((v) => v === "INCONCLUSIVE").length,
  };
  if (!isRecord(summary)) {
    errors.push("summary must be an object");
  } else {
    for (const key of Object.keys(derived) as Array<keyof typeof derived>) {
      if (summary[key] !== derived[key]) {
        errors.push(`summary.${key} is ${JSON.stringify(summary[key])}, recomputed ${derived[key]} from results`);
      }
    }
  }
  if (value["status"] !== overallStatus(verdicts)) {
    errors.push(
      `status is ${JSON.stringify(value["status"])}, expected ${overallStatus(verdicts)} (worst verdict across results)`,
    );
  }
  if (errors.length > 0) {
    return { ok: false, errors, report: null };
  }
  return { ok: true, errors: [], report: value as unknown as RunReportLike };
}
