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

