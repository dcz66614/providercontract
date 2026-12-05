/**
 * P040 ProviderContract — CLI tests (T009).
 *
 * `npm run test:cli`
 *
 * Covers: usage / version / unknown-command exit codes; doctor checks
 * (stubbed runner for speed, plus one real run through the built CLI);
 * FIX-R2 regression tests for P0-R2-01 (doctor subprocess env isolation:
 * the cost-map var is forced, proxies are stripped, and the doctor env
 * agrees with the adapter's sanitizedEnv; plus a real doctor run under
 * a hostile parent env — the OS-level zero-external-connect proof is
 * the doctor phase of `verify:offline`, not these tests);
 * `compare` and `verify-report` over synthetic reports via `runCli`;
 * the `mutations` command end-to-end (18/18, frozen inputs); and a
 * live `run` of one adapter (`--adapter openai-node`, 10 real SDK
 * calls against the loopback Mock Provider) plus the same via `runCli`.
 * The full 30-fixture live run is the acceptance command, not a unit
 * test (the LiteLLM leg alone is ~60s of litellm re-imports).
 *
 * The `mutations` test regenerates `07_evidence/t008/` from the frozen
 * inputs; those files are deterministic and must be byte-identical to
 * the committed T008 evidence.
 */

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { runCli } from "./cli.js";
import {
  doctorEnv,
  realCommandRunner,
  runDoctorChecks,
  type CommandResult,
} from "./doctor.js";
import { sanitizedEnv } from "../adapters/litellm/litellm-adapter.js";
import { runLiveCoreSuite } from "./live-runner.js";
import {
  buildReportEntry,
  buildRunReport,
  serializeReport,
  validateReport,
  type RunReport,
} from "../report/report.js";
import type { OracleVerdict } from "../oracle/oracle.js";
import type { Finding, FixtureVerdict } from "../core/types.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const SOURCE_DIR = join(HERE, "..", "..");
const PROJECT_ROOT = join(SOURCE_DIR, "..");

function captureRun(argv: string[]): Promise<{ code: number; text: string }> {
  let text = "";
  return runCli(argv, {
    projectRoot: PROJECT_ROOT,
    sourceDir: SOURCE_DIR,
    stdout: (chunk) => {
      text += chunk;
    },
    stderr: (chunk) => {
      text += chunk;
    },
  }).then((code) => ({ code, text }));
}

function fakeVerdict(
  fixtureId: string,
  adapterId: string,
  status: FixtureVerdict,
  findings: Finding[] = [],
): OracleVerdict {
  return {
    fixtureId,
    adapterId,
    mode: "json_schema",
    verdict: status,
    findings,
    normalizedCategory: status === "PASS" ? "STRUCTURED_TEXT" : null,
    adapterClaim: status === "PASS" ? "STRUCTURED_TEXT" : null,
    resolution: null,
    canonical: "",
  };
}

function syntheticReport(runId: string, failing: boolean): RunReport {
  const generatedAtUtc = "2026-12-04T09:00:00.000Z";
  const verdicts = [
    fakeVerdict("OPENAI-JSONSCHEMA-BASIC-01", "openai-node", "PASS"),
    fakeVerdict(
      "OPENAI-DROP-01",
      "openai-node",
      failing ? "CONTRACT_VIOLATION" : "PASS",
      failing
        ? [
            {
              code: "PARAM_DROPPED",
              path: "$.response_format",
              kind: "MISSING",
              expected: "explicit unsupported or supported fallback",
              actual: null,
              fixture_id: "OPENAI-DROP-01",
              adapter_id: "openai-node",
            },
          ]
        : [],
    ),
  ];
  return buildRunReport({
    suite: "core",
    runId,
    generatedAtUtc,
    adapters: [{ id: "openai-node", sdkName: "openai", sdkVersion: "7.69.0" }],
    durationMs: 100,
    entries: verdicts.map((verdict) =>
      buildReportEntry({
        verdict,
        sdkVersion: "7.69.0",
        observation: null,
        durationMs: 10,
        runId,
        generatedAtUtc,
      }),
    ),
  });
}

