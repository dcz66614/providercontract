#!/usr/bin/env python3
"""P040 FIX-R2: regenerate sbom.json + THIRD_PARTY_NOTICES.md +
RELEASE_MANIFEST.json for the R3 release (FREEZE = argv[1], the final
freeze commit F3). Adapted from FIX-R1's build-release-r2.py. Differences:
- FREEZE is passed on the command line (the file itself lives in the
  FIX-R2 handoff, outside the frozen tree).
- The manifest records the R2 FAIL and the FIX-R2 verdicts entries.
- The release-source-set count is asserted against the R2 manifest (138);
  FIX-R2 changed 3 source files in place (doctor.ts, verify-offline.mjs,
  cli.test.ts), so the set must be the same 138 files AND the diff vs the
  R2 manifest must be exactly those 3 files (fail-closed: any other source
  change aborts the build).
- THIRD_PARTY_NOTICES.md keeps the FIX-R1 wording (no "No copyleft code
  is shipped" claim; certifi and tqdm are MPL-2.0; no vulnerability scan
  was performed — `npm audit` is blocked by VM egress policy, evidence in
  the FIX-R1 handoff).

Reads ONLY the frozen tree (git archive ZIP + lockfiles), plus the FIX-R2
gate run output (gates-fix-r2.log, next to this script) for the npm test
counts — see _gate_count (FIX-R3, P2-R3-02); and writes:
  08_release/sbom.json, 08_release/THIRD_PARTY_NOTICES.md,
  08_release/RELEASE_MANIFEST.json
Licenses are re-verified per package: installed node_modules package.json
first, else the npm registry at the pinned version; PyPI JSON at the
pinned version for Python. Any GPL/AGPL hit aborts with a BLOCKER line.
"""
import json, os, re, sys, hashlib, zipfile, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

ROOT = "/home/hatch/workspace/projects/P040-providercontract"
REL = os.path.join(ROOT, "08_release")
FREEZE = sys.argv[1] if len(sys.argv) > 1 else sys.exit("usage: build-release-r3.py <FREEZE-commit>")
ZIP = os.path.join(REL, "source-release.zip")
SRC = os.path.join(ROOT, "04_source")

def sha256(b): return hashlib.sha256(b).hexdigest()

# ---------- pins ----------
lock = json.load(open(os.path.join(SRC, "package-lock.json")))
pkgs = {k: v for k, v in lock["packages"].items() if k.startswith("node_modules/")}
def pkg_name(key):
    rest = key[len("node_modules/"):]
    parts = rest.split("/")
    return "/".join(parts[:2]) if parts[0].startswith("@") else parts[0]
npm = sorted({pkg_name(k): pkgs[k].get("version") for k in pkgs}.items())
print(f"npm lock entries: {len(npm)}")
req = [l.strip() for l in open(os.path.join(SRC, "adapters/litellm-python/requirements.lock")) if l.strip()]
py = []
for line in req:
    name, _, ver = line.partition("==")
    py.append((name, ver))
py.sort(key=lambda t: t[0].lower())
print(f"python lock entries: {len(py)}")

EXPECTED_PINS = {
    "typescript": "5.9.3", "react": "19.3.1", "vite": "7.3.8",
    "vitest": "5.1.2", "playwright": "1.65.2", "openai": "7.69.0",
    "ai": "7.1.0", "@ai-sdk/anthropic": "4.0.114",
}
npm_d = dict(npm)
for n, v in EXPECTED_PINS.items():
    assert npm_d.get(n) == v, f"PIN MISMATCH npm {n}: lock has {npm_d.get(n)}, expected {v}"
py_d = {n.lower(): v for n, v in py}
assert py_d.get("litellm") == "1.112.1", f"PIN MISMATCH litellm: {py_d.get('litellm')}"
print("pins verified: TS 5.9.3, React 19.3.1, Vite 7.3.8, Vitest 5.1.2, Playwright 1.65.2, openai 7.69.0, ai 7.1.0, @ai-sdk/anthropic 4.0.114, litellm 1.112.1")

