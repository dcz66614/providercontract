/**
 * P040 ProviderContract — LiteLLM Z.AI adapter, Node-side driver (T006).
 *
 * The real adapter is the isolated Python runner
 * (`adapters/litellm-python/runner.py`), which drives the OFFICIAL
 * `litellm` Python SDK (pinned 1.112.1) through its PUBLIC call path
 * only: `litellm.completion()` with a public `api_base` pointing at
 * the loopback Mock Provider. Every request the adapter produces comes
 * from a real SDK call — the Node side never hand-builds request JSON
 * and never touches SDK internals.
 *
 * This file is only the JSONL subprocess bridge (plan §4.4): it spawns
 * the venv Python running `runner.py`, feeds it one input line
 * (fixture + loopback endpoint + fake API key), and reads back one
 * output line (the SDK-parsed result / normalised error, or a
 * structured `HARNESS_ERROR`).
 *
 * Why the wire capture comes from the caller: the HTTP request is
 * issued by the Python subprocess, not by Node, so only the
 * test-owned loopback Mock Provider can observe it. `runLitellmAdapter`
 * therefore takes a `getCapture` callback that returns the mock's
 * latest capture; the observation's method / path / headers / body /
 * response status / response body come from that real capture, and the
 * normalised result / error come from the runner's stdout. The driver
 * never fabricates a request body. If the runner exits 0 but no
 * capture exists, the driver throws — the SDK returned without
 * touching the wire, and that is a harness failure, never a pass.
 *
 * Mapping (intent -> litellm call, PROJECT_BOOK.md §6.1) lives in
 * `runner.py`; the Node side repeats it here only as documentation:
 * - `json_schema` -> `response_format: { type: "json_schema",
 *   json_schema: { name, strict, schema } }` with `name` taken verbatim
 *   from `intent.schemaName`. ADR-001 determination (ADR-008): pinned
 *   litellm 1.112.1 forwards this intact — NATIVE_PASSTHROUGH.
 * - `json_object` -> `response_format: { type: "json_object" }`.
 * - `json_tool` -> one function tool named after `intent.schemaName`
 *   with `parameters` = the intent schema, forced via `tool_choice`
 *   `{ type: "function", function: { name } }`. No `response_format`
 *   is sent on this path. The tool description is the fixed synthetic
 *   string "Return the answer as JSON." (D6 / D9, same rule as T004).
 *
 * Response handling: on success the runner's parsed completion is
 * recorded as `normalizedResult` (content / refusal / finish reason /
 * tool calls). On a provider error raised by litellm (e.g. the
 * synthetic HTTP 400) the runner normalises it to `normalizedError`
 * (`EXPLICIT_UNSUPPORTED` for a 400 that says the response_format is
 * not supported, else `PROVIDER_ERROR`) and exits 0 — a Provider
 * Error is a legitimate fixture outcome, not a harness failure, the
 * same rule as the T004/T005 Node adapters. On a harness failure the
 * runner exits non-zero with a structured `HARNESS_ERROR` line and
 * this driver throws, so the caller records it as a harness failure
 * and the run verdict fails; the error is never swallowed into a
 * success observation.
 *
 * Header policy (PROJECT_BOOK.md §6.2, §7.4): only allowlisted,
 * non-sensitive headers are persisted in the observation
 * (`content-type`, `accept`). `authorization` and every other
 * credential-bearing header are never stored — only their names appear
 * in the mock's own capture, with no values.
 */

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { WireCapture } from "../../mock-provider/mock-provider.js";
import {
  MODEL_PROFILES,
  SYNTHETIC_USER_PROMPT,
} from "../../core/types.js";
import type { ContractFixture } from "../../core/fixture-schema.js";
import type { WireObservation } from "../../core/types.js";

/**
 * `AdapterRunner` (IMPLEMENTATION_PLAN.md §4.1). The frozen
 * `src/core/types.ts` (T003) does not declare this interface, so it
 * lives here, next to the runner that implements it, with exactly the
 * plan's shape — same as the OpenAI (T004) and Vercel (T005) adapters.
 * The LiteLLM runner's `run` additionally needs the mock's latest
 * capture (see the module docstring), so the object returned by
 * `createLitellmAdapterRunner` closes over a `getCapture` callback
 * supplied by the caller.
 */
export interface AdapterRunner {
  readonly adapterId: string;
  readonly sdkName: string;
  readonly sdkVersion: string;
  run(
    fixture: ContractFixture,
    localEndpoint: string,
  ): Promise<WireObservation>;
}

export const ADAPTER_ID = "litellm-zai" as const;
export const SDK_NAME = "litellm" as const;

