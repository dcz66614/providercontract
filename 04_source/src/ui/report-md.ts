/**
 * P040 ProviderContract — Markdown report rendering, browser-safe (T010).
 *
 * Mirrors `renderMarkdownReport` in `src/report/report.ts` (same
 * headings, counts, tables and footer) so a report exported from the
 * UI matches the CLI's Markdown output in structure. Pure function,
 * no I/O.
 */

import type { RunReportLike } from "./types.js";

const VERDICT_MARK: Record<string, string> = {
  PASS: "PASS",
  CONTRACT_VIOLATION: "FAIL",
  EXPECTED_UNSUPPORTED: "UNSUPPORTED",
  NOT_APPLICABLE: "N/A",
  HARNESS_ERROR: "HARNESS-ERROR",
  INCONCLUSIVE: "INCONCLUSIVE",
};

/** Render a run report as Markdown (deterministic: entry order as stored). */
export function renderMarkdownReport(report: RunReportLike): string {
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
        `${VERDICT_MARK[entry.status] ?? entry.status} | ${entry.findings.length} |`,
    );
  }
  const failing = report.results.filter(
    (entry) => entry.findings.length > 0 || entry.status !== "PASS",
  );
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
