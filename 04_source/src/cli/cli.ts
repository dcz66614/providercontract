/**
 * P040 ProviderContract — CLI dispatcher (T009).
 *
 * Commands (PROJECT_BOOK.md §4, §7.4; plan §5 P040-T009):
 * - `doctor` — Node / Python / lock files / loopback port checks.
 * - `run --suite core --out <path> [--adapter <id>]` — live core suite
 *   (30 clean fixtures, real adapters, loopback Mock Provider, T008
 *   Oracle) → JSON + Markdown reports.
 * - `mutations --out <path>` — the 18 known mutations over the frozen
 *   mutation fixtures (T008 runner) → JSON + Markdown reports.
 * - `compare --before <a> --after <b> [--out <diff.json>]` — structural
 *   diff of two run reports (verdicts / finding codes / fixture set;
 *   run metadata ignored).
 * - `verify-report <path>` — validate a report's structure, hash and
 *   status consistency.
 *
 * Exit codes (fail-closed; a failing verdict is never swallowed into
 * exit 0):
 * - 0: success (run/mutations verdict PASS / 18/18 detected; compare
 *   identical; verify-report valid; doctor all checks pass).
 * - 1: command ran but the outcome failed (run status is
 *   CONTRACT_VIOLATION / HARNESS_ERROR / INCONCLUSIVE; mutations
 *   missed; compare found differences; verify-report invalid; doctor
 *   check failed).
 * - 2: usage error, unreadable input, or a harness failure that
 *   prevented the command from running at all.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { SPEC_VERSION, type AdapterId, ADAPTER_IDS } from "../core/types.js";
import {
  CLEAN_FALSE_POSITIVE_BUDGET,
  EXPECTED_CLEAN_COUNT,
  EXPECTED_MUTATION_COUNT,
  loadProjectInputs,
  runCleanSuite,
  runMutations,
} from "../mutations/mutation-runner.js";
import {
  buildReportEntry,
  buildRunReport,
  diffReports,
  droppedIntentFieldsForFixture,
  renderDiffText,
  validateReport,
  writeReportFiles,
  type RunReport,
  type RunReportEntry,
} from "../report/report.js";
import { renderDoctorChecks, runDoctorChecks } from "./doctor.js";
import { runLiveCoreSuite } from "./live-runner.js";

export const CLI_VERSION = SPEC_VERSION;

const USAGE = `provider-contract ${CLI_VERSION} — offline cross-provider structured-output contract testing (SPEC 1.0.0)

Usage:
  provider-contract doctor
  provider-contract run --suite core --out <path> [--adapter <adapter-id>]
  provider-contract mutations [--out <path>]
  provider-contract compare --before <report.json> --after <report.json> [--out <diff.json>]
  provider-contract verify-report <report.json>
  provider-contract --help | --version

Adapters: litellm-zai, vercel-ai-anthropic, openai-node
Notes:
  - run executes the live core suite: real adapters against the loopback Mock Provider.
  - A failing verdict returns a non-zero exit code; errors are never swallowed into exit 0.
  - Reports are provider-contract.report/v1 JSON plus a Markdown sibling.
  - compare exits 0 when the reports are verdict-identical, 1 when they differ.
`;

export interface CliOptions {
  /** Project root (defaults to the P040 project root, derived from this file's location). */
  projectRoot: string;
  /** 04_source/ directory (defaults from this file's location). */
  sourceDir: string;
  /** Output stream for normal output (defaults to process.stdout). */
  stdout?: (text: string) => void;
  /** Output stream for errors (defaults to process.stderr). */
  stderr?: (text: string) => void;
}

export function defaultPaths(): { projectRoot: string; sourceDir: string } {
  const here = dirname(fileURLToPath(import.meta.url));
  // This file lives at <sourceDir>/src/cli/cli.ts (vitest) or
  // <sourceDir>/dist/cli/main.js (built CLI); either way the source
  // dir is two levels up and the project root three.
  const sourceDir = resolve(here, "..", "..");
  const projectRoot = resolve(sourceDir, "..");
  return { projectRoot, sourceDir };
}

function parseFlags(args: string[]): Map<string, string | true> {
  const flags = new Map<string, string | true>();
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (!arg.startsWith("--")) {
      flags.set(`__positional_${i}`, arg);
      continue;
    }
    const name = arg.slice(2);
    const next = args[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags.set(name, next);
      i += 1;
    } else {
      flags.set(name, true);
    }
  }
  return flags;
}

function positionals(flags: Map<string, string | true>): string[] {
  return [...flags.entries()]
    .filter(([key]) => key.startsWith("__positional_"))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, value]) => value as string);
}

function flagValue(flags: Map<string, string | true>, name: string): string | undefined {
  const value = flags.get(name);
  return typeof value === "string" ? value : undefined;
}

