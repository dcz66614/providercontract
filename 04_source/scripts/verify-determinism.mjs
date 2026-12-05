/**
 * P040 ProviderContract — `npm run verify:determinism` entry point (T008).
 *
 * Runs the Oracle N times (default 100) as separate processes over the
 * fixed inputs (30 clean fixtures + 18 mutations) and requires all N
 * SHA-256 run hashes to be identical (PROJECT_BOOK.md §11:
 * determinism 100/100). Each run is a fresh `node` process, so the
 * check covers cross-process determinism (no hidden in-process state,
 * no timestamps, no map-order dependence), not just an in-process loop.
 *
 * Usage: `npm run verify:determinism -- --runs 100`
 * Writes the hash list to `07_evidence/t008/determinism-100-hashes.txt`.
 * Exit 0 = all hashes identical; exit 1 otherwise.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");
const PROJECT_ROOT = join(SOURCE_DIR, "..");
const EVIDENCE_DIR = join(PROJECT_ROOT, "07_evidence", "t008");

function parseRuns(argv) {
  const index = argv.indexOf("--runs");
  if (index === -1) return 100;
  const value = Number(argv[index + 1]);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`--runs must be a positive integer (got ${argv[index + 1]})`);
  }
  return value;
}

function main() {
  const runs = parseRuns(process.argv.slice(2));
  const build = spawnSync("npm", ["run", "build"], {
    cwd: SOURCE_DIR,
    stdio: "inherit",
    shell: false,
  });
  if (build.status !== 0) {
    console.error("build failed; cannot verify determinism");
    process.exit(1);
  }
  const hashes = [];
  for (let i = 0; i < runs; i += 1) {
    const result = spawnSync(
      "node",
      [join(HERE, "determinism-worker.mjs")],
      { cwd: SOURCE_DIR, encoding: "utf-8" },
    );
    if (result.status !== 0) {
      console.error(`run ${i + 1}/${runs} failed: ${result.stderr}`);
      process.exit(1);
    }
    const line = (result.stdout ?? "").trim();
    const match = /^RUN_SHA256 ([0-9a-f]{64})$/.exec(line);
    if (match === null) {
      console.error(`run ${i + 1}/${runs}: unexpected worker output: ${line}`);
      process.exit(1);
    }
    hashes.push(match[1]);
    if ((i + 1) % 20 === 0 || i === runs - 1) {
      console.log(`run ${i + 1}/${runs}: ${match[1]}`);
    }
  }
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    join(EVIDENCE_DIR, `determinism-${runs}-hashes.txt`),
    `${hashes.join("\n")}\n`,
    "utf-8",
  );
  const unique = new Set(hashes);
  console.log(`\n${runs} runs, ${unique.size} distinct SHA-256 hash(es)`);
  if (unique.size === 1) {
    console.log(`verify:determinism PASS — ${runs}/${runs} identical (${hashes[0]})`);
    return;
  }
  console.error("verify:determinism FAIL — run hashes differ");
  for (const [index, hash] of hashes.entries()) {
    console.error(` run ${index + 1}: ${hash}`);
  }
  process.exit(1);
}

main();
