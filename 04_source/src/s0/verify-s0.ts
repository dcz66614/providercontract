/**
 * P040 ProviderContract — S0 verifier (T002).
 *
 * Orchestrates the S0 hard gate: starts the loopback-only Mock Provider,
 * drives each of the three real SDK adapters at it through PUBLIC config
 * only, and checks that every adapter's request was captured and its
 * synthetic response was parsed back by the real SDK.
 *
 * Exit 0 = S0 PASS (3/3 captured + parsed, 0 external requests).
 * Exit 1 = S0 FAIL / STOP (see the report for which adapter failed and why).
 *
 * Run via `npm run verify:s0` (scripts/verify-s0.mjs), which builds first
 * and adds the OS-level strace connect audit on top of the in-process
 * fetch-log audit done here.
 */

import { spawn, execFileSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createMockProvider,
  SYNTHETIC_CONTENT,
  type WireCapture,
} from "../mock-provider/mock-provider.js";
import {
  FAKE_API_KEY,
  ZAI_MODEL,
  parsedContentMatches,
  runOpenAIAdapter,
  runVercelAnthropicAdapter,
} from "./adapters.js";
import type {
  AdapterObservation,
  FetchLogEntry,
  NetworkAudit,
  S0Report,
} from "./s0-types.js";

const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);
const SOURCE_DIR = path.join(PROJECT_ROOT, "04_source");
const EVIDENCE_DIR = path.join(PROJECT_ROOT, "07_evidence", "s0");
const CAPTURES_DIR = path.join(EVIDENCE_DIR, "captures");
const LITELLM_DIR = path.join(SOURCE_DIR, "adapters", "litellm-python");
const VENV_PYTHON = path.join(LITELLM_DIR, ".venv", "bin", "python");
const S0_RUNNER = path.join(LITELLM_DIR, "s0_runner.py");

/** Real-vendor hostnames that must never appear in the machine logs. */
const EXTERNAL_HOSTNAMES = [
  "api.openai.com",
  "api.anthropic.com",
  "api.z.ai",
  "raw.githubusercontent.com",
];

/**
 * Sanitized environment for the LiteLLM runner subprocess. This is plain
 * environment configuration (the documented way httpx/litellm pick up
 * proxies), not a monkeypatch:
 * - no *_PROXY vars at all, so the runner has no egress route;
 * - NO_PROXY/no_proxy loopback-only, written WITHOUT brackets: httpx 0.29.0
 *   cannot parse bracketed IPv6 entries such as `[::1]` in this VM's
 *   no_proxy and fails every Client() construction with
 *   `Invalid port: ':1]'` (see decisions.md);
 * - LITELLM_LOCAL_MODEL_COST_MAP=true so litellm never attempts its remote
 *   model-cost-map fetch (T001 finding).
 */
export function sanitizedRunnerEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of [
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "http_proxy",
    "https_proxy",
    "ALL_PROXY",
    "all_proxy",
  ]) {
    delete env[key];
  }
  env["NO_PROXY"] = "localhost,127.0.0.1,::1";
  env["no_proxy"] = "localhost,127.0.0.1,::1";
  env["LITELLM_LOCAL_MODEL_COST_MAP"] = "true";
  return env;
}

