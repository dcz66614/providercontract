/**
 * P040 ProviderContract — `npm run verify:offline` entry point (T011).
 *
 * Network audit during a FULL live run (book §11: external requests 0,
 * local ports only). Runs the live 30-fixture core suite
 * (`contract:run --suite core`) under `strace -f -e trace=connect`,
 * exactly like the S0 audit in `scripts/verify-s0.mjs`, so the audit is
 * OS-level (every connect() syscall, including the Python LiteLLM
 * runner's httpx connections), not just an in-process fetch log.
 *
 * Checks, all of which must hold for exit 0:
 *  1. The live run itself exits 0 with status PASS, 28 PASS /
 *     2 NOT_APPLICABLE / 0 CONTRACT_VIOLATION, and the frozen runHash.
 *  2. Every inet/inet6 connect target in the strace log is loopback
 *     (127.0.0.1 or ::1). Any other address fails the run.
 *  3. No external vendor hostname (api.openai.com, api.anthropic.com,
 *     api.z.ai, raw.githubusercontent.com) appears in the run log, the
 *     run report, or the strace log.
 *  4. A `ss -tln` snapshot taken before and after the run shows no
 *     listener outside 127.0.0.1 / ::1.
 *  5. FIX-R2 (P0-R2-01): the same OS-level audit covers `doctor`
 *     (`node scripts/provider-contract.mjs doctor`) in a second
 *     strace phase — the doctor used to be unaudited even though its
 *     litellm import fetched the remote cost map (R2 clean-room Run 2:
 *     203/204). The doctor phase must exit 0, print "doctor PASS",
 *     and make zero non-loopback connects with zero external-hostname
 *     hits. The 120 s budget in check 4 applies to the core suite
 *     only; the doctor phase's wall time is recorded, not budgeted.
 *
 * Evidence (git-ignored scratch, T013/F-09 — see ADR-019):
 *  `04_source/artifacts/verify-offline/` holds `verify-offline.json`
 *  (audit result), `verify-offline-strace.log` (raw strace output),
 *  `verify-offline-run.log` (the live run's stdout/stderr). The run
 *  report itself is written to
 *  `04_source/artifacts/t011-offline-run.json` (+ `.md`).
 *  These outputs embed timestamps and durations, so they used to be
 *  rewritten on every run while living under committed
 *  `07_evidence/runtime_logs/` — the tree could never stay clean and
 *  the T014 freeze precondition (clean working tree) broke on any
 *  re-run. The committed files under `07_evidence/runtime_logs/` are
 *  now frozen T011 snapshots; live re-runs write here instead.
 *
 * Unlike verify:s0 this script does NOT fall back to a fetch-log-only
 * audit when strace is unavailable: a T011 gate must be OS-level or
 * fail loudly. Exit 0 = offline PASS, exit 1 = FAIL.
 */

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");
// T013/F-09 (ADR-019): git-ignored scratch, not committed evidence —
// these outputs embed timestamps/durations and are rewritten on
// every run, so committing them made the tree dirty after any re-run.
const EVIDENCE_DIR = join(SOURCE_DIR, "artifacts", "verify-offline");
const STRACE_LOG = join(EVIDENCE_DIR, "verify-offline-strace.log");
const RUN_LOG = join(EVIDENCE_DIR, "verify-offline-run.log");
const AUDIT_JSON = join(EVIDENCE_DIR, "verify-offline.json");
const RUN_REPORT = join(SOURCE_DIR, "artifacts", "t011-offline-run.json");
// FIX-R2 (P0-R2-01): the doctor phase writes its own strace + run logs
// so its audit is independent of the core suite's.
const DOCTOR_STRACE_LOG = join(EVIDENCE_DIR, "verify-offline-doctor-strace.log");
const DOCTOR_RUN_LOG = join(EVIDENCE_DIR, "verify-offline-doctor-run.log");