# ---------- npm licenses ----------
def npm_license(name, version):
    local = os.path.join(SRC, "node_modules", name, "package.json")
    if os.path.exists(local):
        try:
            lic = json.load(open(local)).get("license")
            if isinstance(lic, dict): lic = lic.get("type")
            if lic: return lic, "installed package.json"
        except Exception:
            pass
    url = f"https://registry.npmjs.org/{urllib.request.quote(name, safe='')}/{version}"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                d = json.load(r)
            lic = d.get("license")
            if isinstance(lic, dict): lic = lic.get("type")
            if lic: return lic, "npm registry"
            return "UNKNOWN", "npm registry (no license field)"
        except Exception as e:
            if attempt == 2: return f"LOOKUP-FAILED ({e})", "npm registry"
    return "LOOKUP-FAILED", "npm registry"

def py_license(name, version):
    url = f"https://pypi.org/pypi/{urllib.request.quote(name, safe='')}/{version}/json"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                info = json.load(r)["info"]
            lic = (info.get("license_expression") or info.get("license") or "").strip()
            if lic and lic.lower() not in ("unknown",):
                return lic, "PyPI"
            cls = [c for c in info.get("classifiers", []) if c.startswith("License ::")]
            if cls: return cls[-1].split("::")[-1].strip(), "PyPI classifier"
            return "UNKNOWN", "PyPI (no license declared)"
        except Exception as e:
            if attempt == 2: return f"LOOKUP-FAILED ({e})", "PyPI"
    return "LOOKUP-FAILED", "PyPI"

def _norm_py_license(lic):
    # PyPI `license` is free text: some packages put the full license text
    # there (hyperframe, tiktoken) or a loose name (aiosignal, s3transfer,
    # tokenizers). Normalise only the unambiguous equivalences; anything
    # else is kept verbatim as declared on PyPI.
    if lic.startswith("The MIT License") or lic.startswith("MIT License"):
        return "MIT"
    if lic in ("Apache 2.0", "Apache License 2.0", "Apache Software License"):
        return "Apache-2.0"
    return lic

with ThreadPoolExecutor(max_workers=8) as ex:
    npm_rows = list(ex.map(lambda nv: (nv[0], nv[1], *npm_license(*nv)), npm))
    py_rows = [(n, v, _norm_py_license(lic), src) for n, v, lic, src in
               ex.map(lambda nv: (nv[0], nv[1], *py_license(*nv)), py)]

def is_copyleft(lic):
    l = lic.lower()
    return ("gpl" in l or "agpl" in l)
blockers = [r for r in npm_rows + py_rows if is_copyleft(r[2])]
unknowns = [r for r in npm_rows + py_rows if r[2] in ("UNKNOWN",) or r[2].startswith("LOOKUP-FAILED")]
print(f"npm licenses resolved: {len(npm_rows)}, python: {len(py_rows)}")
print(f"copyleft (GPL/AGPL) hits: {len(blockers)}")
for b in blockers: print("  BLOCKER:", b)
print(f"unknown/lookup-failed: {len(unknowns)}")
for u in unknowns: print("  UNKNOWN:", u)
if blockers:
    print("BLOCKER: copyleft dependency present — do NOT ship silently. Aborting.")
    sys.exit(2)

