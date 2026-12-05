/**
 * P040 ProviderContract — `npm run lint` entry point (T011).
 *
 * Static check over the project's own TypeScript/Python source. There is
 * no ESLint dependency in this repo (T001 locked the toolchain without
 * one), so lint is a purpose-built checker, not a no-op: it fails the
 * run when any of these holds in first-party code
 * (`src/`, `scripts/`, `tests-e2e/`, top-level configs, and the
 * first-party Python runner + tests under `adapters/litellm-python/`):
 *
 *  1. `eval(` / `new Function(` — dynamic code execution.
 *  2. `@ts-ignore` / `@ts-nocheck` — silenced type errors.
 *  3. A `0.0.0.0` listen/bind host (book §12: loopback only) — matched
 *     only at an actual bind site (`listen(…`, `host: …`, `bind(…`),
 *     so audit code that *detects* a wildcard bind by comparing
 *     against the string is not flagged for doing its job.
 *  4. A non-loopback http(s) URL literal used as code (a request target
 *     outside 127.0.0.1/localhost/::1). Mentions inside comments and
 *     docstrings are not code: the LiteLLM runner's docstring explains
 *     that litellm synthesises a fake `https://api.openai.com/v1`
 *     response, and the audit allowlists name vendor hostnames — both
 *     are stripped before matching, so they do not trip this rule and
 *     are not hidden by an allowlist either. RFC 2606 reserved
 *     `example.com/org/net` domains are allowed: they are
 *     non-routable documentation domains, and the one occurrence in
 *     this repo is a test input asserting the runner *refuses* a
 *     non-loopback endpoint before any request is made.
 *     String-aware stripping (T013/F-01): the comment stripper is a
 *     small scanner, not a regex — it blanks comments but keeps
 *     string / template-literal contents verbatim, so the `//` inside
 *     a URL literal is never mistaken for a comment start (the old
 *     regex stripper deleted every URL before the rule could see it,
 *     making `no-external-url` vacuous for TS/JS). A built-in
 *     self-test runs on every invocation: a planted external URL in a
 *     string literal must trip the rule, a URL in a comment and a
 *     loopback URL must not. Known limitation: a regex literal
 *     containing `//` is not specially recognised (no such literal
 *     exists in the scanned tree today); a `//` inside one would be
 *     read as a comment start.
 *  5. A real-looking secret prefix (`sk-live`, `sk-proj-`, `sk-ant-`).
 *     The project's fake key (`FAKE_API_KEY`, `sk-test-…`) is by design
 *     and is not matched by this rule.
 *  6. `TODO` / `FIXME` markers left in first-party code.
 *  7. A first-party Python file that does not compile
 *     (`python3 -m py_compile`).
 *
 * The lint script itself (`scripts/lint.mjs`) is excluded from the
 * pattern scan: its rule definitions are string literals *describing*
 * the forbidden patterns (e.g. the `0.0.0.0` literal inside the
 * wildcard-bind rule), not code that evaluates, binds, or leaks
 * anything. Excluding it avoids a self-referential false positive;
 * the exclusion is this paragraph, not a hidden allowlist.
 *
 * Third-party code (`node_modules/`, `.venv/`, `dist/`, `dist-web/`)
 * is never scanned. Exit 0 = lint PASS, exit 1 = violations listed.
 */

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");

const EXCLUDED_DIRS = new Set([
  "node_modules",
  ".venv",
  "dist",
  "dist-web",
  "__pycache__",
  ".git",
]);

const TS_EXTS = new Set([".ts", ".tsx", ".mjs", ".js"]);
const PY_EXTS = new Set([".py"]);

/** First-party roots, relative to 04_source/. */
const ROOTS = [
  "src",
  "scripts",
  "tests-e2e",
  "adapters/litellm-python",
  "vite.config.ts",
  "vitest.config.ts",
  "playwright.config.ts",
  "tsconfig.json",
];

function collectFiles() {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        if (!EXCLUDED_DIRS.has(entry)) walk(full);
      } else if (st.isFile()) {
        files.push(full);
      }
    }
  };
  for (const root of ROOTS) {
    const full = join(SOURCE_DIR, root);
    const st = statSync(full);
    if (st.isDirectory()) walk(full);
    else files.push(full);
  }
  return files.filter((f) => {
    // The lint script itself is excluded from the pattern scan (see
    // the header note): its rule definitions are string literals
    // describing the forbidden patterns, not code using them.
    if (f === join(HERE, "lint.mjs")) return false;
    const ext = f.slice(f.lastIndexOf("."));
    return TS_EXTS.has(ext) || PY_EXTS.has(ext);
  });
}