function compactTimestamp(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
  );
}

function loadJsonFile(path: string): unknown {
  let raw: string;
  try {
    raw = readFileSync(path, "utf-8");
  } catch (error) {
    throw new Error(
      `cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    throw new Error(
      `invalid JSON in ${path}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function isRunReport(value: unknown): value is RunReport {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as Record<string, unknown>)["results"])
  );
}

/** `run`: live core suite → JSON + Markdown reports. */
async function cmdRun(
  flags: Map<string, string | true>,
  options: CliOptions,
  out: (text: string) => void,
): Promise<number> {
  const suite = flagValue(flags, "suite");
  if (suite !== "core") {
    out(`run: --suite core is required (got ${JSON.stringify(suite ?? null)}); use the mutations command for the mutation suite\n`);
    return 2;
  }
  const outPath = flagValue(flags, "out") ?? join(options.sourceDir, "artifacts", "run.json");
  const adapterFilter = flagValue(flags, "adapter");
  if (
    adapterFilter !== undefined &&
    !(ADAPTER_IDS as readonly string[]).includes(adapterFilter)
  ) {
    out(`run: --adapter must be one of ${ADAPTER_IDS.join(", ")} (got "${adapterFilter}")\n`);
    return 2;
  }
  const generatedAt = new Date();
  const runId = `pc-core-${compactTimestamp(generatedAt)}`;
  out(`run: live core suite (30 clean fixtures, real adapters, loopback Mock Provider)\n`);
  const result = await runLiveCoreSuite(options.projectRoot, {
    adapterFilter: adapterFilter as AdapterId | undefined,
    runId,
    generatedAtUtc: generatedAt.toISOString(),
  });
  const report = buildRunReport({
    suite: "core",
    runId,
    generatedAtUtc: generatedAt.toISOString(),
    adapters: result.adapters,
    durationMs: result.durationMs,
    entries: result.entries,
  });
  const { jsonPath, markdownPath } = writeReportFiles(report, resolve(outPath));
  const s = report.summary;
  out(
    `run: ${s.pass} PASS, ${s.contractViolation} CONTRACT_VIOLATION, ` +
      `${s.expectedUnsupported} EXPECTED_UNSUPPORTED, ${s.notApplicable} NOT_APPLICABLE, ` +
      `${s.harnessError} HARNESS_ERROR, ${s.inconclusive} INCONCLUSIVE ` +
      `(total ${s.total}, ${(result.durationMs / 1000).toFixed(1)}s)\n`,
  );
  out(`run: status ${report.status}\n`);
  out(`run: runHash ${report.runHash}\n`);
  out(`run: JSON ${jsonPath}\n`);
  out(`run: Markdown ${markdownPath}\n`);
  if (report.status !== "PASS") {
    for (const entry of result.entries) {
      if (entry.status !== "PASS" && entry.status !== "NOT_APPLICABLE") {
        out(
          `  ${entry.fixture_id}: ${entry.status}` +
            (entry.harnessError !== undefined ? ` — ${entry.harnessError}` : "") +
            (entry.findings.length > 0
              ? ` — findings: ${entry.findings.map((f) => f.code).join(", ")}`
              : "") +
            "\n",
        );
      }
    }
    return 1;
  }
  return 0;
}