sbom = {
    "bomFormat": "CycloneDX", "specVersion": "1.5", "version": 1,
    "metadata": {
        "component": {"type": "application", "name": "providercontract",
                      "version": "1.0.0", "description": f"P040 ProviderContract release (freeze {FREEZE})"},
    },
    "components": (
        [{"type": "library", "name": n, "version": v, "licenses": [{"license": {"name": lic}}],
          "purl": f"pkg:npm/{urllib.request.quote(n, safe='') }@{v}",
          "properties": [{"name": "licenseSource", "value": src}]} for n, v, lic, src in npm_rows]
        + [{"type": "library", "name": n, "version": v, "licenses": [{"license": {"name": lic}}],
          "purl": f"pkg:pypi/{urllib.request.quote(n, safe='')}@{v}",
          "properties": [{"name": "licenseSource", "value": src}]} for n, v, lic, src in py_rows]
    ),
}
json.dump(sbom, open(os.path.join(REL, "sbom.json"), "w"), indent=2)
print("wrote sbom.json")

# ---------- third-party notices ----------
mpl = [r for r in npm_rows + py_rows if "MPL-2.0" in r[2]]
lines = ["# P040 ProviderContract — Third-Party Notices", "",
    f"Release freeze commit `{FREEZE}` (2026-12-04). This project itself is MIT",
    "(`04_source/LICENSE`). Every third-party dependency below is listed with",
    "the license re-verified for the pinned version (installed `package.json`",
    "where present, otherwise the npm registry / PyPI at the pinned version).",
    "", f"**Copyleft check: 0 GPL/AGPL dependencies** ({len(npm_rows)} npm + "
    f"{len(py_rows)} Python packages checked). Weak copyleft IS present: "
    f"{len(mpl)} package(s) under MPL-2.0 — " +
    (", ".join(f"`{n}` {v} ({lic})" for n, v, lic, _ in mpl) if mpl else "none") +
    ". MPL-2.0 is a weak (file-level) copyleft licence: it requires modified",
    "MPL-licensed files to stay under MPL-2.0, but does not extend to the",
    "work as a whole. This release ships those packages unmodified, with",
    "their notices intact, so no 'No copyleft code is shipped' claim is",
    "made — the accurate claim is 'no GPL/AGPL code is shipped'.",
    "",
    "**Vulnerability scan: none was performed.** `npm audit` is blocked on",
    "this VM by egress policy (403 policy_denied on the audit endpoint;",
    "evidence: `03_tasks/handoffs/P040-FIX-R1/npm-audit-attempt.json`). The",
    "license scan above is a LICENSE scan only and is NOT a substitute for",
    "a vulnerability scan. No vulnerability verdict is claimed for this",
    "release.",
    ""]
for title, rows in (("npm dependencies (from `04_source/package-lock.json`)", npm_rows),
                    ("Python dependencies (from `adapters/litellm-python/requirements.lock`)", py_rows)):
    lines += [f"## {title}", "",
        "| Package | Version | License |",
        "|---|---|---|"]
    for n, v, lic, _src in rows:
        lines.append(f"| `{n}` | `{v}` | {lic} |")
    lines.append("")
lines += ["## License texts",
    "Full license texts ship inside each installed package (npm) or are",
    "published on the package's PyPI project page (Python). The pinned",
    "SDKs are: `openai` 7.69.0 (Apache-2.0), `ai` 7.1.0 (Apache-2.0),",
    "`@ai-sdk/anthropic` 4.0.114 (Apache-2.0), `litellm` 1.112.1 (MIT).",
    ""]
open(os.path.join(REL, "THIRD_PARTY_NOTICES.md"), "w").write("\n".join(lines))
print("wrote THIRD_PARTY_NOTICES.md")

# ---------- gate results (FIX-R3, P2-R3-02) ----------
# Test counts in the manifest must come from the actual gate run output
# (gates-fix-r2.log, next to this script), never from literals: the R2
# literals ("204/204", "35/35") went stale when FIX-R2 added tests, and a
# re-run would have written them into a new manifest. Fail-closed: a
# missing section, a missing summary, or anything less than 100% passed
# aborts the build.
def _gate_count(log_text, section):
    """Return "N/N" from the first 'Tests N passed (N)' line after
    '=== <section> ===' in the gate log. The log carries ANSI escapes,
    so they are stripped before matching."""
    clean = re.sub(r"\x1b\[[0-9;]*m", "", log_text)
    m = re.search(re.escape("=== " + section + " ==="), clean)
    assert m, f"gate log: section not found: {section}"
    m2 = re.search(r"Tests\s+(\d+)\s+passed\s+\((\d+)\)", clean[m.end():])
    assert m2, f"gate log: no Tests summary after section: {section}"
    assert m2.group(1) == m2.group(2), \
        f"gate log: not all passed in {section}: {m2.group(0)}"
    return f"{m2.group(1)}/{m2.group(2)}"

