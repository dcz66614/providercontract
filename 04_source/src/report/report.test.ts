/**
 * P040 ProviderContract — report module tests (T009).
 *
 * `npm run test:cli`
 *
 * Pure-function coverage: verdict summaries, overall status, run
 * report building, JSON round-trip hash stability, `verify-report`
 * validation (including tamper detection), report comparison, Markdown
 * rendering, and JSON + Markdown file writing. All fixtures here are
 * synthetic; no SDK, no network, no filesystem beyond a temp dir.
 */

import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { OracleVerdict } from "../oracle/oracle.js";
import type { Finding, FixtureVerdict, WireObservation } from "../core/types.js";
import {
  buildReportEntry,
  buildRunReport,
  diffReports,
  overallStatus,
  recomputeRunHash,
  renderMarkdownReport,
  reportSelfHash,
  serializeReport,
  summarizeVerdicts,
  validateReport,
  writeReportFiles,
  type ReportAdapter,
  type RunReport,
  type RunReportEntry,
} from "./report.js";

function finding(
  fixtureId: string,
  adapterId: string,
  code = "PARAM_DROPPED",
): Finding {
  return {
    code,
    path: "$.response_format",
    kind: "MISSING",
    expected: "explicit unsupported or supported fallback",
    actual: null,
    fixture_id: fixtureId,
    adapter_id: adapterId,
  };
}

function verdict(
  fixtureId: string,
  adapterId: string,
  status: FixtureVerdict,
  findings: Finding[] = [],
  mode: "json_schema" | "json_object" | "json_tool" = "json_schema",
): OracleVerdict {
  return {
    fixtureId,
    adapterId,
    mode,
    verdict: status,
    findings,
    normalizedCategory: status === "PASS" ? "STRUCTURED_TEXT" : null,
    adapterClaim: status === "PASS" ? "STRUCTURED_TEXT" : null,
    resolution: null,
    canonical: "",
  };
}

function observation(
  fixtureId: string,
  adapterId: string,
): WireObservation {
  return {
    adapterId,
    fixtureId,
    method: "POST",
    path: "/v1/chat/completions",
    headers: { "content-type": "application/json" },
    requestBody: { model: "gpt-4o-mini" },
    responseStatus: 200,
    responseBody: { id: "chatcmpl-synthetic" },
    normalizedResult: { content: '{"answer":"yes"}' },
  };
}

const ADAPTERS: ReportAdapter[] = [
  { id: "openai-node", sdkName: "openai", sdkVersion: "7.69.0" },
  { id: "vercel-ai-anthropic", sdkName: "@ai-sdk/anthropic", sdkVersion: "4.0.114" },
];

function sampleReport(): RunReport {
  const generatedAtUtc = "2026-12-04T09:00:00.000Z";
  const entries: RunReportEntry[] = [
    buildReportEntry({
      verdict: verdict("OPENAI-JSONSCHEMA-BASIC-01", "openai-node", "PASS"),
      sdkVersion: "7.69.0",
      observation: observation("OPENAI-JSONSCHEMA-BASIC-01", "openai-node"),
      durationMs: 120,
      runId: "pc-core-sample",
      generatedAtUtc,
    }),
    buildReportEntry({
      verdict: verdict(
        "OPENAI-DROP-01",
        "openai-node",
        "CONTRACT_VIOLATION",
        [finding("OPENAI-DROP-01", "openai-node")],
      ),
      sdkVersion: "7.69.0",
      observation: observation("OPENAI-DROP-01", "openai-node"),
      durationMs: 95,
      runId: "pc-core-sample",
      generatedAtUtc,
    }),
    buildReportEntry({
      verdict: verdict("ANTHROPIC-JSONOBJECT-01", "vercel-ai-anthropic", "NOT_APPLICABLE", [], "json_object"),
      sdkVersion: "4.0.114",
      observation: null,
      durationMs: 0,
      runId: "pc-core-sample",
      generatedAtUtc,
    }),
  ];
  return buildRunReport({
    suite: "core",
    runId: "pc-core-sample",
    generatedAtUtc,
    adapters: ADAPTERS,
    durationMs: 215,
    entries,
  });
}