/**
 * Strip comments from TS/JS text (// line comments and block comments),
 * keeping line numbers intact so findings still point at real lines.
 *
 * String-aware scanner (T013/F-01): string literals ('...', "...") and
 * template literals (`...${ code }...`) are copied verbatim — the `//`
 * inside a URL literal is part of the string, never a comment start —
 * while comment characters are blanked. Code inside a `${ ... }`
 * interpolation is scanned as code (its own strings/templates nest
 * recursively). A regex-based stripper cannot do this: every
 * `http(s)://` literal contains `//`, so the old implementation
 * deleted each URL before the `no-external-url` rule could see it.
 */
export function stripTsComments(text) {
  let out = "";
  let i = 0;
  const n = text.length;
  const isNewline = (c) => c === "\n" || c === "\r";
  const blank = (c) => (isNewline(c) ? c : " ");

  // Consume a '...' or "..." literal starting at text[i]; copied
  // verbatim (escapes included), advances i past the closing quote.
  function consumeString(quote) {
    out += text[i++];
    while (i < n) {
      const c = text[i];
      out += c;
      i += 1;
      if (c === "\\") {
        if (i < n) {
          out += text[i++];
        }
      } else if (c === quote || isNewline(c)) {
        return;
      }
    }
  }

  // Consume a `...` template literal starting at text[i]; copied
  // verbatim except that `${ ... }` interpolations are scanned as code
  // (comments blanked, nested strings/templates verbatim).
  function consumeTemplate() {
    out += text[i++];
    while (i < n) {
      const c = text[i];
      if (c === "\\") {
        out += c;
        i += 1;
        if (i < n) out += text[i++];
        continue;
      }
      if (c === "`") {
        out += c;
        i += 1;
        return;
      }
      if (c === "$" && text[i + 1] === "{") {
        out += "${";
        i += 2;
        consumeCode(true);
        continue;
      }
      out += c;
      i += 1;
    }
  }

  // Consume code starting at text[i]. When `stopAtInterpEnd` is true
  // (inside a `${ ... }`), stop after the closing `}` that matches the
  // interpolation's opening brace. Comments are blanked; strings and
  // templates are copied verbatim.
  function consumeCode(stopAtInterpEnd) {
    let depth = 0;
    while (i < n) {
      const c = text[i];
      const next = text[i + 1];
      if (c === "/" && next === "/") {
        out += "  ";
        i += 2;
        while (i < n && !isNewline(text[i])) {
          out += " ";
          i += 1;
        }
        continue;
      }
      if (c === "/" && next === "*") {
        out += "  ";
        i += 2;
        while (i < n && !(text[i] === "*" && text[i + 1] === "/")) {
          out += blank(text[i]);
          i += 1;
        }
        if (i < n) {
          out += "  ";
          i += 2;
        }
        continue;
      }
      if (c === "'" || c === '"') {
        consumeString(c);
        continue;
      }
      if (c === "`") {
        consumeTemplate();
        continue;
      }
      if (stopAtInterpEnd && c === "{") {
        depth += 1;
        out += c;
        i += 1;
        continue;
      }
      if (stopAtInterpEnd && c === "}") {
        out += c;
        i += 1;
        if (depth === 0) return;
        depth -= 1;
        continue;
      }
      out += c;
      i += 1;
    }
  }

  consumeCode(false);
  return out;
}

/**
 * Strip Python comments (# ...) and triple-quoted string blocks
 * (docstrings), keeping line numbers intact. Only lines that survive
 * are code; a URL mentioned in a docstring or comment is not a request
 * target.
 */
export function stripPyComments(text) {
  const lines = text.split("\n");
  let inTriple = null;
  const out = [];
  for (const line of lines) {
    let cur = line;
    if (inTriple) {
      const end = cur.indexOf(inTriple);
      if (end === -1) {
        out.push("");
        continue;
      }
      cur = " ".repeat(end + 3) + cur.slice(end + 3);
      inTriple = null;
    }
    // Remove triple-quoted blocks starting on this line.
    for (;;) {
      const sq = cur.indexOf("'''");
      const dq = cur.indexOf('"""');
      let idx = -1;
      let quote = null;
      if (sq !== -1 && (dq === -1 || sq < dq)) {
        idx = sq;
        quote = "'''";
      } else if (dq !== -1) {
        idx = dq;
        quote = '"""';
      }
      if (idx === -1) break;
      const rest = cur.slice(idx + 3);
      const end = rest.indexOf(quote);
      if (end === -1) {
        cur = cur.slice(0, idx);
        inTriple = quote;
        break;
      }
      cur = cur.slice(0, idx) + " ".repeat(3) + rest.slice(0, end) + " ".repeat(3) + rest.slice(end + 3);
    }
    const hash = cur.indexOf("#");
    if (hash !== -1) cur = cur.slice(0, hash);
    out.push(cur);
  }
  return out.join("\n");
}