/**
 * Fixed fake key for every adapter call. Never a real key (none exists
 * here). Same value as the S0 smoke call, so the credential story is
 * identical across T002/T004/T005/T006.
 */
export const FAKE_API_KEY = "sk-fake-s0-providercontract";

/** Fixed synthetic tool description (D6 / D9; the runner owns this rule). */
export const DEFAULT_TOOL_DESCRIPTION = "Return the answer as JSON.";

/** Venv Python that carries pinned litellm 1.112.1 (T001 lock). */
export const VENV_PYTHON_PATH = fileURLToPath(
  new URL(
    "../../../adapters/litellm-python/.venv/bin/python",
    import.meta.url,
  ),
);

/** The full Python runner (T006). */
export const RUNNER_PATH = fileURLToPath(
  new URL("../../../adapters/litellm-python/runner.py", import.meta.url),
);

/** Pinned litellm version, read from the Python lock file. */
export function readLitellmSdkVersion(): string {
  const url = new URL(
    "../../../adapters/litellm-python/requirements.lock",
    import.meta.url,
  );
  const lock = readFileSync(url, "utf8");
  const match = lock.match(/^litellm==([^\s]+)$/m);
  if (match === null) {
    throw new Error(
      "requirements.lock carries no pinned litellm== version line",
    );
  }
  return match[1] as string;
}

/** One runner output line, as defined by `runner.py` (plan §4.4). */
export interface LitellmRunnerOutput {
  adapter_id?: string;
  fixture_id?: string;
  sdk_name?: string;
  sdk_version?: string;
  response_status?: number;
  response_body?: unknown;
  normalized_result?: {
    content?: string | null;
    refusal?: string | null;
    finish_reason?: string | null;
    tool_calls?: Array<{
      id?: string | null;
      name?: string | null;
      arguments?: string | null;
    }> | null;
  } | null;
  normalized_error?: {
    category?: string;
    code?: string;
    message_class?: string;
  } | null;
  error?: unknown;
  kind?: string;
}

/** Subprocess env: no proxy route out, loopback-only no_proxy (unbracketed). */
export function sanitizedEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  for (const name of [
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "http_proxy",
    "https_proxy",
    "ALL_PROXY",
    "all_proxy",
  ]) {
    delete env[name];
  }
  env["NO_PROXY"] = "localhost,127.0.0.1,::1";
  env["no_proxy"] = "localhost,127.0.0.1,::1";
  env["LITELLM_LOCAL_MODEL_COST_MAP"] = "true";
  return env;
}

/**
 * Spawn the Python runner for one fixture and return its parsed output
 * line. Throws on a non-zero runner exit (harness failure) or on a
 * malformed / multi-line stdout — the JSONL protocol requires exactly
 * one JSON line per input line.
 */
export function runLitellmRunner(
  fixture: ContractFixture,
  localEndpoint: string,
): Promise<LitellmRunnerOutput> {
  if (!existsSync(VENV_PYTHON_PATH)) {
    throw new Error(
      `venv python missing at ${VENV_PYTHON_PATH} — rebuild per ` +
        `00_control/ENVIRONMENT.md §2.2 (python3 -m venv .venv + pip ` +
        `install -r requirements.lock)`,
    );
  }
  if (!existsSync(RUNNER_PATH)) {
    throw new Error(`LiteLLM runner missing at ${RUNNER_PATH}`);
  }
  return new Promise<LitellmRunnerOutput>((resolve, reject) => {
    const child = spawn(
      VENV_PYTHON_PATH,
      [RUNNER_PATH],
      { env: sanitizedEnv(), stdio: ["pipe", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(
        new Error(
          `litellm runner timed out after 180s for fixture ${fixture.fixture_id}`,
        ),
      );
    }, 180_000);
    timer.unref();
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const lines = stdout
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      if (lines.length !== 1) {
        reject(
          new Error(
            `litellm runner for fixture ${fixture.fixture_id} emitted ` +
              `${lines.length} stdout lines (expected exactly 1 JSONL ` +
              `line); stderr: ${stderr.slice(0, 500)}`,
          ),
        );
        return;
      }
      let output: LitellmRunnerOutput;
      try {
        output = JSON.parse(lines[0] as string) as LitellmRunnerOutput;
      } catch (error) {
        reject(
          new Error(
            `litellm runner for fixture ${fixture.fixture_id} emitted ` +
              `non-JSON stdout: ${(error as Error).message}`,
          ),
        );
        return;
      }
      if (code !== 0) {
        const harness = output as {
          kind?: string;
          error?: { type?: string; message?: string };
        };
        reject(
          new Error(
            `litellm runner harness error for fixture ` +
              `${fixture.fixture_id} (exit ${code}): ` +
              `${harness.error?.type ?? "HarnessError"}: ` +
              `${harness.error?.message ?? stderr.slice(0, 500)}`,
          ),
        );
        return;
      }
      if (output.kind === "HARNESS_ERROR") {
        reject(
          new Error(
            `litellm runner harness error for fixture ${fixture.fixture_id}: ` +
              `${JSON.stringify(output.error)}`,
          ),
        );
        return;
      }
      resolve(output);
    });
    child.stdin.end(
      `${JSON.stringify({
        fixture,
        endpoint: localEndpoint,
        api_key: FAKE_API_KEY,
      })}\n`,
    );
  });
}

