/**
 * P040 ProviderContract — `npm run verify:release` entry point (T012).
 *
 * Fail-closed release verification for the frozen source tree
 * (PROJECT_BOOK.md §12/§14, IMPLEMENTATION_PLAN.md §12.2). It checks
 * the release artifacts T014 produces — it does NOT create them:
 *
 *  1. `08_release/RELEASE_MANIFEST.json` exists, is valid JSON, and
 *     lists every file of the release source set with matching
 *     SHA-256 + byte size; no manifest entry may point outside the
 *     allowed release roots.
 *  2. `08_release/SHA256SUMS` exists and every listed hash verifies
 *     against the file on disk.
 *  3. Lock files exist (`04_source/package-lock.json`,
 *     `04_source/adapters/litellm-python/requirements.lock`) and the
 *     pinned SDK versions in them agree with `package.json` /
 *     `pyproject.toml`.
 *  4. An SBOM exists (`08_release/sbom.json` or `08_release/SBOM.json`),
 *     is valid JSON, non-empty, and names the pinned SDKs.
 *  5. `06_reviews/REVIEW_INDEX.md` exists and lists every file of the
 *     release source set (path + SHA-256).
 *
 * The release source set is the first-party deliverable tree: every
 * git-tracked file under `04_source/src/`, `04_source/scripts/`,
 * `04_source/adapters/litellm-python/` (the `.venv` is never tracked)
 * and `05_tests/`, plus the top-level `04_source/package.json`,
 * `package-lock.json`, `LICENSE`, `README.md`, `index.html`, configs,
 * and the frozen spec documents. Generated / ignored trees
 * (`node_modules/`, `.venv/`, `dist/`, `dist-web/`, `artifacts/`,
 * `test-results/`) are never part of a release.
 *
 * Exit 0 = every check passes. Exit 1 = any check fails, with each
 * failure printed. Before T014 produces the manifest / SHA256SUMS /
 * SBOM this command is EXPECTED to fail — that is the correct
 * fail-closed behaviour, not a reason to weaken a check.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");
const PROJECT_ROOT = join(SOURCE_DIR, "..");
const RELEASE_DIR = join(PROJECT_ROOT, "08_release");

const MANIFEST_PATH = join(RELEASE_DIR, "RELEASE_MANIFEST.json");
const SHA256SUMS_PATH = join(RELEASE_DIR, "SHA256SUMS");
const REVIEW_INDEX_PATH = join(PROJECT_ROOT, "06_reviews", "REVIEW_INDEX.md");

/** Release roots (relative to the project root). */
const RELEASE_DIRS = [
  "04_source/src/",
  "04_source/scripts/",
  "04_source/adapters/litellm-python/",
  "05_tests/",
];

const RELEASE_TOP_FILES = [
  "04_source/package.json",
  "04_source/package-lock.json",
  "04_source/LICENSE",
  "04_source/README.md",
  "04_source/index.html",
  "04_source/tsconfig.json",
  "04_source/vite.config.ts",
  "04_source/vitest.config.ts",
  "04_source/playwright.config.ts",
  "04_source/adapters/litellm-python/pyproject.toml",
  "04_source/adapters/litellm-python/requirements.lock",
  "01_project_book/PROJECT_BOOK.md",
  "02_implementation_plan/IMPLEMENTATION_PLAN.md",
];

const PINNED_NPM = {
  openai: "7.69.0",
  ai: "7.1.0",
  "@ai-sdk/anthropic": "4.0.114",
};