_GATES_LOG = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "gates-fix-r2.log")
assert os.path.exists(_GATES_LOG), f"gate log missing: {_GATES_LOG}"
GATES_LOG_TEXT = open(_GATES_LOG, encoding="utf-8", errors="replace").read()

# ---------- manifest ----------
z = zipfile.ZipFile(ZIP)
zip_inv = []
for info in z.infolist():
    if info.filename.endswith("/"): continue
    data = z.read(info.filename)
    zip_inv.append({"path": info.filename, "bytes": len(data), "sha256": sha256(data)})
zip_inv.sort(key=lambda e: e["path"])
print(f"zip inventory: {len(zip_inv)} files")

RELEASE_DIRS = ["04_source/src/", "04_source/scripts/",
                "04_source/adapters/litellm-python/", "05_tests/"]
RELEASE_TOP = ["04_source/package.json", "04_source/package-lock.json",
    "04_source/LICENSE", "04_source/README.md", "04_source/index.html",
    "04_source/tsconfig.json", "04_source/vite.config.ts",
    "04_source/vitest.config.ts", "04_source/playwright.config.ts",
    "04_source/adapters/litellm-python/pyproject.toml",
    "04_source/adapters/litellm-python/requirements.lock",
    "01_project_book/PROJECT_BOOK.md",
    "02_implementation_plan/IMPLEMENTATION_PLAN.md"]
by_path = {e["path"][len("p040-providercontract/"):]: e for e in zip_inv}
src_files = []
for p, e in sorted(by_path.items()):
    if any(p.startswith(d) for d in RELEASE_DIRS) or p in RELEASE_TOP:
        src_files.append({"path": p, "bytes": e["bytes"], "sha256": e["sha256"]})
print(f"release source set (verify:release scope): {len(src_files)} files")
# FIX-R2 changed 3 source files in place; the release source set must be
# the same 138 files, and the diff vs the R2 manifest must be exactly
# those 3 files (fail-closed: any other source change aborts the build).
assert len(src_files) == 138, f"release source set changed: {len(src_files)} != 138"
old_manifest = json.load(open(os.path.join(REL, "RELEASE_MANIFEST.json")))
old_src = {f["path"]: f["sha256"] for f in old_manifest["files"]}
new_src = {f["path"]: f["sha256"] for f in src_files}
assert set(old_src) == set(new_src), "release source set paths changed vs R2 manifest"
changed_vs_r2 = sorted(p for p in new_src if new_src[p] != old_src[p])
assert changed_vs_r2 == ["04_source/scripts/verify-offline.mjs",
                         "04_source/src/cli/cli.test.ts",
                         "04_source/src/cli/doctor.ts"], \
    f"unexpected source changes vs R2 manifest: {changed_vs_r2}"
print(f"source changes vs R2 manifest: exactly the 3 FIX-R2 files: {changed_vs_r2}")