beforeAll(() => {
  // The built-CLI test below needs dist/; `test:cli` builds first
  // (see package.json), so this only asserts it is present.
  expect(existsSync(join(SOURCE_DIR, "dist", "cli", "main.js"))).toBe(true);
});

describe("usage / version", () => {
  it("--help exits 0 and prints usage", async () => {
    const { code, text } = await captureRun(["--help"]);
    expect(code).toBe(0);
    expect(text).toContain("provider-contract");
    expect(text).toContain("verify-report");
  });

  it("--version exits 0", async () => {
    const { code, text } = await captureRun(["--version"]);
    expect(code).toBe(0);
    expect(text).toContain("1.0.0");
  });

  it("unknown command exits 2", async () => {
    const { code } = await captureRun(["frobnicate"]);
    expect(code).toBe(2);
  });

  it("run without --suite core exits 2", async () => {
    const { code, text } = await captureRun(["run", "--suite", "everything"]);
    expect(code).toBe(2);
    expect(text).toContain("--suite core is required");
  });

  it("verify-report without a path exits 2", async () => {
    const { code } = await captureRun(["verify-report"]);
    expect(code).toBe(2);
  });

  it("compare without --before/--after exits 2", async () => {
    const { code } = await captureRun(["compare", "--before", "a.json"]);
    expect(code).toBe(2);
  });
});

