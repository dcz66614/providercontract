/**
 * P040 ProviderContract — React matrix UI (T010).
 *
 * Browser-side types for `provider-contract.report/v1` run reports.
 * These are structural (duck-typed) copies of the shapes built by
 * `src/report/report.ts`; the report module itself cannot be imported
 * in the browser (it uses node:crypto / node:fs), so the UI validates
 * imported JSON against this shape in `report-validate.ts` instead.
 * Imported reports are only ever JSON-parsed and structurally
 * validated — never executed (PROJECT_BOOK.md §5.2).
 */

import type {
  AdapterId,
  Finding,
  FixtureVerdict,
  OutputMode,
  WireObservation,
} from "../core/types.js";

export type { AdapterId, Finding, FixtureVerdict, OutputMode, WireObservation };

/** Verdict counts across a run (mirrors `VerdictSummary` in report.ts). */
export interface VerdictSummaryLike {
  total: number;
  pass: number;
  contractViolation: number;
  expectedUnsupported: number;
  notApplicable: number;
  harnessError: number;
  inconclusive: number;
}

/** Oracle verdict embedded in each run-report entry. */
export interface OracleVerdictLike {
  fixtureId: string;
  adapterId: string;
  mode: OutputMode;
  verdict: FixtureVerdict;
  findings: Finding[];
  normalizedCategory: string | null;
  adapterClaim: string | null;
  resolution: string | null;
}

/** One fixture entry of a run report. */
export interface RunReportEntryLike {
  schema_version: "provider-contract.report/v1";
  run_id: string;
  generatedAtUtc: string;
  status: FixtureVerdict;
  adapter: { id: AdapterId; sdk_version: string };
  fixture_id: string;
  findings: Finding[];
  verdict: OracleVerdictLike;
  observation: WireObservation | null;
  durationMs: number;
  harnessError?: string;
  mutation_id?: string;
  /**
   * Declared intent fields dropped on the wire (T013/F-04, ADR-017);
   * present only when non-empty. Today only `strict` on
   * `vercel-ai-anthropic` `strict:true` fixtures (ADR-007 exception).
   */
  droppedIntentFields?: string[];
}

/** A whole-suite run report (`provider-contract.report/v1`, kind "run"). */
export interface RunReportLike {
  schema_version: "provider-contract.report/v1";
  kind: "run";
  run_id: string;
  generatedAtUtc: string;
  suite: "core" | "mutations";
  status: FixtureVerdict;
  summary: VerdictSummaryLike;
  adapters: Array<{ id: AdapterId; sdkName: string; sdkVersion: string }>;
  durationMs: number;
  runHash: string;
  selfHash?: string;
  results: RunReportEntryLike[];
  mutationSummary?: { detected: number; total: number; missed: string[] };
}

/** One entry of the frozen mutation catalogue (`src/ui/data/mutations.json`). */
export interface MutationCatalogEntry {
  mutation_id: string;
  adapter_id: AdapterId;
  base_fixture_id: string;
  mutation: string;
  description: string;
  expected_finding_code: string;
  basis: string;
}

/** Golden contract for one adapter (merged `05_tests/golden/*.json`). */
export interface GoldenAdapter {
  sdk: { name: string; version: string };
  model_profile: string;
  contracts: Record<
    string,
    {
      method: string;
      path: string;
      headers?: Record<string, string>;
      absentHeaders?: string[];
      body: Record<string, unknown>;
      notes?: string;
    } | null
  >;
  syntheticResponses: Record<
    string,
    { status: number; headers?: Record<string, string>; body: Record<string, unknown> }
  >;
}

export const ADAPTER_LABELS: Record<AdapterId, string> = {
  "litellm-zai": "LiteLLM · Z.AI",
  "vercel-ai-anthropic": "Vercel · Anthropic",
  "openai-node": "OpenAI JS",
};

export const ADAPTER_ORDER: AdapterId[] = [
  "litellm-zai",
  "vercel-ai-anthropic",
  "openai-node",
];

export const MODE_ORDER: OutputMode[] = ["json_schema", "json_object", "json_tool"];

/** Worst-verdict ordering for a matrix cell (most severe first). */
export const VERDICT_SEVERITY: FixtureVerdict[] = [
  "CONTRACT_VIOLATION",
  "HARNESS_ERROR",
  "INCONCLUSIVE",
  "EXPECTED_UNSUPPORTED",
  "NOT_APPLICABLE",
  "PASS",
];

export function worstVerdict(verdicts: FixtureVerdict[]): FixtureVerdict {
  for (const candidate of VERDICT_SEVERITY) {
    if (verdicts.includes(candidate)) return candidate;
  }
  return "PASS";
}