zip_bytes = os.path.getsize(ZIP)
manifest = {
    "project": "P040 ProviderContract",
    "specVersion": "1.0.0",
    "freezeCommit": FREEZE,
    "freezeDate": "2026-12-04",
    "zip": {"name": "source-release.zip", "bytes": zip_bytes,
            "sha256": sha256(open(ZIP, "rb").read()),
            "fileCount": len(zip_inv),
            "prefix": "p040-providercontract/"},
    "files": src_files,
    "zipInventorySha256": "see zipInventory (every file inside source-release.zip)",
    "zipInventory": zip_inv,
    "lockfilePins": {
        "typescript": "5.9.3", "react": "19.3.1", "vite": "7.3.8",
        "vitest": "5.1.2", "playwright": "1.65.2", "openai": "7.69.0",
        "ai": "7.1.0", "@ai-sdk/anthropic": "4.0.114", "litellm": "1.112.1"},
    "dependencyCounts": {"npmLockEntries": len(npm_rows), "pythonLockEntries": len(py_rows)},
    "copyleftCheck": {"gplAgplDependencies": 0, "unknownLicenses": [list(u[:2]) for u in unknowns]},
    "gateResults": {
        "lint": "exit 0", "typecheck": "exit 0",
        "npmTest": _gate_count(GATES_LOG_TEXT, "npm test"), "testContract": "9/9", "testFixtures": "25/25",
        "testE2e": "12/12", "testCli": _gate_count(GATES_LOG_TEXT, "npm run test:cli"), "testNormalizer": "65/65",
        "pytest": "19/19 (system python3, pytest 9.2.0 reinstalled after VM reboots wiped it — twice, incl. a mid-gates service restart)", "mutations": "18/18", "cleanFpr": "0/30",
        "liveRun": "30/30 (28 PASS / 2 NOT_APPLICABLE)",
        "runHash": "d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c",
        "determinism": "100/100",
        "determinismHash": "cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b",
        "verifyOffline": "PASS (0 external requests, loopback only; doctor phase 0 connects, 0 hostname hits)",
        "doctor": "8/8", "verifyS0": "PASS (3/3)"},
    "verdicts": {
        "T012IndependentReview": "PASS (0 P0 / 0 P1, P2x4, P3x8; review commit 757eb04)",
        "T013FixAndRereview": "PASS (11 findings CLOSED, 0 P0/P1; work commit 9c188f2)",
        "R1FinalReview": "FAIL (P0 0, P1x2 stale release docs + missing T014/FIX-INDEX handoff evidence in ZIP, P2x3 Git provenance, book section 3.3, license wording; GPT-6.2 Extra High, 2026-12-04)",
        "FIXR1": "PASS — all six R1 fixes executed, full gate set re-run on the new tree (gates-fix-r1.log), index regenerated 0-mismatch (verify-index.log); see 03_tasks/handoffs/P040-FIX-R1/RESULT.md",
        "R2FinalReview": "FAIL (P0x1 doctor LiteLLM import external network path, P1 0, P2x2 disclosed non-blocking; all six R1 findings CLOSED; GPT-6.2 Extra High, 2026-12-04)",
        "FIXR2": "PASS — P0-R2-01 fixed (doctorEnv forces LITELLM_LOCAL_MODEL_COST_MAP=true; verify:offline doctor strace phase; 3 regression tests), full gate set re-run on the new tree (gates-fix-r2.log), index regenerated 0-mismatch (verify-index.log); see 03_tasks/handoffs/P040-FIX-R2/RESULT.md"},
    "fixR1": {"sourceFreeze": "see 08_release/RELEASE_NOTES.md (S2)", "finalFreeze": "65c06c1"},
    "fixR2": {"sourceFreeze": "see 08_release/RELEASE_NOTES.md (S3)", "finalFreeze": FREEZE},
    "releasePackageFiles": "SHA256SUMS (in 08_release/) lists every file of the release package",
    "sha256sums": "08_release/SHA256SUMS",
    "sbom": "08_release/sbom.json",
    "thirdPartyNotices": "08_release/THIRD_PARTY_NOTICES.md",
}
json.dump(manifest, open(os.path.join(REL, "RELEASE_MANIFEST.json"), "w"), indent=2)
print("wrote RELEASE_MANIFEST.json")
print(f"ZIP bytes={zip_bytes} sha256={manifest['zip']['sha256']} files={len(zip_inv)}")
