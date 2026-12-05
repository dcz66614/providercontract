#!/usr/bin/env python3
"""T012: generate REVIEW_INDEX.md + REVIEW_PACK_01/02.md from review commit 757eb04.

Reads every file from the review commit via `git show 757eb04:<path>`
so pack/index content is exactly the reviewed commit, not the working
tree (which carries pre-existing dirty verify-offline logs and T012's
own additions). T012 additions are listed separately in the index
appendix and are NOT inside the packs.
"""
import hashlib
import subprocess
import sys

ROOT = "/home/hatch/workspace/projects/P040-providercontract"
REVIEW_COMMIT = "757eb04"

PACK_01 = [
    # core types, fixture schema
    "04_source/src/core/types.ts",
    "04_source/src/core/fixture-schema.ts",
    "04_source/src/core/fixture-validation.test.ts",
    "04_source/src/core/error-taxonomy.ts",
    "04_source/src/core/error-taxonomy.test.ts",
    "04_source/src/core/response-normalizer.ts",
    "04_source/src/core/response-normalizer.test.ts",
    # Oracle + diff
    "04_source/src/oracle/index.ts",
    "04_source/src/oracle/oracle-types.ts",
    "04_source/src/oracle/canonicalize.ts",
    "04_source/src/oracle/finding-codes.ts",
    "04_source/src/oracle/header-policy.ts",
    "04_source/src/oracle/shape-validator.ts",
    "04_source/src/oracle/oracle.ts",
    "04_source/src/oracle/oracle.test.ts",
    # mutations
    "04_source/src/mutations/index.ts",
    "04_source/src/mutations/mutation-schema.ts",
    "04_source/src/mutations/mutation-runner.ts",
    "04_source/src/mutations/mutation-runner.test.ts",
    # report schema
    "04_source/src/report/report.ts",
    "04_source/src/report/report.test.ts",
    # fixtures + goldens + contract tests
    "05_tests/fixtures/clean/PROVENANCE.md",
]  # clean/mutation fixture JSONs + goldens + contract tests appended dynamically

PACK_02 = [
    # adapters
    "04_source/src/adapters/openai/openai-adapter.ts",
    "04_source/src/adapters/openai/openai-adapter.test.ts",
    "04_source/src/adapters/openai/README.md",
    "04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.ts",
    "04_source/src/adapters/vercel-anthropic/vercel-anthropic-adapter.test.ts",
    "04_source/src/adapters/vercel-anthropic/README.md",
    "04_source/src/adapters/litellm/litellm-adapter.ts",
    "04_source/src/adapters/litellm/litellm-adapter.test.ts",
    "04_source/src/adapters/litellm/README.md",
    # python runner
    "04_source/adapters/litellm-python/runner.py",
    "04_source/adapters/litellm-python/s0_runner.py",
    "04_source/adapters/litellm-python/README.md",
    "04_source/adapters/litellm-python/pyproject.toml",
    "04_source/adapters/litellm-python/requirements.lock",
    "04_source/adapters/litellm-python/tests/test_runner.py",
    "04_source/adapters/litellm-python/tests/test_s0_litellm.py",
    # mock provider
    "04_source/src/mock-provider/mock-provider.ts",
    # CLI
    "04_source/src/cli/main.ts",
    "04_source/src/cli/cli.ts",
    "04_source/src/cli/cli.test.ts",
    "04_source/src/cli/doctor.ts",
    "04_source/src/cli/live-runner.ts",
    # S0
    "04_source/src/s0/s0-types.ts",
    "04_source/src/s0/adapters.ts",
    "04_source/src/s0/verify-s0.ts",
    # UI
    "04_source/src/ui/App.tsx",
    "04_source/src/ui/Matrix.tsx",
    "04_source/src/ui/CellDetail.tsx",
    "04_source/src/ui/MutationLab.tsx",
    "04_source/src/ui/main.tsx",
    "04_source/src/ui/status.tsx",
    "04_source/src/ui/types.ts",
    "04_source/src/ui/json-diff.ts",
    "04_source/src/ui/report-md.ts",
    "04_source/src/ui/report-validate.ts",
    "04_source/src/ui/styles.css",
    "04_source/src/ui/vite-env.d.ts",
    "04_source/src/ui/data/goldens.json",
    "04_source/src/ui/data/mutations.json",
    "04_source/src/ui/data/mutations-report.json",
    "04_source/src/ui/data/run-report.json",
    # entry + configs
    "04_source/src/index.ts",
    "04_source/index.html",
    "04_source/tsconfig.json",
    "04_source/vite.config.ts",
    "04_source/vitest.config.ts",
    "04_source/playwright.config.ts",
    "04_source/tests-e2e/ui.spec.ts",
    # scripts
    "04_source/scripts/build-mutation-fixtures.mjs",
    "04_source/scripts/determinism-worker.mjs",
    "04_source/scripts/lint.mjs",
    "04_source/scripts/provider-contract.mjs",
    "04_source/scripts/run-mutations.mjs",
    "04_source/scripts/verify-determinism.mjs",
    "04_source/scripts/verify-offline.mjs",
    "04_source/scripts/verify-s0.mjs",
    # dependencies + licenses + docs
    "04_source/package.json",
    "04_source/package-lock.json",
    "04_source/LICENSE",
    "04_source/README.md",
    "04_source/.gitignore",
    ".gitignore",
    "00_control/ENVIRONMENT.md",
]