/** `mutations`: the 18 known mutations over frozen mutation fixtures (T008 runner). */
async function cmdMutations(
  flags: Map<string, string | true>,
  options: CliOptions,
  out: (text: string) => void,
): Promise<number> {
  const outPath =
    flagValue(flags, "out") ?? join(options.sourceDir, "artifacts", "mutations.json");
  const generatedAt = new Date();
  const runId = `pc-mutations-${compactTimestamp(generatedAt)}`;
  out("mutations: 18 known mutations (PROJECT_BOOK.md §6.6), frozen mutation fixtures\n");
  const startedAt = Date.now();
  const inputs = loadProjectInputs(options.projectRoot);
  const problems: string[] = [];
  if (inputs.fixtureFailures.length > 0) {
    problems.push(`fixture validation failures: ${JSON.stringify(inputs.fixtureFailures)}`);
  }
  if (inputs.mutationFailures.length > 0) {
    problems.push(`mutation validation failures: ${JSON.stringify(inputs.mutationFailures)}`);
  }
  if (inputs.fixtures.length !== EXPECTED_CLEAN_COUNT) {
    problems.push(`clean fixture count is ${inputs.fixtures.length}, expected ${EXPECTED_CLEAN_COUNT}`);
  }
  if (inputs.mutations.length !== EXPECTED_MUTATION_COUNT) {
    problems.push(`mutation count is ${inputs.mutations.length}, expected ${EXPECTED_MUTATION_COUNT}`);
  }
  if (problems.length > 0) {
    for (const problem of problems) out(`PROBLEM: ${problem}\n`);
    return 2;
  }

  // The clean suite is re-judged here as the false-positive control for
  // the mutation run (same budget as T008: ≤ 1/30).
  const clean = runCleanSuite({
    fixtures: inputs.fixtures,
    goldens: inputs.goldens,
    captures: inputs.captures,
  });
  const fixturesById = new Map(inputs.fixtures.map((f) => [f.fixture_id, f]));
  const mutations = runMutations(inputs.mutations, fixturesById, inputs.goldens);

  // The mutation report reuses the run-report shape: one entry per
  // mutant verdict (suite "mutations"), plus the detection table.
  const sdkVersions: Record<string, string> = {};
  for (const adapterId of ADAPTER_IDS) {
    const golden = inputs.goldens[adapterId];
    if (golden === undefined) {
      throw new Error(`no golden file for adapter ${adapterId}`);
    }
    sdkVersions[adapterId] = golden.sdk.version;
  }
  const entries: RunReportEntry[] = mutations.verdicts.map((verdict) =>
    buildReportEntry({
      verdict,
      sdkVersion: sdkVersions[verdict.adapterId] ?? "unknown",
      observation: null,
      durationMs: 0,
      runId,
      generatedAtUtc: generatedAt.toISOString(),
    }),
  );
  // Entries carry the mutant observation via the verdict's findings;
  // the stored observation is the mutant observation from the fixture.
  // The entry identity is the mutation (several mutants share one
  // base fixture), so `mutation_id` is recorded on each entry.
  mutations.results.forEach((result, index) => {
    const mutation = inputs.mutations.find((m) => m.mutation_id === result.mutationId);
    const entry = entries[index];
    if (entry !== undefined) {
      entry.mutation_id = result.mutationId;
    }
    if (mutation !== undefined && entry !== undefined) {
      entry.observation = mutation.observation;
      // T013/F-04 (ADR-017): the drop is a property of the base
      // fixture's adapter + intent, so mutation entries carry it too.
      const baseFixture = fixturesById.get(mutation.base_fixture_id);
      if (baseFixture !== undefined) {
        const dropped = droppedIntentFieldsForFixture({
          adapterId: baseFixture.adapter_id,
          strict: baseFixture.intent.strict,
        });
        if (dropped.length > 0) entry.droppedIntentFields = dropped;
      }
    }
  });
  const adapters = ADAPTER_IDS.map((id) => {
    const golden = inputs.goldens[id];
    if (golden === undefined) {
      throw new Error(`no golden file for adapter ${id}`);
    }
    return {
      id,
      sdkName: golden.sdk.name,
      sdkVersion: golden.sdk.version,
    };
  });
  const report = buildRunReport({
    suite: "mutations",
    runId,
    generatedAtUtc: generatedAt.toISOString(),
    adapters,
    durationMs: Date.now() - startedAt,
    entries,
    mutationSummary: {
      detected: mutations.detected,
      total: mutations.total,
      missed: mutations.missed.map((m) => m.mutationId),
    },
  });
  const { jsonPath, markdownPath } = writeReportFiles(report, resolve(outPath));

  // Keep the T008 evidence files regenerable from this command.
  const evidenceDir = join(options.projectRoot, "07_evidence", "t008");
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(
    join(evidenceDir, "clean-suite-results.json"),
    `${JSON.stringify(
      {
        pass: clean.pass,
        notApplicable: clean.notApplicable,
        falsePositives: clean.falsePositives,
        falsePositiveIds: clean.falsePositiveIds,
        results: clean.results,
      },
      null,
      2,
    )}\n`,
    "utf-8",
  );
  writeFileSync(
    join(evidenceDir, "mutation-results.json"),
    `${JSON.stringify(
      {
        detected: mutations.detected,
        total: mutations.total,
        results: mutations.results,
      },
      null,
      2,
    )}\n`,
    "utf-8",
  );

  for (const result of mutations.results) {
    out(
      `  ${result.detected ? "DETECTED " : "MISSED   "} ${result.mutationId} ` +
        `(base ${result.baseFixtureId}) expects ${result.expectedFindingCode} | ` +
        `found [${result.foundCodes.join(", ")}] | verdict ${result.verdict}\n`,
    );
  }
  out(`mutations: detected ${mutations.detected}/${mutations.total}\n`);
  out(
    `mutations: clean false positives ${clean.falsePositives}/30 (budget ${CLEAN_FALSE_POSITIVE_BUDGET})\n`,
  );
  out(`mutations: JSON ${jsonPath}\n`);
  out(`mutations: Markdown ${markdownPath}\n`);
  if (mutations.detected !== mutations.total) {
    out(`mutations FAIL — ${mutations.total - mutations.detected} mutant(s) missed\n`);
    return 1;
  }
  if (clean.falsePositives > CLEAN_FALSE_POSITIVE_BUDGET) {
    out(
      `mutations FAIL — clean false positives ${clean.falsePositives}/30 exceed budget ${CLEAN_FALSE_POSITIVE_BUDGET}\n`,
    );
    return 1;
  }
  out("mutations PASS — 18/18 detected, clean FPR within budget\n");
  return 0;
}