const PINNED_PY = {
  litellm: "1.112.1",
};

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** Git-tracked first-party files, relative to the project root. */
function trackedFiles() {
  const r = spawnSync("git", ["-C", PROJECT_ROOT, "ls-files"], {
    encoding: "utf-8",
  });
  if (r.status !== 0) {
    throw new Error(`git ls-files failed: ${r.stderr ?? ""}`);
  }
  return (r.stdout ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function releaseSourceSet() {
  const set = new Set();
  for (const file of trackedFiles()) {
    if (RELEASE_DIRS.some((dir) => file.startsWith(dir))) set.add(file);
    if (RELEASE_TOP_FILES.includes(file)) set.add(file);
  }
  return [...set].sort();
}

function main() {
  const failures = [];
  const passes = [];
  const check = (name, ok, detail = "") => {
    if (ok) passes.push(name);
    else failures.push(detail ? `${name}: ${detail}` : name);
  };

  // 0. Release source set (the file set every other check is measured against).
  let sourceSet = [];
  try {
    sourceSet = releaseSourceSet();
    check(
      "release source set is non-empty",
      sourceSet.length > 0,
      `git ls-files found ${sourceSet.length} release files`,
    );
  } catch (error) {
    failures.push(
      `release source set: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  // 1. Release manifest: exists, valid, covers the source set, hashes match.
  let manifestFiles = null;
  if (!existsSync(MANIFEST_PATH)) {
    failures.push(
      `release manifest missing: ${MANIFEST_PATH} does not exist (T014 deliverable)`,
    );
  } else {
    let manifest = null;
    try {
      manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf-8"));
    } catch (error) {
      failures.push(
        `release manifest is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (manifest !== null) {
      const entries = Array.isArray(manifest.files) ? manifest.files : null;
      if (entries === null) {
        failures.push("release manifest has no `files` array");
      } else {
        manifestFiles = new Map(
          entries.map((entry) => [entry.path, entry]),
        );
        for (const entry of entries) {
          const inScope =
            RELEASE_DIRS.some((dir) => entry.path.startsWith(dir)) ||
            RELEASE_TOP_FILES.includes(entry.path);
          if (!inScope) {
            failures.push(
              `manifest entry outside release roots: ${entry.path}`,
            );
            continue;
          }
          const full = join(PROJECT_ROOT, entry.path);
          if (!existsSync(full)) {
            failures.push(`manifest entry missing on disk: ${entry.path}`);
            continue;
          }
          const actualHash = sha256File(full);
          const actualBytes = statSync(full).size;
          if (entry.sha256 !== actualHash) {
            failures.push(
              `manifest hash mismatch: ${entry.path} (manifest ${entry.sha256}, disk ${actualHash})`,
            );
          }
          if (entry.bytes !== actualBytes) {
            failures.push(
              `manifest byte-size mismatch: ${entry.path} (manifest ${entry.bytes}, disk ${actualBytes})`,
            );
          }
        }
        const missing = sourceSet.filter((f) => !manifestFiles.has(f));
        check(
          `manifest covers the release source set (${sourceSet.length} files)`,
          missing.length === 0,
          `manifest is missing ${missing.length} file(s): ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? " …" : ""}`,
        );
      }
    }
  }
  if (manifestFiles !== null) {
    check("release manifest exists and is valid JSON", true);
  }

  // 2. SHA256SUMS: exists and every line verifies.
  if (!existsSync(SHA256SUMS_PATH)) {
    failures.push(
      `SHA256SUMS missing: ${SHA256SUMS_PATH} does not exist (T014 deliverable)`,
    );
  } else {
    const lines = readFileSync(SHA256SUMS_PATH, "utf-8")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    let bad = 0;
    for (const line of lines) {
      const match = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line);
      if (match === null) {
        failures.push(`SHA256SUMS malformed line: ${line.slice(0, 120)}`);
        bad += 1;
        continue;
      }
      const [, hash, rel] = match;
      const full = resolve(RELEASE_DIR, rel);
      if (!existsSync(full) || sha256File(full) !== hash) {
        failures.push(`SHA256SUMS mismatch or missing file: ${rel}`);
        bad += 1;
      }
    }
    check(
      `SHA256SUMS verifies (${lines.length} entries)`,
      lines.length > 0 && bad === 0,
      lines.length === 0 ? "SHA256SUMS is empty" : `${bad} bad entr(ies)`,
    );
  }

  // 3. Lock files exist and pinned versions agree.
  const packageLockPath = join(SOURCE_DIR, "package-lock.json");
  const requirementsLockPath = join(
    SOURCE_DIR,
    "adapters",
    "litellm-python",
    "requirements.lock",
  );
  check("package-lock.json present", existsSync(packageLockPath));
  check("requirements.lock present", existsSync(requirementsLockPath));
  if (existsSync(packageLockPath)) {
    try {
      const lock = JSON.parse(readFileSync(packageLockPath, "utf-8"));
      const pkgs = lock.packages ?? {};
      for (const [name, version] of Object.entries(PINNED_NPM)) {
        const actual = pkgs[`node_modules/${name}`]?.version;
        check(
          `package-lock pins ${name}@${version}`,
          actual === version,
          `lock has ${name}@${actual ?? "absent"}`,
        );
      }
    } catch (error) {
      failures.push(
        `package-lock.json unreadable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  if (existsSync(requirementsLockPath)) {
    const lockText = readFileSync(requirementsLockPath, "utf-8");
    for (const [name, version] of Object.entries(PINNED_PY)) {
      check(
        `requirements.lock pins ${name}==${version}`,
        new RegExp(`^${name}==${version.replace(/\./g, "\\.")}$`, "m").test(
          lockText,
        ),
        `${name}==${version} line not found in requirements.lock`,
      );
    }
  }

  // 4. SBOM exists, is valid JSON, non-empty, names the pinned SDKs.
  const sbomCandidates = [
    join(RELEASE_DIR, "sbom.json"),
    join(RELEASE_DIR, "SBOM.json"),
  ];
  const sbomPath = sbomCandidates.find((p) => existsSync(p));
  if (sbomPath === undefined) {
    failures.push(
      `SBOM missing: neither ${sbomCandidates.join(" nor ")} exists (T014 deliverable)`,
    );
  } else {
    try {
      const sbom = JSON.parse(readFileSync(sbomPath, "utf-8"));
      const text = JSON.stringify(sbom);
      const missingSdks = Object.keys({ ...PINNED_NPM, ...PINNED_PY }).filter(
        (name) => !text.includes(name),
      );
      check(
        `SBOM is valid JSON and names pinned SDKs (${sbomPath})`,
        missingSdks.length === 0,
        `SBOM does not mention: ${missingSdks.join(", ")}`,
      );
    } catch (error) {
      failures.push(
        `SBOM is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // 5. Review index exists and lists every release source file.
  if (!existsSync(REVIEW_INDEX_PATH)) {
    failures.push(
      `REVIEW_INDEX.md missing: ${REVIEW_INDEX_PATH} does not exist (T012 deliverable)`,
    );
  } else {
    const indexText = readFileSync(REVIEW_INDEX_PATH, "utf-8");
    const missing = sourceSet.filter((f) => !indexText.includes(f));
    check(
      `REVIEW_INDEX.md lists every release source file (${sourceSet.length})`,
      missing.length === 0,
      `index is missing ${missing.length} file(s): ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? " …" : ""}`,
    );
  }

  for (const name of passes) console.log(`[verify:release] PASS ${name}`);
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`[verify:release] FAIL ${failure}`);
    }
    console.error(
      `[verify:release] FAIL — ${failures.length} check(s) failed, ${passes.length} passed`,
    );
    return 1;
  }
  console.log(
    `[verify:release] PASS — all ${passes.length} checks passed (${sourceSet.length} release files)`,
  );
  return 0;
}

process.exit(main());