const LOOPBACK = new Set(["127.0.0.1", "::1"]);
const EXTERNAL_HOSTNAMES = [
  "api.openai.com",
  "api.anthropic.com",
  "api.z.ai",
  "raw.githubusercontent.com",
];
const EXPECTED_RUN_HASH =
  "d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c";

function straceWorks() {
  const probe = "/tmp/t011-strace-probe.log";
  const r = spawnSync("strace", ["-f", "-e", "trace=connect", "-o", probe, "true"], {
    stdio: "ignore",
  });
  return r.status === 0 && existsSync(probe);
}

function parseStraceLog(logPath) {
  if (!existsSync(logPath)) return { totalConnects: 0, addrs: [], nonLoopback: [] };
  const text = readFileSync(logPath, "utf8");
  const addrs = new Set();
  let total = 0;
  for (const line of text.split("\n")) {
    if (!line.includes("connect(")) continue;
    total += 1;
    for (const m of line.matchAll(/inet_addr\("([^"]+)"\)/g)) addrs.add(m[1]);
    for (const m of line.matchAll(/inet6_addr\("([^"]+)"\)/g)) addrs.add(m[1]);
  }
  return {
    totalConnects: total,
    addrs: [...addrs].sort(),
    nonLoopback: [...addrs].filter((a) => !LOOPBACK.has(a)).sort(),
  };
}

function countHostnameHits(files) {
  let hits = 0;
  const hitFiles = [];
  for (const f of files) {
    if (!existsSync(f)) continue;
    const text = readFileSync(f, "utf8");
    let fileHits = 0;
    for (const host of EXTERNAL_HOSTNAMES) {
      fileHits += text.split(host).length - 1;
    }
    if (fileHits > 0) {
      hits += fileHits;
      hitFiles.push(`${f}: ${fileHits}`);
    }
  }
  return { hits, hitFiles };
}

/** Snapshot of listening TCP sockets; returns non-loopback listeners. */
function nonLoopbackListeners() {
  const r = spawnSync("ss", ["-tln"], { encoding: "utf-8" });
  const bad = [];
  const all = [];
  if (r.status !== 0) return { error: "ss -tln failed", bad, all };
  for (const line of (r.stdout ?? "").split("\n")) {
    const m = line.match(/LISTEN\s+\d+\s+\d+\s+(\S+):(\d+)\s/);
    if (!m) continue;
    all.push(`${m[1]}:${m[2]}`);
    const host = m[1].replace(/^\[|\]$/g, "");
    if (host !== "127.0.0.1" && host !== "::1" && host !== "0.0.0.0" && host !== "*") {
      bad.push(`${m[1]}:${m[2]}`);
    } else if (host === "0.0.0.0" || host === "*") {
      bad.push(`${m[1]}:${m[2]} (wildcard bind)`);
    }
  }
  return { bad, all };
}

function main() {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const failures = [];

  if (!straceWorks()) {
    console.error("[verify:offline] FAIL — strace unavailable; refusing fetch-log-only audit for a T011 gate");
    return 1;
  }

  const listenersBefore = nonLoopbackListeners();
  console.log(`[verify:offline] listeners before run: ${listenersBefore.all.join(", ") || "(none)"}`);
  if (listenersBefore.bad.length > 0) {
    failures.push(`non-loopback listeners before run: ${listenersBefore.bad.join(", ")}`);
  }

  if (existsSync(STRACE_LOG)) writeFileSync(STRACE_LOG, "", "utf8");
  const startedAt = Date.now();
  const run = spawnSync(
    "strace",
    [
      "-f", "-e", "trace=connect", "-s", "256", "-o", STRACE_LOG,
      "node", join(HERE, "provider-contract.mjs"),
      "run", "--suite", "core", "--out", RUN_REPORT,
    ],
    { cwd: SOURCE_DIR, encoding: "utf-8" },
  );
  const durationMs = Date.now() - startedAt;
  const durationSec = durationMs / 1000;
  writeFileSync(RUN_LOG, (run.stdout ?? "") + (run.stderr ?? ""), "utf8");
  process.stdout.write(run.stdout ?? "");
  process.stderr.write(run.stderr ?? "");
  console.log(`[verify:offline] live core suite wall time: ${durationSec.toFixed(1)}s (exit ${run.status ?? 1})`);
  if (run.status !== 0) {
    failures.push(`live contract:run exited ${run.status ?? 1}`);
  }

  // FIX-R2 (P0-R2-01): second audited phase — `doctor` under the same
  // OS-level strace. The doctor's litellm import used to fetch the
  // remote cost map; the audit below is the regression test for that.
  if (existsSync(DOCTOR_STRACE_LOG)) writeFileSync(DOCTOR_STRACE_LOG, "", "utf8");
  const doctorStartedAt = Date.now();
  const doctor = spawnSync(
    "strace",
    [
      "-f", "-e", "trace=connect", "-s", "256", "-o", DOCTOR_STRACE_LOG,
      "node", join(HERE, "provider-contract.mjs"), "doctor",
    ],
    { cwd: SOURCE_DIR, encoding: "utf-8" },
  );
  const doctorDurationSec = (Date.now() - doctorStartedAt) / 1000;
  writeFileSync(DOCTOR_RUN_LOG, (doctor.stdout ?? "") + (doctor.stderr ?? ""), "utf8");
  process.stdout.write(doctor.stdout ?? "");
  process.stderr.write(doctor.stderr ?? "");
  console.log(`[verify:offline] doctor wall time: ${doctorDurationSec.toFixed(1)}s (exit ${doctor.status ?? 1})`);
  if (doctor.status !== 0) {
    failures.push(`doctor exited ${doctor.status ?? 1}`);
  }
  if (!((doctor.stdout ?? "").includes("doctor PASS"))) {
    failures.push(`doctor output did not contain "doctor PASS"`);
  }

  const listenersAfter = nonLoopbackListeners();
  console.log(`[verify:offline] listeners after run: ${listenersAfter.all.join(", ") || "(none)"}`);
  if (listenersAfter.bad.length > 0) {
    failures.push(`non-loopback listeners after run: ${listenersAfter.bad.join(", ")}`);
  }

  // 1. Run-report verdicts.
  let reportSummary = null;
  let reportStatus = null;
  let reportRunHash = null;
  if (existsSync(RUN_REPORT)) {
    try {
      const report = JSON.parse(readFileSync(RUN_REPORT, "utf8"));
      reportStatus = report.status ?? null;
      reportSummary = report.summary ?? null;
      reportRunHash = report.runHash ?? null;
    } catch (e) {
      failures.push(`run report is not valid JSON: ${e.message}`);
    }
  } else {
    failures.push("run report was not written");
  }
  if (reportStatus !== "PASS") failures.push(`run report status is ${JSON.stringify(reportStatus)}, expected "PASS"`);
  if (reportSummary) {
    const { total, pass, contractViolation, notApplicable } = reportSummary;
    if (total !== 30 || pass !== 28 || contractViolation !== 0 || notApplicable !== 2) {
      failures.push(`run report summary unexpected: ${JSON.stringify(reportSummary)}`);
    }
  }
  if (reportRunHash !== EXPECTED_RUN_HASH) {
    failures.push(`runHash ${reportRunHash} != frozen baseline ${EXPECTED_RUN_HASH}`);
  }

  // 2. OS-level connect audit (core suite).
  const audit = parseStraceLog(STRACE_LOG);
  console.log(`[verify:offline] strace connects: ${audit.totalConnects} total, addrs: ${audit.addrs.join(", ") || "(none)"}`);
  if (audit.nonLoopback.length > 0) {
    failures.push(`non-loopback connect targets: ${audit.nonLoopback.join(", ")}`);
  }

  // 2b. OS-level connect audit (doctor phase, FIX-R2 P0-R2-01).
  const doctorAudit = parseStraceLog(DOCTOR_STRACE_LOG);
  console.log(`[verify:offline] doctor strace connects: ${doctorAudit.totalConnects} total, addrs: ${doctorAudit.addrs.join(", ") || "(none)"}`);
  if (doctorAudit.nonLoopback.length > 0) {
    failures.push(`doctor non-loopback connect targets: ${doctorAudit.nonLoopback.join(", ")}`);
  }

  // 3. External-hostname hits.
  const hostHits = countHostnameHits([RUN_LOG, RUN_REPORT, STRACE_LOG]);
  console.log(`[verify:offline] external hostname hits: ${hostHits.hits}`);
  if (hostHits.hits > 0) {
    failures.push(`external hostname hits: ${hostHits.hitFiles.join("; ")}`);
  }
  const doctorHostHits = countHostnameHits([DOCTOR_RUN_LOG, DOCTOR_STRACE_LOG]);
  console.log(`[verify:offline] doctor external hostname hits: ${doctorHostHits.hits}`);
  if (doctorHostHits.hits > 0) {
    failures.push(`doctor external hostname hits: ${doctorHostHits.hitFiles.join("; ")}`);
  }

  // 4. Performance note (book §11: 30-fixture suite ≤120s).
  const withinBudget = durationSec <= 120;
  console.log(`[verify:offline] suite ≤120s: ${withinBudget ? "yes" : "NO"} (${durationSec.toFixed(1)}s)`);
  if (!withinBudget) failures.push(`live suite took ${durationSec.toFixed(1)}s, over the 120s budget`);

  const result = {
    tool: "verify:offline",
    dateUtc: new Date().toISOString(),
    liveRun: {
      exitCode: run.status ?? 1,
      durationMs,
      durationSec: Number(durationSec.toFixed(1)),
      reportPath: RUN_REPORT,
      status: reportStatus,
      summary: reportSummary,
      runHash: reportRunHash,
      expectedRunHash: EXPECTED_RUN_HASH,
      runHashMatchesBaseline: reportRunHash === EXPECTED_RUN_HASH,
    },
    networkAudit: {
      method: "strace -f -e trace=connect (OS-level)",
      totalConnects: audit.totalConnects,
      connectAddresses: audit.addrs,
      nonLoopbackConnects: audit.nonLoopback,
      externalHostnameHits: hostHits.hits,
      externalHostnameHitFiles: hostHits.hitFiles,
      listenersBefore: listenersBefore.all,
      listenersAfter: listenersAfter.all,
      nonLoopbackListeners: [...listenersBefore.bad, ...listenersAfter.bad],
    },
    // FIX-R2 (P0-R2-01): the doctor phase is audited the same way.
    doctor: {
      exitCode: doctor.status ?? 1,
      durationSec: Number(doctorDurationSec.toFixed(1)),
      totalConnects: doctorAudit.totalConnects,
      connectAddresses: doctorAudit.addrs,
      nonLoopbackConnects: doctorAudit.nonLoopback,
      externalHostnameHits: doctorHostHits.hits,
      externalHostnameHitFiles: doctorHostHits.hitFiles,
    },
    externalRequests: audit.nonLoopback.length + hostHits.hits + doctorAudit.nonLoopback.length + doctorHostHits.hits,
    failures,
    verdict: failures.length === 0 ? "PASS" : "FAIL",
  };
  writeFileSync(AUDIT_JSON, JSON.stringify(result, null, 2) + "\n", "utf8");
  console.log(`[verify:offline] audit written to ${AUDIT_JSON}`);

  if (failures.length === 0) {
    console.log("[verify:offline] PASS — live run PASS, doctor PASS, 0 external requests, loopback only");
    return 0;
  }
  console.error(`[verify:offline] FAIL — ${failures.length} failure(s):`);
  for (const f of failures) console.error(`  - ${f}`);
  return 1;
}

process.exit(main());