describe("doctor", () => {
  it("all checks pass with a stubbed healthy environment", async () => {
    const stub: (command: string, args: string[]) => CommandResult = (
      command,
    ) => {
      if (command === "npm") return { status: 0, stdout: "10.9.4\n", stderr: "" };
      if (command === "python3")
        return { status: 0, stdout: "Python 3.12.3\n", stderr: "" };
      if (command.endsWith("/python"))
        return { status: 0, stdout: "1.112.1\n", stderr: "" };
      return { status: 1, stdout: "", stderr: "not found" };
    };
    const checks = await runDoctorChecks(SOURCE_DIR, stub);
    expect(checks.length).toBe(8);
    expect(checks.every((c) => c.ok)).toBe(true);
    expect(checks.map((c) => c.name)).toContain("litellm importable in venv");
  });

  it("a missing npm fails its check but the others still run", async () => {
    const stub: (command: string, args: string[]) => CommandResult = (
      command,
    ) => {
      if (command === "npm") return { status: 127, stdout: "", stderr: "" };
      if (command === "python3")
        return { status: 0, stdout: "Python 3.12.3\n", stderr: "" };
      if (command.endsWith("/python"))
        return { status: 0, stdout: "1.112.1\n", stderr: "" };
      return { status: 1, stdout: "", stderr: "" };
    };
    const checks = await runDoctorChecks(SOURCE_DIR, stub);
    expect(checks.find((c) => c.name === "npm available")?.ok).toBe(false);
    expect(checks.find((c) => c.name === "loopback port bindable")?.ok).toBe(true);
  });

  it("real doctor through the built CLI exits 0 on this VM", { timeout: 60_000 }, async () => {
    const result = spawnSync(
      "node",
      [join(SOURCE_DIR, "dist", "cli", "main.js"), "doctor"],
      { cwd: SOURCE_DIR, encoding: "utf-8" },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("doctor PASS");
  });

  it("realCommandRunner forces the litellm cost-map var and strips proxies even under a hostile parent env", () => {
    // FIX-R2 (P0-R2-01): the doctor used to inherit the caller's env,
    // so `import litellm` fetched the remote cost map. The runner must
    // FORCE LITELLM_LOCAL_MODEL_COST_MAP=true (not merely default it)
    // and strip every proxy variable, whatever the parent env holds.
    const saved = {
      costmap: process.env.LITELLM_LOCAL_MODEL_COST_MAP,
      httpsProxy: process.env.HTTPS_PROXY,
      httpsProxyLower: process.env.https_proxy,
      httpProxy: process.env.HTTP_PROXY,
      httpProxyLower: process.env.http_proxy,
    };
    try {
      process.env.LITELLM_LOCAL_MODEL_COST_MAP = "false";
      process.env.HTTPS_PROXY = "http://127.0.0.1:1";
      process.env.https_proxy = "http://127.0.0.1:1";
      process.env.HTTP_PROXY = "http://127.0.0.1:1";
      process.env.http_proxy = "http://127.0.0.1:1";
      const result = realCommandRunner("python3", [
        "-c",
        "import json,os; print(json.dumps({'costmap': os.environ.get('LITELLM_LOCAL_MODEL_COST_MAP'), 'HTTPS_PROXY': os.environ.get('HTTPS_PROXY'), 'https_proxy': os.environ.get('https_proxy'), 'HTTP_PROXY': os.environ.get('HTTP_PROXY'), 'http_proxy': os.environ.get('http_proxy'), 'NO_PROXY': os.environ.get('NO_PROXY'), 'no_proxy': os.environ.get('no_proxy')}))",
      ]);
      expect(result.status).toBe(0);
      const seen = JSON.parse(result.stdout.trim()) as Record<string, string | null>;
      expect(seen.costmap).toBe("true");
      expect(seen.HTTPS_PROXY).toBeNull();
      expect(seen.https_proxy).toBeNull();
      expect(seen.HTTP_PROXY).toBeNull();
      expect(seen.http_proxy).toBeNull();
      expect(seen.NO_PROXY).toBe("localhost,127.0.0.1,::1");
      expect(seen.no_proxy).toBe("localhost,127.0.0.1,::1");
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        const name =
          key === "costmap"
            ? "LITELLM_LOCAL_MODEL_COST_MAP"
            : key === "httpsProxy"
              ? "HTTPS_PROXY"
              : key === "httpsProxyLower"
                ? "https_proxy"
                : key === "httpProxy"
                  ? "HTTP_PROXY"
                  : "http_proxy";
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it("doctorEnv agrees with the adapter sanitizedEnv on the offline contract", () => {
    // FIX-R2: the two env builders must not drift apart — a drift in
    // either one silently reopens a network path. Both force the
    // cost-map var, strip the same proxy names, and pin NO_PROXY.
    const doctor = doctorEnv();
    const adapter = sanitizedEnv();
    expect(doctor.LITELLM_LOCAL_MODEL_COST_MAP).toBe("true");
    expect(adapter.LITELLM_LOCAL_MODEL_COST_MAP).toBe("true");
    for (const name of [
      "HTTP_PROXY",
      "HTTPS_PROXY",
      "http_proxy",
      "https_proxy",
      "ALL_PROXY",
      "all_proxy",
    ]) {
      expect(doctor[name]).toBeUndefined();
      expect(adapter[name]).toBeUndefined();
    }
    expect(doctor.NO_PROXY).toBe(adapter.NO_PROXY);
    expect(doctor.no_proxy).toBe(adapter.no_proxy);
  });

  it("real doctor through the built CLI exits 0 with a hostile parent env", { timeout: 60_000 }, async () => {
    // FIX-R2 (P0-R2-01): the user runs `npm run doctor` with whatever
    // env their shell holds. The doctor must still pass with the cost-map
    // var forced off and dead proxies in the parent env. NOTE: this
    // guards the fixed behaviour; the OS-level proof that doctor makes
    // zero external connects is the doctor phase of `verify:offline`
    // (strace audit), not this test.
    const result = spawnSync(
      "node",
      [join(SOURCE_DIR, "dist", "cli", "main.js"), "doctor"],
      {
        cwd: SOURCE_DIR,
        encoding: "utf-8",
        env: {
          ...process.env,
          LITELLM_LOCAL_MODEL_COST_MAP: "false",
          HTTPS_PROXY: "http://127.0.0.1:1",
          https_proxy: "http://127.0.0.1:1",
          HTTP_PROXY: "http://127.0.0.1:1",
          http_proxy: "http://127.0.0.1:1",
        },
      },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("doctor PASS");
  });
});

describe("verify-report / compare via runCli", () => {
  it("verify-report accepts a synthetic run report and rejects a tampered one", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pc-cli-"));
    const goodPath = join(dir, "good.json");
    writeFileSync(goodPath, serializeReport(syntheticReport("pc-a", false)), "utf-8");
    const good = await captureRun(["verify-report", goodPath]);
    expect(good.code).toBe(0);
    expect(good.text).toContain("verify-report PASS");

    const bad = syntheticReport("pc-a", false);
    bad.summary.pass = 42;
    const badPath = join(dir, "bad.json");
    writeFileSync(badPath, serializeReport(bad), "utf-8");
    const badResult = await captureRun(["verify-report", badPath]);
    expect(badResult.code).toBe(1);
    expect(badResult.text).toContain("verify-report FAIL");
  });

  it("verify-report on a missing file exits 2", async () => {
    const { code } = await captureRun([
      "verify-report",
      join(tmpdir(), "pc-does-not-exist-12345.json"),
    ]);
    expect(code).toBe(2);
  });

  it("compare of two identical verdict sets exits 0; a verdict change exits 1", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pc-cli-"));
    const beforePath = join(dir, "before.json");
    const afterPath = join(dir, "after.json");
    writeFileSync(beforePath, serializeReport(syntheticReport("pc-a", false)), "utf-8");
    writeFileSync(afterPath, serializeReport(syntheticReport("pc-b", false)), "utf-8");
    const same = await captureRun([
      "compare",
      "--before",
      beforePath,
      "--after",
      afterPath,
    ]);
    expect(same.code).toBe(0);
    expect(same.text).toContain("IDENTICAL");

    writeFileSync(afterPath, serializeReport(syntheticReport("pc-b", true)), "utf-8");
    const diff = await captureRun([
      "compare",
      "--before",
      beforePath,
      "--after",
      afterPath,
    ]);
    expect(diff.code).toBe(1);
    expect(diff.text).toContain("DIFFERENT");
    expect(diff.text).toContain("OPENAI-DROP-01");
    expect(diff.text).toContain("PASS → CONTRACT_VIOLATION");
  });
});

describe("mutations command", () => {
  it("detects 18/18 and exits 0", { timeout: 60_000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "pc-cli-"));
    const outPath = join(dir, "mutations.json");
    const { code, text } = await captureRun(["mutations", "--out", outPath]);
    expect(code).toBe(0);
    expect(text).toContain("detected 18/18");
    expect(text).toContain("mutations PASS");
    expect(existsSync(outPath)).toBe(true);
    expect(existsSync(outPath.replace(/\.json$/, ".md"))).toBe(true);
    const parsed = JSON.parse(readFileSync(outPath, "utf-8")) as unknown;
    expect(validateReport(parsed).ok).toBe(true);
  });
});

describe("live run", () => {
  it("openai-node subset: 10/10 live fixtures PASS through the real SDK", { timeout: 120_000 }, async () => {
    const result = await runLiveCoreSuite(PROJECT_ROOT, {
      adapterFilter: "openai-node",
      runId: "pc-test-openai",
      generatedAtUtc: "2026-12-04T09:00:00.000Z",
    });
    expect(result.verdicts).toHaveLength(10);
    expect(result.verdicts.every((v) => v.verdict === "PASS")).toBe(true);
    expect(result.entries).toHaveLength(10);
    expect(result.adapters).toEqual([
      { id: "openai-node", sdkName: "openai", sdkVersion: "7.69.0" },
    ]);
    for (const entry of result.entries) {
      expect(entry.observation).not.toBeNull();
      expect(entry.durationMs).toBeGreaterThanOrEqual(0);
    }
  });

  it("run --adapter openai-node via runCli writes a valid report and exits 0", { timeout: 120_000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "pc-cli-"));
    const outPath = join(dir, "run.json");
    const { code, text } = await captureRun([
      "run",
      "--suite",
      "core",
      "--adapter",
      "openai-node",
      "--out",
      outPath,
    ]);
    expect(code).toBe(0);
    expect(text).toContain("10 PASS");
    expect(text).toContain("status PASS");
    expect(existsSync(outPath)).toBe(true);
    const parsed = JSON.parse(readFileSync(outPath, "utf-8")) as unknown;
    expect(validateReport(parsed).ok).toBe(true);
  });
});