/**
 * Run one fixture through the real LiteLLM SDK (via the Python runner)
 * against the loopback endpoint and return the wire observation
 * (plan §4.1 `AdapterRunner`).
 *
 * @param fixture - frozen `ContractFixture` (adapter `litellm-zai`).
 * @param localEndpoint - loopback base URL of the Mock Provider,
 *   e.g. `http://127.0.0.1:PORT` (the runner passes it as litellm's
 *   public `api_base`; litellm appends `/chat/completions`).
 * @param getCapture - returns the mock's latest wire capture after the
 *   run; the observation's request/response envelope comes from it.
 *   The mock is owned by the caller because the HTTP request is issued
 *   by the Python subprocess, not by Node.
 */
export async function runLitellmAdapter(
  fixture: ContractFixture,
  localEndpoint: string,
  getCapture: () => WireCapture | undefined,
): Promise<WireObservation> {
  const output = await runLitellmRunner(fixture, localEndpoint);
  const capture = getCapture();
  if (capture === undefined) {
    // The SDK returned without touching the wire: no observation exists.
    throw new Error(
      "litellm SDK returned a result without issuing an HTTP request",
    );
  }
  if (
    output.response_status !== undefined &&
    output.response_status !== capture.responseStatus
  ) {
    throw new Error(
      `litellm runner response status ${output.response_status} does not ` +
        `match the mock's served status ${capture.responseStatus} for ` +
        `fixture ${fixture.fixture_id}`,
    );
  }
  if (output.normalized_error !== undefined && output.normalized_error !== null) {
    return {
      adapterId: ADAPTER_ID,
      fixtureId: fixture.fixture_id,
      method: capture.method,
      path: capture.path,
      headers: capture.headers,
      requestBody: capture.body,
      responseStatus: capture.responseStatus,
      responseBody: capture.responseBody,
      normalizedError: {
        category: output.normalized_error.category ?? "PROVIDER_ERROR",
        code: output.normalized_error.code,
        messageClass: output.normalized_error.message_class,
      },
    };
  }
  const result = output.normalized_result ?? null;
  return {
    adapterId: ADAPTER_ID,
    fixtureId: fixture.fixture_id,
    method: capture.method,
    path: capture.path,
    headers: capture.headers,
    requestBody: capture.body,
    responseStatus: capture.responseStatus,
    responseBody: capture.responseBody,
    normalizedResult: {
      content: result?.content ?? null,
      refusal: result?.refusal ?? null,
      finishReason: result?.finish_reason ?? null,
      toolCalls:
        result?.tool_calls !== undefined && result?.tool_calls !== null
          ? result.tool_calls.map((call) => ({
              id: call.id ?? "",
              name: call.name ?? "",
              arguments: call.arguments ?? "",
            }))
          : null,
    },
  };
}

/**
 * `AdapterRunner` (plan §4.1) for `litellm-zai`. The runner closes over
 * the caller's `getCapture` callback because the wire capture lives in
 * the test-owned mock (see the module docstring).
 */
export function createLitellmAdapterRunner(
  getCapture: () => WireCapture | undefined,
): AdapterRunner {
  return {
    adapterId: ADAPTER_ID,
    sdkName: SDK_NAME,
    sdkVersion: readLitellmSdkVersion(),
    run: (fixture: ContractFixture, localEndpoint: string) =>
      runLitellmAdapter(fixture, localEndpoint, getCapture),
  };
}

/** Frozen model profile for this adapter (PROJECT_BOOK.md §3.2). */
export const LITELLM_MODEL_PROFILE = MODEL_PROFILES["litellm-zai"];

/** Frozen synthetic prompt (kept in sync with `runner.py`). */
export const LITELLM_SYNTHETIC_PROMPT = SYNTHETIC_USER_PROMPT;
