// P040-T014 privacy scan (committed; tightened from the T011 ephemeral helper
// /tmp/t011-privacy-scan.mjs).
//
// RULE CHANGE (T013 caveat 1 / T014 item 3):
//   OLD: /sk-live|sk-proj-|sk-ant-[A-Za-z0-9]{8,}/
//     Regex alternation meant the bare prefix names `sk-live` and `sk-proj-`
//     flagged on their own, with NO key material after them. That produced
//     2 false hits: bare prefix-name mentions in T011's report prose
//     (07_evidence/t011/T011_REPORT.md:74) and its handoff diff.patch.
//     Those are mentions of prefix names, not credentials.
//   NEW: a prefix only flags when followed by actual key-like material:
//     /(?:sk-live[-_]|sk-proj-|sk-ant-)[A-Za-z0-9_-]{8,}|sk_live_[A-Za-z0-9]{8,}/
//     i.e. one of the three prefixes PLUS at least 8 characters of
//     key-like material ([A-Za-z0-9_-]). Real keys are far longer
//     (OpenAI sk-proj- + ~20-58 chars; Anthropic sk-ant-api03- + ~93 chars;
//     Stripe sk_live_ + 24+ chars), so real-credential detection is NOT
//     weakened: any real key still flags. A bare mention, a prefix in
//     backticks, or a prefix followed by punctuation/space no longer flags.
//   The fake-key literal check is unchanged: the project's sanctioned fake
//   placeholder values (collected from the adapter sources) must appear
//   0 times in artifacts/logs/reports.
//
// Prints COUNTS only, never secret values. Source files themselves are NOT
// scanned: the fake key is defined there by design.
// Usage: node privacy-scan.mjs [--extra-root <dir>]...
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = "/home/hatch/workspace/projects/P040-providercontract";
const SRC = join(ROOT, "04_source");
const secrets = new Set();
for (const f of [
  "src/adapters/openai/openai-adapter.ts",
  "src/adapters/vercel-anthropic/vercel-anthropic-adapter.ts",
  "src/adapters/litellm/litellm-adapter.ts",
  "adapters/litellm-python/runner.py",
]) {
  const text = readFileSync(join(SRC, f), "utf8");
  for (const m of text.matchAll(/FAKE_API_KEY\s*[:=]\s*["']([^"']+)["']/g)) secrets.add(m[1]);
  for (const m of text.matchAll(/["'](sk-test-[A-Za-z0-9_-]+)["']/g)) secrets.add(m[1]);
}
console.log(`fake-key distinct values collected: ${secrets.size}`);

// Tightened (T014): prefix + >=8 chars of key-like material. Bare prefix
// mentions (no material after the prefix) do NOT match.
const REAL_KEY = /(?:sk-live[-_]|sk-proj-|sk-ant-)[A-Za-z0-9_-]{8,}|sk_live_[A-Za-z0-9]{8,}/;
// Default scan roots = the T011 gate scope (the defined gate: artifacts,
// logs, reports). Extra roots can be added with --extra-root for a broader
// informational sweep; note that a broad sweep over ALL handoffs + reviews
// finds 33 quotes of the sanctioned fake placeholder value in historical
// diff.patch files and review packs (the diffs record the source lines
// that introduced the placeholder, and review packs quote adapter source)
// — those are historical records, not credentials, and are NOT part of
// the T011 gate scope. Real-credential hits are 0 in every scope.
const SCAN_ROOTS = [
  join(ROOT, "07_evidence"),
  join(SRC, "artifacts"),
  join(ROOT, "03_tasks/handoffs/P040-T011"),
  join(SRC, "test-results"),
];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--extra-root" && args[i + 1]) SCAN_ROOTS.push(args[++i]);
}
const SKIP_EXT = new Set([".png"]);
let filesScanned = 0, secretHits = 0, realKeyHits = 0;
const hitFiles = [];
function walk(dir) {
  let entries;
  try { entries = readdirSync(dir); } catch { return; }
  for (const e of entries) {
    const full = join(dir, e);
    const st = statSync(full);
    if (st.isDirectory()) { walk(full); continue; }
    if (!st.isFile() || SKIP_EXT.has(full.slice(full.lastIndexOf(".")))) continue;
    let text;
    try { text = readFileSync(full, "utf8"); } catch { continue; }
    filesScanned++;
    let hits = 0;
    for (const s of secrets) { if (s.length >= 8) hits += text.split(s).length - 1; }
    const real = (text.match(REAL_KEY) ?? []).length;
    if (hits > 0 || real > 0) hitFiles.push(`${full}: fakeKeyHits=${hits} realKeyHits=${real}`);
    secretHits += hits; realKeyHits += real;
  }
}
for (const r of SCAN_ROOTS) walk(r);
console.log(`files scanned: ${filesScanned}`);
console.log(`fake-key literal hits in artifacts/logs/reports: ${secretHits}`);
console.log(`real-key-prefix hits: ${realKeyHits}`);
for (const h of hitFiles) console.log(`HIT ${h}`);
console.log(`privacy-scan verdict: ${secretHits + realKeyHits === 0 ? "PASS (0)" : "FAIL"}`);
process.exit(secretHits + realKeyHits === 0 ? 0 : 1);