const RULES = [
  {
    id: "no-eval",
    pattern: /(?:^|[^\w$.])eval\s*\(|new\s+Function\s*\(/,
    message: "dynamic code execution (eval / new Function)",
  },
  {
    id: "no-ts-suppression",
    pattern: /@ts-ignore|@ts-nocheck/,
    message: "silenced type error (@ts-ignore / @ts-nocheck)",
  },
  {
    id: "no-wildcard-bind",
    pattern: /listen\s*\([^)]*0\.0\.0\.0|host\s*:\s*["']0\.0\.0\.0["']|bind\s*\([^)]*0\.0\.0\.0/,
    message: "non-loopback bind host 0.0.0.0",
  },
  {
    id: "no-external-url",
    pattern: /https?:\/\/(?!127\.0\.0\.1|localhost|\[?::1\]?|[^/'"\s]*example\.(?:com|org|net))[^\s"'`]+/,
    message: "non-loopback http(s) URL literal in code",
  },
  {
    id: "no-real-key-prefix",
    pattern: /sk-live|sk-proj-|sk-ant-/,
    message: "real-looking secret prefix",
  },
];

const MARKER_PATTERN = /\bTODO\b|\bFIXME\b/;

/**
 * Regression self-test for F-01 (runs on every lint invocation, so
 * the gate tests itself): a planted external URL inside a string
 * literal must trip `no-external-url`, while the same URL in a comment
 * and a loopback URL in code must not. If this fails, the rule is
 * vacuous again and lint must fail loudly rather than report green.
 */
export function lintSelfTest() {
  const urlRule = RULES.find((rule) => rule.id === "no-external-url");
  const planted = [
    'const u = "https://api.openai.com/v1";',
    "// see https://api.openai.com/v1 for the vendor docs",
    "const v = 'http://127.0.0.1:8080/x';",
    "const w = `https://api.anthropic.com/v1/messages`;",
  ].join("\n");
  const code = stripTsComments(planted);
  const hits = code
    .split("\n")
    .filter((line) => urlRule.pattern.test(line));
  return hits.length === 2;
}

function main() {
  const files = collectFiles();
  const violations = [];
  const pyFiles = [];

  if (!lintSelfTest()) {
    violations.push(
      "[lint-self-test] no-external-url rule is vacuous: a planted external URL in a string literal did not trip it (T013/F-01 regression)",
    );
  }

  for (const file of files) {
    const rel = file.slice(SOURCE_DIR.length + 1);
    const text = readFileSync(file, "utf8");
    const isPy = file.endsWith(".py");
    if (isPy) pyFiles.push(file);
    const code = isPy ? stripPyComments(text) : stripTsComments(text);
    const codeLines = code.split("\n");
    const rawLines = text.split("\n");
    for (const rule of RULES) {
      codeLines.forEach((line, i) => {
        if (rule.pattern.test(line)) {
          violations.push(`${rel}:${i + 1}: [${rule.id}] ${rule.message}: ${line.trim().slice(0, 120)}`);
        }
      });
    }
    // TODO/FIXME are comment markers by nature: check raw lines, but
    // only in first-party files (third-party dirs are never collected).
    rawLines.forEach((line, i) => {
      if (MARKER_PATTERN.test(line)) {
        violations.push(`${rel}:${i + 1}: [leftover-marker] TODO/FIXME left in first-party code: ${line.trim().slice(0, 120)}`);
      }
    });
  }

  // Python compile check over the first-party Python files.
  if (pyFiles.length > 0) {
    const r = spawnSync("python3", ["-m", "py_compile", ...pyFiles], {
      cwd: SOURCE_DIR,
      encoding: "utf-8",
    });
    if (r.status !== 0) {
      violations.push(`[py-compile] python3 -m py_compile failed:\n${r.stderr ?? ""}${r.stdout ?? ""}`);
    }
  }

  console.log(`[lint] scanned ${files.length} first-party files (${pyFiles.length} Python)`);
  if (violations.length === 0) {
    console.log("[lint] PASS — no violations");
    return 0;
  }
  console.error(`[lint] FAIL — ${violations.length} violation(s):`);
  for (const v of violations) console.error(`  ${v}`);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