describe("summarizeVerdicts / overallStatus", () => {
  it("counts every verdict class", () => {
    const summary = summarizeVerdicts([
      { verdict: "PASS" },
      { verdict: "PASS" },
      { verdict: "CONTRACT_VIOLATION" },
      { verdict: "EXPECTED_UNSUPPORTED" },
      { verdict: "NOT_APPLICABLE" },
      { verdict: "HARNESS_ERROR" },
      { verdict: "INCONCLUSIVE" },
    ]);
    expect(summary).toEqual({
      total: 7,
      pass: 2,
      contractViolation: 1,
      expectedUnsupported: 1,
      notApplicable: 1,
      harnessError: 1,
      inconclusive: 1,
    });
  });

  it("worst verdict wins; N/A and EXPECTED_UNSUPPORTED never fail a run", () => {
    expect(overallStatus([{ verdict: "PASS" }, { verdict: "NOT_APPLICABLE" }])).toBe("PASS");
    expect(
      overallStatus([{ verdict: "PASS" }, { verdict: "EXPECTED_UNSUPPORTED" }]),
    ).toBe("PASS");
    expect(
      overallStatus([{ verdict: "PASS" }, { verdict: "INCONCLUSIVE" }]),
    ).toBe("INCONCLUSIVE");
    expect(
      overallStatus([{ verdict: "INCONCLUSIVE" }, { verdict: "HARNESS_ERROR" }]),
    ).toBe("HARNESS_ERROR");
    expect(
      overallStatus([{ verdict: "HARNESS_ERROR" }, { verdict: "CONTRACT_VIOLATION" }]),
    ).toBe("CONTRACT_VIOLATION");
  });
});

describe("buildRunReport", () => {
  it("builds a consistent run report (status, summary, hash)", () => {
    const report = sampleReport();
    expect(report.schema_version).toBe("provider-contract.report/v1");
    expect(report.status).toBe("CONTRACT_VIOLATION");
    expect(report.summary).toEqual({
      total: 3,
      pass: 1,
      contractViolation: 1,
      expectedUnsupported: 0,
      notApplicable: 1,
      harnessError: 0,
      inconclusive: 0,
    });
    expect(report.runHash).toBe(recomputeRunHash(report));
    expect(report.runHash).toHaveLength(64);
  });

  it("run hash survives a JSON round-trip (canonicalize drops undefined)", () => {
    const report = sampleReport();
    const parsed = JSON.parse(serializeReport(report)) as RunReport;
    expect(recomputeRunHash(parsed)).toBe(report.runHash);
    expect(reportSelfHash(parsed)).toBe(reportSelfHash(report));
  });

  it("per-fixture entries carry a single-entry summary", () => {
    const report = sampleReport();
    for (const entry of report.results) {
      expect(entry.summary?.total).toBe(1);
      expect(entry.status).toBe(entry.verdict.verdict);
      expect(entry.findings).toEqual(entry.verdict.findings);
    }
  });
});

describe("validateReport", () => {
  it("accepts a well-formed run report", () => {
    const report = sampleReport();
    const withHash = { ...report, selfHash: reportSelfHash(report) };
    const result = validateReport(JSON.parse(serializeReport(withHash)) as unknown);
    expect(result.ok).toBe(true);
    expect(result.kind).toBe("run");
    expect(result.errors).toEqual([]);
  });

  it("accepts a single-fixture report (§7.3 example shape)", () => {
    const report = sampleReport();
    const result = validateReport(report.results[0]);
    expect(result.ok).toBe(true);
    expect(result.kind).toBe("fixture");
  });

  it("rejects a tampered summary count", () => {
    const report = sampleReport();
    (report.summary as { pass: number }).pass = 99;
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("summary.pass"))).toBe(true);
  });

  it("rejects a tampered overall status", () => {
    const report = sampleReport();
    report.status = "PASS";
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("status"))).toBe(true);
  });

  it("rejects a tampered runHash", () => {
    const report = sampleReport();
    report.runHash = "0".repeat(64);
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("runHash"))).toBe(true);
  });

  it("rejects a finding whose fixture_id does not match its entry", () => {
    const report = sampleReport();
    const entry = report.results[1];
    if (entry !== undefined && entry.findings[0] !== undefined) {
      entry.findings[0].fixture_id = "SOMEONE-ELSE-01";
    }
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("findings[0]"))).toBe(true);
  });

  it("rejects a credential header stored in an observation", () => {
    const report = sampleReport();
    const entry = report.results[0];
    if (entry !== undefined && entry.observation !== null) {
      entry.observation.headers["authorization"] = "Bearer sk-secret";
    }
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("credential header"))).toBe(true);
  });

  it("rejects a duplicate fixture_id", () => {
    const report = sampleReport();
    report.results.push(report.results[0] as RunReportEntry);
    const result = validateReport(report);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("duplicate"))).toBe(true);
  });

  it("accepts a mutations report whose entries share a base fixture but differ by mutation_id", () => {
    const generatedAtUtc = "2026-12-04T09:00:00.000Z";
    const entries: RunReportEntry[] = [
      buildReportEntry({
        verdict: verdict(
          "OPENAI-JSONSCHEMA-BASIC-01",
          "openai-node",
          "CONTRACT_VIOLATION",
          [finding("OPENAI-JSONSCHEMA-BASIC-01", "openai-node", "PARAM_DROPPED")],
        ),
        sdkVersion: "7.69.0",
        observation: null,
        durationMs: 0,
        runId: "pc-mutations-sample",
        generatedAtUtc,
      }),
      buildReportEntry({
        verdict: verdict(
          "OPENAI-JSONSCHEMA-BASIC-01",
          "openai-node",
          "CONTRACT_VIOLATION",
          [finding("OPENAI-JSONSCHEMA-BASIC-01", "openai-node", "SCHEMA_DROPPED")],
        ),
        sdkVersion: "7.69.0",
        observation: null,
        durationMs: 0,
        runId: "pc-mutations-sample",
        generatedAtUtc,
      }),
    ];
    entries[0]!.mutation_id = "OPENAI-DROP-RESPONSE-FORMAT-01";
    entries[1]!.mutation_id = "OPENAI-DROP-SCHEMA-01";
    const report = buildRunReport({
      suite: "mutations",
      runId: "pc-mutations-sample",
      generatedAtUtc,
      adapters: ADAPTERS.slice(0, 1),
      durationMs: 0,
      entries,
      mutationSummary: { detected: 2, total: 2, missed: [] },
    });
    const result = validateReport(report);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("rejects a wrong schema_version", () => {
    const report = sampleReport();
    (report as unknown as Record<string, unknown>)["schema_version"] =
      "provider-contract.report/v2";
    const result = validateReport(report);
    expect(result.ok).toBe(false);
  });
});