function baseCommit(): string {
  try {
    return execFileSync("git", ["-C", PROJECT_ROOT, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "unknown";
  }
}

/** Run the LiteLLM S0 runner (venv python) against the mock endpoint. */
async function runLiteLLMAdapter(
  baseUrl: string,
): Promise<AdapterObservation> {
  const observation: AdapterObservation = {
    adapterId: "litellm-zai",
    sdkName: "litellm",
    sdkVersion: "unknown",
    model: ZAI_MODEL,
    capture: null,
    parsedContent: null,
    finishReason: null,
    error: null,
  };
  if (!existsSync(VENV_PYTHON)) {
    observation.error = {
      type: "HarnessError",
      message: `venv python missing at ${VENV_PYTHON} — rebuild per 00_control/ENVIRONMENT.md §2.2`,
    };
    return observation;
  }
  const input = JSON.stringify({
    endpoint: baseUrl,
    model: ZAI_MODEL,
    api_key: FAKE_API_KEY,
    response_format: { type: "json_object" },
    messages: [{ role: "user", content: "Answer with JSON." }],
  });

  const result = await new Promise<{ code: number | null; stdout: string; stderr: string }>(
    (resolve) => {
      const child = spawn(VENV_PYTHON, [S0_RUNNER], {
        stdio: ["pipe", "pipe", "pipe"],
        env: sanitizedRunnerEnv(),
      });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
      }, 120_000);
      timer.unref();
      child.stdout.on("data", (d: Buffer) => {
        stdout += d.toString("utf8");
      });
      child.stderr.on("data", (d: Buffer) => {
        stderr += d.toString("utf8");
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ code, stdout, stderr });
      });
      child.on("error", (e) => {
        clearTimeout(timer);
        resolve({ code: null, stdout, stderr: stderr + String(e) });
      });
      child.stdin.end(input + "\n");
    },
  );

  const lines = result.stdout.trim().split("\n").filter(Boolean);
  let parsed: Record<string, unknown> | null = null;
  for (const line of lines) {
    try {
      parsed = JSON.parse(line) as Record<string, unknown>;
    } catch {
      // Runner log lines (if any) are ignored; the last JSON line wins.
    }
  }
  if (parsed && typeof parsed["sdk_version"] === "string") {
    observation.sdkVersion = parsed["sdk_version"] as string;
  }
  if (parsed && typeof parsed["parsed_content"] === "string") {
    observation.parsedContent = parsed["parsed_content"] as string;
  }
  if (parsed && typeof parsed["finish_reason"] === "string") {
    observation.finishReason = parsed["finish_reason"] as string;
  }
  const err = parsed?.["error"] as { type?: unknown; message?: unknown } | null;
  if (err && typeof err === "object") {
    observation.error = {
      type: typeof err.type === "string" ? err.type : "RunnerError",
      message: typeof err.message === "string" ? err.message : "",
    };
  } else if (result.code !== 0) {
    observation.error = {
      type: "HarnessError",
      message: `s0_runner.py exited ${String(result.code)}: ${result.stderr.slice(0, 500)}`,
    };
  }
  return observation;
}

function isLoopbackUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "127.0.0.1" || host === "::1" || host === "localhost";
  } catch {
    return false;
  }
}