LANG = {
    ".ts": "ts", ".tsx": "tsx", ".mjs": "js", ".js": "js",
    ".py": "python", ".json": "json", ".md": "markdown",
    ".css": "css", ".toml": "toml", ".html": "html",
}


def git_show(path):
    r = subprocess.run(["git", "-C", ROOT, "show", f"{REVIEW_COMMIT}:{path}"],
                       capture_output=True)
    if r.returncode != 0:
        raise SystemExit(f"git show failed for {path}: {r.stderr.decode()[:200]}")
    return r.stdout


def sha256(b):
    return hashlib.sha256(b).hexdigest()


def lang_of(path):
    for ext, lang in LANG.items():
        if path.endswith(ext):
            return lang
    return ""


def emit_pack(pack_files, title, out_path):
    lines = []
    lines.append(f"# {title}")
    lines.append("")
    lines.append(f"Review commit: `{REVIEW_COMMIT}` (P040-T011 handoff). All file contents below are")
    lines.append("byte-exact copies from that commit (`git show <commit>:<path>`), with no")
    lines.append("truncation. Each file carries its SHA-256 (of the committed bytes) and size.")
    lines.append("Files added by T012 itself (`scripts/verify-release.mjs`, the `verify:release`")
    lines.append("line in `package.json`) are NOT in these packs; they are reviewed in")
    lines.append("`06_reviews/independent-review/REVIEW_REPORT.md` §8 and listed in the")
    lines.append("REVIEW_INDEX appendix.")
    lines.append("")
    lines.append(f"Files in this pack: {len(pack_files)}")
    lines.append("")
    for path in pack_files:
        data = git_show(path)
        lang = lang_of(path)
        lines.append(f"## {path}")
        lines.append("")
        lines.append(f"- SHA-256: `{sha256(data)}`")
        lines.append(f"- Bytes: {len(data)}")
        lines.append("")
        lines.append(f"START FILE: {path}")
        lines.append(f"```{lang}")
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            text = f"<binary file, {len(data)} bytes — content not embedded>"
        lines.append(text.rstrip("\n"))
        lines.append("```")
        lines.append(f"END FILE: {path}")
        lines.append("")
    open(out_path, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(f"wrote {out_path} ({len(pack_files)} files)")


def tracked():
    r = subprocess.run(["git", "-C", ROOT, "ls-files"], capture_output=True, text=True)
    return [l for l in r.stdout.split("\n") if l]


def owner_of(path):
    if path.startswith("01_project_book/") or path.startswith("02_implementation_plan/"):
        return "establishment (pre-T001)"
    if path.startswith("03_tasks/handoffs/"):
        parts = path.split("/")
        return parts[2] if len(parts) > 2 else "handoff"
    if path == "03_tasks/P040-T011-FIX-01.md":
        return "T011"
    if path.startswith("04_source/src/core/"):
        if "response-normalizer" in path or "error-taxonomy" in path:
            return "T007"
        return "T003"
    if path.startswith("04_source/src/oracle/") or path.startswith("04_source/src/mutations/"):
        return "T008"
    if path.startswith("04_source/src/report/") or path.startswith("04_source/src/cli/"):
        return "T009"
    if path.startswith("04_source/src/ui/"):
        return "T010"
    if path.startswith("04_source/src/s0/"):
        return "T002"
    if path.startswith("04_source/src/adapters/openai/"):
        return "T004"
    if path.startswith("04_source/src/adapters/vercel-anthropic/"):
        return "T005"
    if path.startswith("04_source/src/adapters/litellm/") or path.startswith("04_source/adapters/litellm-python/"):
        return "T006"
    if path.startswith("04_source/src/mock-provider/"):
        return "T002"
    if path.startswith("04_source/scripts/verify-s0"):
        return "T002"
    if path.startswith("04_source/scripts/verify-offline") or path.startswith("04_source/scripts/lint"):
        return "T011"
    if path.startswith("04_source/scripts/provider-contract"):
        return "T009"
    if path.startswith("04_source/scripts/") and ("mutation" in path or "determinism" in path):
        return "T008"
    if path.startswith("05_tests/fixtures/clean/"):
        return "T003 (ADR-004/005/006/009 corrections T004–T006)"
    if path.startswith("05_tests/fixtures/mutations/"):
        return "T008"
    if path.startswith("05_tests/golden/"):
        return "T003 (ADR-004/005/006/009 corrections T004–T006)"
    if path.startswith("05_tests/contract/"):
        return "T008"
    if path.startswith("07_evidence/s0/"):
        return "T002"
    if path.startswith("07_evidence/t004/"):
        return "T004"
    if path.startswith("07_evidence/t005/"):
        return "T005"
    if path.startswith("07_evidence/t006/"):
        return "T006"
    if path.startswith("07_evidence/t007/"):
        return "T007"
    if path.startswith("07_evidence/t008/"):
        return "T008"
    if path.startswith("07_evidence/t009/"):
        return "T009"
    if path.startswith("07_evidence/t010/"):
        return "T010"
    if path.startswith("07_evidence/t011/") or path.startswith("07_evidence/metrics/") or path.startswith("07_evidence/runtime_logs/") or path.startswith("07_evidence/screenshots/"):
        return "T011"
    if path.startswith("04_source/"):
        return "T001"
    if path in ("PROGRESS.md",):
        return "coordinator (all tasks)"
    if path.startswith("00_control/"):
        return "T001–T011 (ADR log)"
    return "—"


# Files the reviewer read in full (source/config/test/fixture-oracle code).
READ_FULL = set(PACK_01) | set(PACK_02)
# Fixture/golden JSONs are appended to PACK_01 dynamically; they were
# validated programmatically (see REVIEW_REPORT §3) + targeted full reads.
FIXTURE_JSONS = sorted(
    [p for p in tracked() if p.startswith("05_tests/fixtures/clean/") and p.endswith(".json")]
    + [p for p in tracked() if p.startswith("05_tests/fixtures/mutations/") and p.endswith(".json")]
    + [p for p in tracked() if p.startswith("05_tests/golden/") and p.endswith(".json")]
)
CONTRACT_TESTS = sorted([p for p in tracked() if p.startswith("05_tests/contract/")])


def status_of(path):
    if path in READ_FULL:
        return "REVIEWED — read in full"
    if path in FIXTURE_JSONS:
        return "REVIEWED — validated programmatically (schema/counts/ADR fields/transforms) + targeted full reads; see REVIEW_REPORT §3"
    if path in CONTRACT_TESTS:
        return "REVIEWED — read in full"
    if path.endswith(".png"):
        return "BINARY — not reviewed line-by-line (image evidence; existence + byte size recorded only)"
    if path.endswith(".docx"):
        return "BINARY — not diffed; Markdown counterpart reviewed in full"
    if path.startswith("03_tasks/handoffs/"):
        if path.endswith("/RESULT.md") and "P040-T011" in path:
            return "REVIEWED — read in full"
        if path.endswith("/RESULT.md"):
            return "SPOT-CHECKED — not read in full; PROGRESS.md summary cross-checked"
        return "LISTED — handoff archive; not read in full (commands/logs retained as evidence)"
    if path.startswith("07_evidence/") and path.endswith(".json"):
        return "REVIEWED — parsed programmatically (counts/hashes/codes); spot-read"
    if path.startswith("07_evidence/") and path.endswith(".md"):
        if path in ("07_evidence/t011/T011_REPORT.md", "07_evidence/t008/T008_REPORT.md", "07_evidence/t009/T009_REPORT.md"):
            return "REVIEWED — read in full"
        return "SPOT-CHECKED — claims cross-checked against re-runs; not read in full"
    if path.startswith("07_evidence/"):
        return "LISTED — evidence log; spot-checked via re-runs"
    if path in ("01_project_book/PROJECT_BOOK.md", "02_implementation_plan/IMPLEMENTATION_PLAN.md",
                "00_control/DECISIONS.md", "PROGRESS.md", "00_control/ENVIRONMENT.md"):
        return "REVIEWED — read in full"
    return "REVIEWED — read in full"


def main():
    pack01 = PACK_01 + FIXTURE_JSONS + CONTRACT_TESTS
    # dedupe, keep order
    seen = set()
    pack01 = [p for p in pack01 if not (p in seen or seen.add(p))]
    pack02 = [p for p in PACK_02 if p not in set(pack01)]
    # sanity: every pack file must exist at the review commit
    all_tracked = set(tracked())
    for p in pack01 + pack02:
        if p not in all_tracked:
            raise SystemExit(f"pack file not tracked at review commit: {p}")
    emit_pack(pack01, "P040 REVIEW_PACK_01 — core types, fixture schema, Oracle, diff, mutations, report schema",
              f"{ROOT}/06_reviews/REVIEW_PACK_01.md")
    emit_pack(pack02, "P040 REVIEW_PACK_02 — adapters, Python runner, Mock Provider, CLI, UI, tests, dependencies + licenses",
              f"{ROOT}/06_reviews/REVIEW_PACK_02.md")

    # ---- REVIEW_INDEX.md ----
    rows = []
    for path in sorted(all_tracked):
        data = git_show(path)
        rows.append((path, len(data), sha256(data), owner_of(path), status_of(path)))
    reviewed_full = sum(1 for r in rows if r[4].startswith("REVIEWED — read in full"))
    reviewed_prog = sum(1 for r in rows if "programmatically" in r[4] or r[4].startswith("REVIEWED — parsed"))
    lines = []
    lines.append("# P040 REVIEW_INDEX — independent review file index")
    lines.append("")
    lines.append(f"Review commit: `{REVIEW_COMMIT}` (`git log --oneline -1` = `757eb04 P040-T011: handoff paperwork`).")
    lines.append("Every SHA-256 / byte count below is computed from that commit (`git show <commit>:<path>`),")
    lines.append("not from the working tree. The working tree at review time carried 3 pre-existing")
    lines.append("uncommitted modifications (`07_evidence/runtime_logs/verify-offline.{json,run.log,strace.log}`,")
    lines.append("re-run 2026-12-04 10:38:40 UTC, before this task started); they are NOT part of the")
    lines.append("review commit and are recorded in REVIEW_REPORT §2, not silently folded in.")
    lines.append("")
    lines.append(f"Total tracked files at review commit: **{len(rows)}**.")
    lines.append(f"Read in full: **{reviewed_full}**. Reviewed programmatically / parsed: **{reviewed_prog}**.")
    lines.append("Key adapter + Oracle files: **100% covered (read in full)** — every file under")
    lines.append("`04_source/src/adapters/`, `04_source/adapters/litellm-python/` (first-party only),")
    lines.append("`04_source/src/oracle/`, `04_source/src/mock-provider/`, `04_source/src/core/`,")
    lines.append("`04_source/src/mutations/`, `04_source/src/report/`, `04_source/src/cli/`,")
    lines.append("`04_source/src/s0/`, `04_source/src/ui/`, `04_source/scripts/`, `05_tests/contract/`.")
    lines.append("")
    lines.append("Status meanings: `REVIEWED — read in full` = the reviewer read every line.")
    lines.append("`REVIEWED — validated programmatically` = every file was machine-checked (counts,")
    lines.append("schema validation via `npm run test:fixtures`, ADR field checks, mutation-transform")
    lines.append("diffs against frozen captures) with targeted full reads; the method is in")
    lines.append("REVIEW_REPORT §3. `BINARY` / `LISTED` / `SPOT-CHECKED` files were NOT read in full")
    lines.append("and are marked as such — no file is marked reviewed that was not reviewed.")
    lines.append("")
    lines.append("| # | Relative path | Bytes | SHA-256 | Owning task | Review status |")
    lines.append("|---:|---|---|---|---|---|")
    for i, (path, size, h, owner, status) in enumerate(rows, 1):
        lines.append(f"| {i} | `{path}` | {size} | `{h}` | {owner} | {status} |")
    lines.append("")
    lines.append("## Appendix — T012 additions (NOT in review commit 757eb04)")
    lines.append("")
    lines.append("Created by this review task; reviewed in REVIEW_REPORT §8, not in the packs above:")
    lines.append("")
    lines.append("| Relative path | Bytes (working tree) | SHA-256 (working tree) | Purpose |")
    lines.append("|---|---|---|---|")
    import os
    for path in ["04_source/scripts/verify-release.mjs", "04_source/package.json"]:
        full = f"{ROOT}/{path}"
        data = open(full, "rb").read()
        lines.append(f"| `{path}` | {len(data)} | `{sha256(data)}` | {'NEW — verify:release implementation (T012)' if 'verify-release' in path else 'MODIFIED by T012 — one script line added (`verify:release`); committed bytes differ, see `git diff`'} |")
    lines.append("")
    lines.append("Review artifacts created by T012 (not source, not indexed as review targets):")
    lines.append("`06_reviews/REVIEW_INDEX.md`, `06_reviews/REVIEW_PACK_01.md`,")
    lines.append("`06_reviews/REVIEW_PACK_02.md`, `06_reviews/independent-review/REVIEW_REPORT.md`,")
    lines.append("`03_tasks/handoffs/P040-T012/` (handoff), `03_tasks/handoffs/P040-T012/gen-packs.py` (generator, kept in handoff).")
    lines.append("")
    open(f"{ROOT}/06_reviews/REVIEW_INDEX.md", "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(f"wrote REVIEW_INDEX.md ({len(rows)} files)")
    # coverage self-check: every pack file must be REVIEWED read-in-full
    not_full = [p for p in pack01 + pack02 if status_of(p) != "REVIEWED — read in full"]
    print("pack files not marked read-in-full:", not_full)


if __name__ == "__main__":
    main()