describe("diffReports", () => {
  it("two runs of the same verdicts are identical even with different run metadata", () => {
    const before = sampleReport();
    const after = sampleReport();
    after.run_id = "pc-core-other";
    after.generatedAtUtc = "2026-12-04T10:00:00.000Z";
    after.durationMs = 9999;
    const diff = diffReports(before, after);
    expect(diff.identical).toBe(true);
    expect(diff.verdictChanges).toEqual([]);
    expect(diff.findingChanges).toEqual([]);
  });

  it("detects a verdict change and a finding-code change", () => {
    const before = sampleReport();
    const after = sampleReport();
    const entry = after.results[0];
    if (entry !== undefined) {
      entry.status = "CONTRACT_VIOLATION";
      entry.verdict = {
        ...entry.verdict,
        verdict: "CONTRACT_VIOLATION",
        findings: [finding("OPENAI-JSONSCHEMA-BASIC-01", "openai-node", "SCHEMA_DROPPED")],
      };
      entry.findings = entry.verdict.findings;
    }
    const diff = diffReports(before, after);
    expect(diff.identical).toBe(false);
    expect(diff.verdictChanges).toEqual([
      {
        fixtureId: "OPENAI-JSONSCHEMA-BASIC-01",
        adapterId: "openai-node",
        before: "PASS",
        after: "CONTRACT_VIOLATION",
      },
    ]);
    expect(diff.findingChanges).toEqual([
      {
        fixtureId: "OPENAI-JSONSCHEMA-BASIC-01",
        adapterId: "openai-node",
        removed: [],
        added: ["SCHEMA_DROPPED"],
      },
    ]);
  });

  it("detects added and removed fixtures", () => {
    const before = sampleReport();
    const after = sampleReport();
    after.results = after.results.slice(0, 2);
    const diff = diffReports(before, after);
    expect(diff.identical).toBe(false);
    expect(diff.removedFixtures).toEqual(["ANTHROPIC-JSONOBJECT-01"]);
  });
});

describe("renderMarkdownReport / writeReportFiles", () => {
  it("markdown contains the status, counts, matrix rows and findings", () => {
    const markdown = renderMarkdownReport(sampleReport());
    expect(markdown).toContain("Status: **CONTRACT_VIOLATION**");
    expect(markdown).toContain("1 PASS, 1 CONTRACT_VIOLATION");
    expect(markdown).toContain("OPENAI-JSONSCHEMA-BASIC-01");
    expect(markdown).toContain("PARAM_DROPPED");
    expect(markdown).toContain("provider-contract.report/v1");
  });

  it("writes a JSON + Markdown pair, JSON self-hash validates", () => {
    const dir = mkdtempSync(join(tmpdir(), "pc-report-"));
    const outPath = join(dir, "run.json");
    const { jsonPath, markdownPath } = writeReportFiles(sampleReport(), outPath);
    expect(jsonPath).toBe(outPath);
    expect(markdownPath).toBe(join(dir, "run.md"));
    expect(existsSync(jsonPath)).toBe(true);
    expect(existsSync(markdownPath)).toBe(true);
    const parsed = JSON.parse(readFileSync(jsonPath, "utf-8")) as unknown;
    const result = validateReport(parsed);
    expect(result.ok).toBe(true);
    expect(readFileSync(markdownPath, "utf-8")).toContain("CONTRACT_VIOLATION");
  });
});