async function main(): Promise<number> {
  mkdirSync(CAPTURES_DIR, { recursive: true });
  const logPath = path.join(EVIDENCE_DIR, "verify-s0.log");
  const logStream = createWriteStream(logPath, { flags: "w" });
  const log = (line: string) => {
    console.log(line);
    logStream.write(line + "\n");
  };

  const startedAt = new Date().toISOString();
  log(`[s0] P040 S0 verification started ${startedAt}`);
  log(`[s0] base commit ${baseCommit()}`);
  log(`[s0] fake key in use (never real): ${FAKE_API_KEY.slice(0, 8)}...`);

  const fetchLog: FetchLogEntry[] = [];
  const mock = await createMockProvider();
  log(`[s0] mock provider listening on ${mock.baseUrl} (127.0.0.1 only)`);

  const observations: AdapterObservation[] = [];
  const notes: string[] = [];

  // --- OpenAI JS SDK ---
  let before = mock.requests.length;
  const openai = await runOpenAIAdapter(mock.baseUrl, fetchLog);
  attachCapture(openai, mock.requests.slice(before), "/v1/chat/completions");
  observations.push(openai);
  log(`[s0] openai-node: error=${openai.error ? openai.error.type : "none"} parsed=${JSON.stringify(openai.parsedContent)}`);

  // --- Vercel AI SDK Anthropic provider ---
  before = mock.requests.length;
  const vercel = await runVercelAnthropicAdapter(mock.baseUrl, fetchLog);
  attachCapture(vercel, mock.requests.slice(before), "/v1/messages");
  observations.push(vercel);
  log(`[s0] vercel-ai-anthropic: error=${vercel.error ? vercel.error.type : "none"} parsed=${JSON.stringify(vercel.parsedContent)}`);

  // --- LiteLLM Python (isolated runner) ---
  before = mock.requests.length;
  const litellm = await runLiteLLMAdapter(mock.baseUrl);
  attachCapture(litellm, mock.requests.slice(before), "/chat/completions");
  observations.push(litellm);
  log(`[s0] litellm-zai: sdk=${litellm.sdkVersion} error=${litellm.error ? litellm.error.type : "none"} parsed=${JSON.stringify(litellm.parsedContent)}`);

  await mock.close();

  // --- Assertions ---
  let pass = true;
  for (const obs of observations) {
    if (obs.error) {
      pass = false;
      notes.push(`${obs.adapterId}: SDK call failed (${obs.error.type}: ${obs.error.message})`);
    }
    if (!obs.capture) {
      pass = false;
      notes.push(`${obs.adapterId}: NO request captured at the mock provider`);
    }
    if (!parsedContentMatches(obs)) {
      pass = false;
      notes.push(
        `${obs.adapterId}: SDK did not parse back the synthetic payload (expected ${SYNTHETIC_CONTENT}, got ${JSON.stringify(obs.parsedContent)})`,
      );
    }
  }
  const fetchExternal = fetchLog.filter((e) => !isLoopbackUrl(e.url));
  if (fetchExternal.length > 0) {
    pass = false;
    notes.push(`Node fetch log shows ${fetchExternal.length} non-loopback URL(s)`);
  }

  // --- Evidence: per-adapter capture files ---
  for (const obs of observations) {
    writeFileSync(
      path.join(CAPTURES_DIR, `${obs.adapterId}.json`),
      JSON.stringify(obs, null, 2) + "\n",
      "utf8",
    );
  }

  const networkAudit: NetworkAudit = {
    method: "in-process fetch log (Node adapters) + strace connect audit (wrapper, if available)",
    fetchLog,
    fetchExternalCount: fetchExternal.length,
    strace: {
      available: false,
      logPath: null,
      totalConnects: null,
      nonLoopbackConnects: [],
    },
    externalHostnameHits: 0,
    externalRequests: fetchExternal.length,
  };

  const report: S0Report = {
    schemaVersion: "provider-contract.s0-report/v1",
    status: pass ? "S0 PASS" : "S0 FAIL / STOP",
    generatedAtUtc: new Date().toISOString(),
    baseCommit: baseCommit(),
    adapters: observations,
    networkAudit,
    notes,
  };
  writeFileSync(
    path.join(EVIDENCE_DIR, "s0-report.json"),
    JSON.stringify(report, null, 2) + "\n",
    "utf8",
  );
  writeFileSync(
    path.join(EVIDENCE_DIR, "network-audit.json"),
    JSON.stringify(networkAudit, null, 2) + "\n",
    "utf8",
  );

  log(`[s0] adapters captured+parsed: ${observations.filter((o) => o.capture && parsedContentMatches(o) && !o.error).length}/3`);
  log(`[s0] node fetch log: ${fetchLog.length} request(s), ${fetchExternal.length} non-loopback`);
  log(`[s0] status: ${report.status}`);
  if (!pass) {
    for (const n of notes) log(`[s0] FAIL: ${n}`);
  }
  log(`[s0] evidence: ${EVIDENCE_DIR}`);
  await new Promise<void>((r) => logStream.end(() => r()));
  return pass ? 0 : 1;
}

/** Attach the single request captured during an adapter's run (if any). */
function attachCapture(
  obs: AdapterObservation,
  captured: WireCapture[],
  expectedPath: string,
): void {
  if (captured.length === 1 && captured[0]?.path === expectedPath) {
    obs.capture = captured[0];
  } else if (captured.length > 0) {
    obs.capture = captured[0] ?? null;
    obs.error = obs.error ?? {
      type: "HarnessError",
      message: `expected exactly 1 capture at ${expectedPath}, got ${captured.length} (${captured.map((c) => c.path).join(", ")})`,
    };
  }
}

process.exitCode = await main();
