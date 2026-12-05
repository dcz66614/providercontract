/**
 * P040 ProviderContract — live suite runner (T009).
 *
 * Executes the fixed core suite (30 clean fixtures) through the REAL
 * adapters against the loopback Mock Provider and judges every run
 * with the independent T008 Oracle (`judgeFixture`). This is NOT a
 * replay of the frozen T004–T006 captures: every fixture issues a
 * live SDK call (OpenAI JS SDK, Vercel AI SDK, or the LiteLLM Python
 * runner) and the wire request is captured fresh from that call.
 *
 * Wiring (same pattern the adapter suites use):
 * - One Mock Provider for the whole run; a mutable `currentResponse`
 *   serves the running fixture's synthetic response from its golden
 *   file (success / refusal / incomplete / Provider Error envelopes).
 * - NOT_APPLICABLE fixtures are never run through an adapter — no
 *   request is ever made for them; the Oracle judges a null
 *   observation, exactly as `runCleanSuite` does for frozen captures.
 * - Exactly one loopback request per adapter run (retries disabled in
 *   every adapter); a different count is a fail-closed HARNESS_ERROR,
 *   never silently accepted.
 * - An adapter that throws before the wire is a harness failure: the
 *   fixture is judged with a null observation (HARNESS_ERROR) and the
 *   error message is recorded on the report entry.
 *
 * Serial execution only (VM memory is tight; the LiteLLM runner
 * re-imports litellm per fixture, ~6s each).
 */

import {
  loadCleanFixtures,
  loadGoldenFile,
  type ContractFixture,
} from "../core/fixture-schema.js";
import {
  ADAPTER_IDS,
  type AdapterId,
  type GoldenFile,
  type WireObservation,
} from "../core/types.js";
import { createMockProvider, type MockProvider } from "../mock-provider/mock-provider.js";
import { createOpenAIAdapterRunner, readOpenAISdkVersion } from "../adapters/openai/openai-adapter.js";
import {
  createVercelAnthropicAdapterRunner,
  readSdkVersion,
} from "../adapters/vercel-anthropic/vercel-anthropic-adapter.js";
import {
  createLitellmAdapterRunner,
  readLitellmSdkVersion,
} from "../adapters/litellm/litellm-adapter.js";
import { judgeFixture, type OracleVerdict } from "../oracle/oracle.js";
import type { ReportAdapter, RunReportEntry } from "../report/report.js";
import { buildReportEntry, droppedIntentFieldsForFixture } from "../report/report.js";

export interface LiveSuiteResult {
  /** Oracle verdicts, sorted by fixture_id. */
  verdicts: OracleVerdict[];
  /** Report entries (one per fixture), sorted by fixture_id. */
  entries: RunReportEntry[];
  /** Adapter identities for the adapters that ran. */
  adapters: ReportAdapter[];
  /** Wall time of the whole suite, milliseconds. */
  durationMs: number;
}

export interface LiveSuiteOptions {
  /** When set, only this adapter's fixtures run. */
  adapterFilter?: AdapterId;
  runId: string;
  generatedAtUtc: string;
}

interface AdapterHandle {
  id: AdapterId;
  sdkName: string;
  sdkVersion: string;
  run: (
    fixture: ContractFixture,
    localEndpoint: string,
  ) => Promise<WireObservation>;
}

function loadGoldens(projectRoot: string): Record<AdapterId, GoldenFile> {
  const goldens = {} as Record<AdapterId, GoldenFile>;
  for (const adapterId of ADAPTER_IDS) {
    const { golden, result } = loadGoldenFile(
      `${projectRoot}/05_tests/golden/${adapterId}.json`,
    );
    if (!result.ok) {
      throw new Error(
        `golden file ${adapterId}.json is invalid: ${result.errors.join("; ")}`,
      );
    }
    goldens[adapterId] = golden;
  }
  return goldens;
}

/**
 * Run the fixed core suite live. `projectRoot` is the P040 project
 * root (fixtures + goldens live under it). Throws only when the suite
 * cannot start at all (bad fixtures / goldens / mock bind failure);
 * per-fixture failures are recorded as HARNESS_ERROR verdicts.
 */
