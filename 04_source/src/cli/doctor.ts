/**
 * P040 ProviderContract — `doctor` environment checks (T009).
 *
 * PROJECT_BOOK.md §4 step 1: confirm Node, Python, lock files and
 * local ports are usable before running a suite. Each check returns a
 * pass/fail row; `doctor` exits 0 only when every check passes.
 *
 * Checks:
 * - node version >= 24 (plan §1.7)
 * - npm available
 * - python3 available, version >= 3.12 (LiteLLM runner, plan §1.7;
 *   bare `python` does not exist on this VM — python3 is the entry)
 * - venv python exists (`adapters/litellm-python/.venv/bin/python`)
 * - litellm importable in the venv (pinned version printed)
 * - lock files present (`package-lock.json`,
 *   `adapters/litellm-python/requirements.lock`)
 * - loopback port bindable (a Mock Provider starts and closes on
 *   127.0.0.1)
 *
 * The command runner is injectable so tests can stub process spawns
 * without touching the real environment.
 *
 * FIX-R2 (P0-R2-01): every subprocess spawned by the real runner gets
 * an isolated environment (see `doctorEnv()`). The litellm import
 * check used to inherit the caller's environment, so `import litellm`
 * fetched the remote model cost map from raw.githubusercontent.com —
 * a real external request from production code, violating the §11
 * zero-external-requests rule (R2 clean-room Run 2: the check failed
 * while the import fetched remote for 17.4 s). The adapter runner
 * already isolated its own subprocesses via `sanitizedEnv()` in
 * `src/adapters/litellm/litellm-adapter.ts`; doctor is now held to
 * the same contract, and the CLI tests pin the two to agree.
 */

import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createMockProvider } from "../mock-provider/mock-provider.js";

export interface DoctorCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface CommandResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

export type CommandRunner = (
  command: string,
  args: string[],
) => CommandResult;

/**
 * Isolated subprocess environment for every command the doctor runs
 * (FIX-R2, P0-R2-01). Mirrors `sanitizedEnv()` in
 * `src/adapters/litellm/litellm-adapter.ts` — the two must agree on
 * the offline contract (see the CLI tests), so a drift in either one
 * fails the suite instead of silently reopening a network path:
 * - no proxy variables, so no subprocess can route out through a
 *   caller-configured proxy;
 * - NO_PROXY loopback-only;
 * - `LITELLM_LOCAL_MODEL_COST_MAP` FORCED to "true" (not merely
 *   defaulted): litellm fetches its model cost map from
 *   raw.githubusercontent.com on import unless this is set, and the
 *   caller may have it set to "false" or unset. Forcing it here is
 *   what makes `import litellm` local-only.
 * The function is exported so tests can pin the contract without
 * spawning a process.
 */
export function doctorEnv(): Record<string, string> {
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

export const realCommandRunner: CommandRunner = (command, args) => {
  const result = spawnSync(command, args, {
    encoding: "utf-8",
    env: doctorEnv(),
  });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
};

function parseVersion(text: string): [number, number, number] | null {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text);
  if (match === null) return null;
  return [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ];
}

function versionAtLeast(
  actual: [number, number, number],
  required: [number, number, number],
): boolean {
  for (let i = 0; i < 3; i += 1) {
    const a = actual[i] as number;
    const r = required[i] as number;
    if (a !== r) return a > r;
  }
  return true;
}

/**
 * Run every doctor check. `sourceDir` is `04_source/` (lock files and
 * the litellm venv live under it). The loopback check is always real
 * (it proves a port can be bound here and now).
 */
export async function runDoctorChecks(
  sourceDir: string,
  runCommand: CommandRunner = realCommandRunner,
): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = [];

  const nodeVersion = parseVersion(process.version);
  checks.push({
    name: "node >= 24",
    ok: nodeVersion !== null && versionAtLeast(nodeVersion, [24, 0, 0]),
    detail: `node ${process.version}`,
  });

  const npm = runCommand("npm", ["-v"]);
  checks.push({
    name: "npm available",
    ok: npm.status === 0 && npm.stdout.trim().length > 0,
    detail:
      npm.status === 0 ? `npm ${npm.stdout.trim()}` : `npm -v failed (exit ${npm.status})`,
  });

  const python = runCommand("python3", ["--version"]);
  const pythonVersion = parseVersion(python.stdout + python.stderr);
  checks.push({
    name: "python3 >= 3.12",
    ok: python.status === 0 && pythonVersion !== null && versionAtLeast(pythonVersion, [3, 12, 0]),
    detail:
      python.status === 0
        ? (python.stdout + python.stderr).trim()
        : `python3 --version failed (exit ${python.status})`,
  });

  const venvPython = `${sourceDir}/adapters/litellm-python/.venv/bin/python`;
  checks.push({
    name: "litellm venv python exists",
    ok: existsSync(venvPython),
    detail: venvPython,
  });

  if (existsSync(venvPython)) {
    // Import-only check: the pinned litellm exposes no __version__
    // attribute (lazy __getattr__ raises AttributeError for it), so
    // a successful bare import is the check — the runner (T006)
    // reads the version from requirements.lock instead.
    const litellm = runCommand(venvPython, [
      "-c",
      "import litellm; print('litellm ok')",
    ]);
    checks.push({
      name: "litellm importable in venv",
      ok: litellm.status === 0,
      detail:
        litellm.status === 0
          ? "litellm imports OK"
          : `import litellm failed (exit ${litellm.status}): ${litellm.stderr.trim().slice(0, 200)}`,
    });
  } else {
    checks.push({
      name: "litellm importable in venv",
      ok: false,
      detail: "skipped — venv python missing",
    });
  }

  const packageLock = `${sourceDir}/package-lock.json`;
  checks.push({
    name: "package-lock.json present",
    ok: existsSync(packageLock),
    detail: packageLock,
  });

  const requirementsLock = `${sourceDir}/adapters/litellm-python/requirements.lock`;
  checks.push({
    name: "requirements.lock present",
    ok: existsSync(requirementsLock),
    detail: requirementsLock,
  });

  try {
    const mock = await createMockProvider();
    checks.push({
      name: "loopback port bindable",
      ok: true,
      detail: `mock provider bound ${mock.baseUrl}`,
    });
    await mock.close();
  } catch (error) {
    checks.push({
      name: "loopback port bindable",
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }

  return checks;
}

/** Render the doctor checklist as text. */
export function renderDoctorChecks(checks: DoctorCheck[]): string {
  const lines = ["doctor:"];
  for (const check of checks) {
    lines.push(`  ${check.ok ? "PASS" : "FAIL"} ${check.name} — ${check.detail}`);
  }
  const failed = checks.filter((c) => !c.ok).length;
  lines.push(
    failed === 0
      ? `doctor PASS — ${checks.length}/${checks.length} checks`
      : `doctor FAIL — ${failed} of ${checks.length} checks failed`,
  );
  return lines.join("\n");
}
