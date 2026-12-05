/**
 * P040 ProviderContract — synthetic sample report generator (T009 evidence).
 *
 * Builds a clearly-marked SYNTHETIC sample run report from the frozen
 * T008 clean-suite verdicts (28 PASS + 2 NOT_APPLICABLE) so the UI
 * task (T010) and reviewers can inspect the `provider-contract.report/v1`
 * shape without running the live suite. Nothing here runs an adapter:
 * the input is the frozen `07_evidence/t008/clean-suite-results.json`.
 *
 * Run: `node 07_evidence/t009/build-sample-report.mjs`
 * Writes: `07_evidence/t009/sample-run-report.json` + `.md`
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildReportEntry,
  buildRunReport,
  writeReportFiles,
} from "../../04_source/dist/report/report.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(HERE, "..", "..");
const T008_RESULTS = join(
  PROJECT_ROOT,
  "07_evidence",
  "t008",
  "clean-suite-results.json",
);

const input = JSON.parse(readFileSync(T008_RESULTS, "utf-8"));
const verdicts = input.results;
if (!Array.isArray(verdicts) || verdicts.length !== 30) {
  throw new Error(`expected 30 frozen verdicts in ${T008_RESULTS}`);
}

const runId = "pc-sample-synthetic-0001";
const generatedAtUtc = "2026-12-04T09:00:00.000Z";
const sdkVersions = {
  "openai-node": "7.69.0",
  "vercel-ai-anthropic": "4.0.114",
  "litellm-zai": "1.112.1",
};

const entries = verdicts.map((verdict) =>
  buildReportEntry({
    verdict,
    sdkVersion: sdkVersions[verdict.adapterId] ?? "unknown",
    observation: null,
    durationMs: 0,
    runId,
    generatedAtUtc,
  }),
);

const report = buildRunReport({
  suite: "core",
  runId,
  generatedAtUtc,
  adapters: [
    { id: "openai-node", sdkName: "openai", sdkVersion: "7.69.0" },
    { id: "vercel-ai-anthropic", sdkName: "@ai-sdk/anthropic", sdkVersion: "4.0.114" },
    { id: "litellm-zai", sdkName: "litellm", sdkVersion: "1.112.1" },
  ],
  durationMs: 0,
  entries,
});

const { jsonPath, markdownPath } = writeReportFiles(
  report,
  join(HERE, "sample-run-report.json"),
);
console.log(`synthetic sample report: ${jsonPath}`);
console.log(`synthetic sample markdown: ${markdownPath}`);
console.log(
  `status ${report.status}, summary ${JSON.stringify(report.summary)}, runHash ${report.runHash}`,
);