export async function runLiveCoreSuite(
  projectRoot: string,
  options: LiveSuiteOptions,
): Promise<LiveSuiteResult> {
  const startedAt = Date.now();
  const { fixtures, failures } = loadCleanFixtures(
    `${projectRoot}/05_tests/fixtures/clean`,
  );
  if (failures.length > 0) {
    throw new Error(
      `clean fixture validation failures: ${JSON.stringify(failures)}`,
    );
  }
  if (fixtures.length !== 30) {
    throw new Error(
      `clean fixture count is ${fixtures.length}, expected 30`,
    );
  }
  const goldens = loadGoldens(projectRoot);
  const selected = fixtures
    .filter(
      (fixture) =>
        options.adapterFilter === undefined ||
        fixture.adapter_id === options.adapterFilter,
    )
    .sort((a, b) => (a.fixture_id < b.fixture_id ? -1 : 1));

  let currentResponse: { status: number; body: Record<string, unknown> } | null =
    null;
  const mock: MockProvider = await createMockProvider({
    respond: () => currentResponse,
  });

  // Adapter runners, created once; the LiteLLM runner closes over the
  // mock's latest capture because its HTTP request is issued by the
  // Python subprocess, not by Node (T006 driver contract).
  const handles = new Map<AdapterId, AdapterHandle>([
    [
      "openai-node",
      {
        id: "openai-node",
        sdkName: "openai",
        sdkVersion: readOpenAISdkVersion(),
        run: createOpenAIAdapterRunner().run,
      },
    ],
    [
      "vercel-ai-anthropic",
      {
        id: "vercel-ai-anthropic",
        sdkName: "@ai-sdk/anthropic",
        sdkVersion: readSdkVersion("@ai-sdk/anthropic"),
        run: createVercelAnthropicAdapterRunner().run,
      },
    ],
    [
      "litellm-zai",
      {
        id: "litellm-zai",
        sdkName: "litellm",
        sdkVersion: readLitellmSdkVersion(),
        run: createLitellmAdapterRunner(
          () => mock.requests[mock.requests.length - 1],
        ).run,
      },
    ],
  ]);

  const verdicts: OracleVerdict[] = [];
  const entries: RunReportEntry[] = [];
  try {
    for (const fixture of selected) {
      const fixtureStartedAt = Date.now();
      const golden = goldens[fixture.adapter_id];
      const contract = golden.contracts[fixture.fixture_id] ?? null;
      const handle = handles.get(fixture.adapter_id);
      if (handle === undefined) {
        throw new Error(`no adapter runner for ${fixture.adapter_id}`);
      }

      let observation: WireObservation | null = null;
      let harnessError: string | undefined;
      if (fixture.expected.expectedVerdict === "NOT_APPLICABLE") {
        // No request is ever made for a NOT_APPLICABLE fixture.
        observation = null;
      } else {
        const synthetic =
          golden.syntheticResponses[fixture.syntheticResponseId];
        if (synthetic === undefined) {
          throw new Error(
            `missing synthetic response ${fixture.syntheticResponseId} for ${fixture.fixture_id}`,
          );
        }
        const requestsBefore = mock.requests.length;
        currentResponse = { status: synthetic.status, body: synthetic.body };
        try {
          observation = await handle.run(fixture, mock.baseUrl);
          const made = mock.requests.length - requestsBefore;
          if (made !== 1) {
            // Retries are disabled in every adapter; anything other
            // than exactly one loopback request is a harness failure.
            harnessError =
              `adapter ${fixture.adapter_id} made ${made} loopback requests for ` +
              `${fixture.fixture_id} (expected exactly 1)`;
            observation = null;
          }
        } catch (error) {
          harnessError =
            error instanceof Error ? error.message : String(error);
          observation = null;
        } finally {
          currentResponse = null;
        }
      }

      const verdict = judgeFixture({ fixture, golden: contract, observation });
      verdicts.push(verdict);
      entries.push(
        buildReportEntry({
          verdict,
          sdkVersion: handle.sdkVersion,
          observation,
          durationMs: Date.now() - fixtureStartedAt,
          runId: options.runId,
          generatedAtUtc: options.generatedAtUtc,
          harnessError,
          // T013/F-04 (ADR-017): surface dropped intent fields on the
          // entry so a PASS never silently hides a dropped `strict`.
          droppedIntentFields: droppedIntentFieldsForFixture({
            adapterId: fixture.adapter_id,
            strict: fixture.intent.strict,
          }),
        }),
      );
    }
  } finally {
    await mock.close();
  }

  const adapters: ReportAdapter[] = [...handles.values()]
    .filter((handle) => selected.some((f) => f.adapter_id === handle.id))
    .map((handle) => ({
      id: handle.id,
      sdkName: handle.sdkName,
      sdkVersion: handle.sdkVersion,
    }));

  return {
    verdicts,
    entries,
    adapters,
    durationMs: Date.now() - startedAt,
  };
}
