/**
 * P040 ProviderContract — CLI npm entry point (T009).
 *
 * 1. Builds the TypeScript sources (`npm run build`).
 * 2. Runs the built CLI (`dist/cli/main.js`) with the caller's args,
 *    inheriting stdio, and exits with the CLI's exit code.
 *
 * Usage (from 04_source/):
 *   npm run contract:run -- --suite core --out artifacts/run.json
 *   npm run contract:mutations -- --out artifacts/mutations.json
 *   npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json
 *   npm run verify:report -- artifacts/run.json
 *   node scripts/provider-contract.mjs doctor
 */

import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");

function main() {
  const build = spawnSync("npm", ["run", "build"], {
    cwd: SOURCE_DIR,
    stdio: "inherit",
    shell: false,
  });
  if (build.status !== 0) {
    console.error("build failed; cannot run provider-contract");
    process.exit(1);
  }
  const args = process.argv.slice(2);
  const result = spawnSync(
    "node",
    [join(SOURCE_DIR, "dist", "cli", "main.js"), ...args],
    { cwd: SOURCE_DIR, stdio: "inherit", shell: false },
  );
  process.exit(result.status ?? 1);
}

main();