/** `compare`: structural diff of two run reports. */
async function cmdCompare(
  flags: Map<string, string | true>,
  _options: CliOptions,
  out: (text: string) => void,
): Promise<number> {
  const beforePath = flagValue(flags, "before");
  const afterPath = flagValue(flags, "after");
  if (beforePath === undefined || afterPath === undefined) {
    out("compare: --before <report.json> and --after <report.json> are both required\n");
    return 2;
  }
  const before = loadJsonFile(resolve(beforePath));
  const after = loadJsonFile(resolve(afterPath));
  if (!isRunReport(before)) {
    out(`compare: ${beforePath} is not a run report (no results array)\n`);
    return 2;
  }
  if (!isRunReport(after)) {
    out(`compare: ${afterPath} is not a run report (no results array)\n`);
    return 2;
  }
  const diff = diffReports(before, after);
  out(`${renderDiffText(diff)}\n`);
  const outPath = flagValue(flags, "out");
  if (outPath !== undefined) {
    const resolved = resolve(outPath);
    mkdirSync(dirname(resolved), { recursive: true });
    writeFileSync(resolved, `${JSON.stringify(diff, null, 2)}\n`, "utf-8");
    out(`compare: diff JSON ${resolved}\n`);
  }
  return diff.identical ? 0 : 1;
}

/** `verify-report`: validate one report file. */
async function cmdVerifyReport(
  flags: Map<string, string | true>,
  _options: CliOptions,
  out: (text: string) => void,
): Promise<number> {
  const [path] = positionals(flags);
  if (path === undefined) {
    out("verify-report: a report path is required\n");
    return 2;
  }
  const resolved = resolve(path);
  if (!existsSync(resolved)) {
    out(`verify-report: no such file: ${resolved}\n`);
    return 2;
  }
  const value = loadJsonFile(resolved);
  const result = validateReport(value);
  out(`verify-report: ${resolved} (${result.kind} report)\n`);
  for (const check of result.checks) {
    out(`  PASS ${check}\n`);
  }
  if (result.ok) {
    out("verify-report PASS — structure, hash and status are consistent\n");
    return 0;
  }
  for (const error of result.errors) {
    out(`  FAIL ${error}\n`);
  }
  out("verify-report FAIL — report is invalid or inconsistent\n");
  return 1;
}

/** `doctor`: environment checks. */
async function cmdDoctor(
  _flags: Map<string, string | true>,
  options: CliOptions,
  out: (text: string) => void,
): Promise<number> {
  const checks = await runDoctorChecks(options.sourceDir);
  out(`${renderDoctorChecks(checks)}\n`);
  return checks.every((c) => c.ok) ? 0 : 1;
}

/** Dispatch one CLI invocation. Returns the process exit code (never throws for usage errors). */
export async function runCli(argv: string[], options?: Partial<CliOptions>): Promise<number> {
  const defaults = defaultPaths();
  const opts: CliOptions = {
    projectRoot: options?.projectRoot ?? defaults.projectRoot,
    sourceDir: options?.sourceDir ?? defaults.sourceDir,
    stdout: options?.stdout,
    stderr: options?.stderr,
  };
  const out = (text: string): void => {
    if (opts.stdout !== undefined) opts.stdout(text);
    else process.stdout.write(text);
  };
  const err = (text: string): void => {
    if (opts.stderr !== undefined) opts.stderr(text);
    else process.stderr.write(text);
  };

  const [command, ...rest] = argv;
  if (command === undefined || command === "--help" || command === "-h") {
    out(USAGE);
    return 0;
  }
  if (command === "--version" || command === "-v") {
    out(`provider-contract ${CLI_VERSION}\n`);
    return 0;
  }
  const flags = parseFlags(rest);
  try {
    switch (command) {
      case "doctor":
        return await cmdDoctor(flags, opts, out);
      case "run":
        return await cmdRun(flags, opts, out);
      case "mutations":
        return await cmdMutations(flags, opts, out);
      case "compare":
        return await cmdCompare(flags, opts, out);
      case "verify-report":
        return await cmdVerifyReport(flags, opts, out);
      default:
        err(`unknown command: ${command}\n`);
        out(USAGE);
        return 2;
    }
  } catch (error) {
    err(`provider-contract ${command}: ${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
}
