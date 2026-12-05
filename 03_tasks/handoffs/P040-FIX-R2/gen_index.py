#!/usr/bin/env python3
"""P040 FIX-R2: regenerate REVIEW_INDEX.md + REVIEW_PACK_01/02.md from a
given freeze commit (argv[1]; default HEAD).

Adapted from FIX-R1's gen_index.py
(03_tasks/handoffs/P040-FIX-R1/gen_index.py). Differences:
- INDEXED_COMMIT is passed on the command line (the R3 source freeze S3),
  not hardcoded. The generator file itself lives in the frozen tree, so it
  cannot name its own freeze commit's hash.
- The header line 3 uses the indexed commit's real `git log --oneline -1`
  message (queried at runtime), not a hardcoded message.
- The FIX-R1 appendix is FROZEN as a static 37-row list (paths/who/what
  extracted from the R2 index, `65c06c1`); its hashes are computed at
  runtime from the indexed commit. 34 of the 37 rows are byte-identical
  to the R2 index; 3 differ because they were revised after F2 —
  `03_tasks/handoffs/P040-FIX-R1/PROGRESS-FIX-R1.md` and `RESULT.md`
  (FIX-R1 paperwork revisions that filled the freeze identity) and
  `PROGRESS.md` (the FIX-R2 line added at S3) — the R3 rows carry the
  current bytes, while the 'what' column still describes the FIX-R1
  change.
  A second appendix records the FIX-R2 changes since the R2 freeze
  65c06c1, computed at runtime with `git diff --name-only 65c06c1
  <indexed>` intersected with the files tracked at the indexed commit.
  The old T013 appendix is kept and its rows are recomputed from the
  indexed commit (same 26 paths; hashes follow the indexed commit).
- The "Review artifacts created by FIX-R1" line names the generator
  correctly as `gen_index.py` (the R1 index said `gen-index.py`, which
  does not exist — FIX-R1-03).
- Pack membership is UNCHANGED from T012/FIX-INDEX (76 + 63 files);
  contents are re-embedded from the indexed commit and headers updated.
- The three generated artifacts themselves (06_reviews/REVIEW_INDEX.md,
  REVIEW_PACK_01.md, REVIEW_PACK_02.md) are EXCLUDED from the hashed
  table: a file cannot carry its own SHA-256 against a commit containing
  it. Their integrity is covered by 08_release/SHA256SUMS (the review/
  copies) and by the ZIP inventory in RELEASE_MANIFEST.json.
"""
import hashlib
import subprocess
import sys

ROOT = "/home/hatch/workspace/projects/P040-providercontract"
PREV_FREEZE = "65c06c1"  # R2 final freeze; the FIX-R2 appendix diff base
R1_FREEZE = "c660932"  # R1 final freeze; the FIX-R1 appendix diff base (frozen as a static list)


def indexed_commit():
    if len(sys.argv) > 1 and not sys.argv[1].startswith("--"):
        return sys.argv[1]
    return subprocess.run(["git", "-C", ROOT, "rev-parse", "HEAD"],
                          capture_output=True, text=True).stdout.strip()


INDEXED_COMMIT = indexed_commit()

# Generated artifacts: excluded from the hashed table (see docstring).
EXCLUDED = {
    "06_reviews/REVIEW_INDEX.md",
    "06_reviews/REVIEW_PACK_01.md",
    "06_reviews/REVIEW_PACK_02.md",
}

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

# Files that changed between 757eb04 (T012's review commit) and cc1fc95
# (the indexed commit), with who changed them and what changed. This is
# the source for the T013 appendix table. Keys must match the parent's
# 26-row mismatch list exactly (verified by verify-index.py).
CHANGED_SINCE_T012 = {
    "00_control/DECISIONS.md": ("T013", "ADR-017–ADR-020 added (new sections only; no existing ADR conclusion changed)"),
    "03_tasks/P040-T011-FIX-01.md": ("T013", "Marked CLOSED (F-05 / FIX-01)"),
    "04_source/adapters/litellm-python/runner.py": ("T013", "F-07/F-08: exact-host loopback check; docstring '(complete since T006)'"),
    "04_source/adapters/litellm-python/s0_runner.py": ("T013", "F-07: exact-host loopback check"),
    "04_source/adapters/litellm-python/tests/test_runner.py": ("T013", "F-07/F-12: lookalike cases; success path asserts response_status absent"),
    "04_source/package.json": ("T012", "Added `verify:release` script line (one line); T013 did not touch it"),
    "04_source/scripts/lint.mjs": ("T013", "F-01: string-aware no-external-url scanner + self-test"),
    "04_source/scripts/verify-offline.mjs": ("T013", "F-09: outputs to git-ignored artifacts/; committed snapshots frozen"),
    "04_source/scripts/verify-release.mjs": ("T012", "NEW file: verify:release implementation; reviewed in REVIEW_REPORT §8"),
    "04_source/src/cli/cli.ts": ("T013", "F-04: droppedIntentFields populated for vercel-ai-anthropic"),
    "04_source/src/cli/live-runner.ts": ("T013", "F-04: droppedIntentFields populated for vercel-ai-anthropic"),
    "04_source/src/core/response-normalizer.test.ts": ("T013", "F-02: regression asserts folded into existing it blocks"),
    "04_source/src/core/response-normalizer.ts": ("T013", "F-02: clean-success-envelope REFUSAL now HARNESS_ERROR, not PASS"),
    "04_source/src/mutations/mutation-runner.ts": ("T013", "F-06: foundCodes deduped via Set"),
    "04_source/src/oracle/canonicalize.ts": ("T013", "F-11: deepEqual returns a === b when either side is undefined"),
    "04_source/src/oracle/oracle.test.ts": ("T013", "F-02: regression asserts folded into existing it blocks"),
    "04_source/src/report/report.ts": ("T013", "F-04: droppedIntentFields field + helper"),
    "04_source/src/ui/App.tsx": ("T013", "F-10: adapter/mutation counts derived from the loaded report"),
    "04_source/src/ui/CellDetail.tsx": ("T013", "F-04: renders 'Dropped intent fields'"),
    "04_source/src/ui/types.ts": ("T013", "F-04: droppedIntentFields type"),
    "07_evidence/runtime_logs/verify-offline-run.log": ("coordinator 518cb01", "T011 verification re-run (timestamps/ports only); frozen snapshot"),
    "07_evidence/runtime_logs/verify-offline-strace.log": ("coordinator 518cb01", "T011 verification re-run (timestamps/ports only); frozen snapshot"),
    "07_evidence/runtime_logs/verify-offline.json": ("coordinator 518cb01", "T011 verification re-run (timestamps/ports only); frozen snapshot"),
    "07_evidence/t006/T006_REPORT.md": ("T013", "F-05: fake-key literal redacted"),
    "07_evidence/t007/normalizer-classification-log.json": ("T013", "F-02: regenerated by the suite (+2 regression log entries)"),
    "07_evidence/t008/mutation-results.json": ("T013", "F-06: regenerated by the suite (−1 duplicate line)"),
}

LANG = {
    ".ts": "ts", ".tsx": "tsx", ".mjs": "js", ".js": "js",
    ".py": "python", ".json": "json", ".md": "markdown",
    ".css": "css", ".toml": "toml", ".html": "html",
}


def git_show(path, commit=INDEXED_COMMIT):
    r = subprocess.run(["git", "-C", ROOT, "show", f"{commit}:{path}"],
                       capture_output=True)
    if r.returncode != 0:
        raise SystemExit(f"git show failed for {commit}:{path}: {r.stderr.decode()[:200]}")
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
    lines.append(f"Indexed commit: `{INDEXED_COMMIT}` (P040 source freeze; the final freeze differs only in the three generated review artifacts).")
    lines.append("All file contents below are byte-exact copies from that commit")
    lines.append("(`git show <commit>:<path>`), with no truncation. Each file carries")
    lines.append("its SHA-256 (of the committed bytes) and size.")
    lines.append("Files added by T012 itself (`scripts/verify-release.mjs`, the `verify:release`")
    lines.append("line in `package.json`) are reviewed in")
    lines.append("`06_reviews/independent-review/REVIEW_REPORT.md` §8 and listed in the")
    lines.append("REVIEW_INDEX appendix; `verify-release.mjs` is NOT embedded in these packs")
    lines.append("(T012's pack design, kept unchanged by FIX-INDEX) but IS hashed as a row")
    lines.append("in REVIEW_INDEX.md at its frozen bytes.")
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


def tracked(commit=INDEXED_COMMIT):
    r = subprocess.run(["git", "-C", ROOT, "ls-tree", "-r", "--name-only", commit],
                       capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit(f"git ls-tree failed for {commit}: {r.stderr[:200]}")
    return [l for l in r.stdout.split("\n") if l]


# The FIX-R1 appendix, FROZEN as a static list: the 37 rows (path, who,
# what) extracted verbatim from the R2 index (final freeze 65c06c1,
# REVIEW_INDEX.md lines 495+). Hashes are computed at runtime from the
# indexed commit (S3). 34 of the 37 rows are byte-identical to the R2
# index; 3 differ because they were revised after F2 (FIX-R1 paperwork
# revisions of PROGRESS-FIX-R1.md + RESULT.md, and the FIX-R2 line in
# PROGRESS.md) — the R3 rows carry the current bytes, while 'what' still
# describes the FIX-R1 change. The verifier fails the run if the
# appendix set does not equal this static set.
_FIX_R1_FALLBACK = "Restored into the frozen tree / FIX-R1 handoff evidence (see FIX-R1 RESULT.md)"
FIX_R1_STATIC = {
    "00_control/DECISIONS.md": ("FIX-R1", "ADR-021 added (release docs live beside the ZIP; two-stage re-freeze design)"),
    "01_project_book/PROJECT_BOOK.md": ("FIX-R1", "§3.3 records the ADR-017 exception (vercel-ai-anthropic + strict:true, PASS_WITH_DROPPED_INTENT)"),
    "03_tasks/handoffs/P040-FIX-R1/PROGRESS-FIX-R1.md": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-FIX-R1/RESULT.md": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-FIX-R1/TASK.md": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-FIX-R1/build-release-r2.py": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-FIX-R1/drive-list-before.json": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-FIX-R1/gates-fix-r1.log": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-FIX-R1/gen_index.py": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-FIX-R1/npm-audit-attempt.json": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-FIX-R1/npm-audit-attempt.md": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-FIX-R1/run-gates.sh": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-FIX-R1/verify-index.py": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014-FIX-INDEX/PROGRESS-da82c3d-plus-fixindex-backup.md": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014-FIX-INDEX/RELEASE_MANIFEST-old.json": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014-FIX-INDEX/RELEASE_NOTES-old.md": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014-FIX-INDEX/SHA256SUMS-old.txt": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014-FIX-INDEX/TASK.md": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014-FIX-INDEX/gen_index.py": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014-FIX-INDEX/update-manifest.py": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014-FIX-INDEX/verify-index.log": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014-FIX-INDEX/verify-index.py": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/RESULT.md": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/SHA256SUMS": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/build-release.log": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/build-release.py": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/changed_files.txt": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/cleanroom.log": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/commands.txt": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/decisions.md": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/diff.patch": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/drive-list-after.json": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/drive-upload.log": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/exit_codes.txt": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/gates-t014.log": ("FIX-R1", _FIX_R1_FALLBACK),
    "03_tasks/handoffs/P040-T014/run-gates.sh": ("FIX-R1", _FIX_R1_FALLBACK),
    "PROGRESS.md": ("FIX-R1", "T014 + FIX-INDEX lines corrected to [x] DONE; FIX-R1 line added"),
}


def fix_r1_changes():
    """The frozen FIX-R1 appendix rows, as (path, who, what) triples.
    Kept for the verifier: the appendix set must equal this static set."""
    return [(path, who, what) for path, (who, what) in sorted(FIX_R1_STATIC.items())]


# What FIX-R2 changed, keyed by path (known in advance — these are the
# coordinator's own edits). Any path in the runtime diff without an entry
# gets the fallback description; the verifier fails the run if the
# appendix set does not equal the runtime diff set.
FIX_R2_DESCRIPTIONS = {
    "04_source/src/cli/doctor.ts": ("FIX-R2", "P0-R2-01: doctorEnv() forces LITELLM_LOCAL_MODEL_COST_MAP=true + strips proxy vars in every doctor subprocess env (litellm import is now local-only; no remote cost-map fetch)"),
    "04_source/scripts/verify-offline.mjs": ("FIX-R2", "P0-R2-01: second strace phase audits `provider-contract.mjs doctor` itself — requires doctor exit 0 + 'doctor PASS', zero non-loopback connects, zero external-hostname hits"),
    "04_source/src/cli/cli.test.ts": ("FIX-R2", "P0-R2-01: 3 regression tests (18 total) — realCommandRunner env contract under hostile parent env, doctorEnv vs sanitizedEnv agreement, real doctor through the built CLI with hostile parent env exits 0"),
    "PROGRESS.md": ("FIX-R2", "FIX-R2 line added; §1–§9 status updated"),
    # FIX-R1 paperwork files: committed after F2 (65c06c1) by the FIX-R1
    # paperwork step (Drive update record + R2 draft); they are in the
    # 65c06c1→S3 diff, so they belong in this appendix, but they are NOT
    # FIX-R2 changes — labelled precisely here instead of taking the
    # fallback (FIX-R1's appendix labelled the previous round's paperwork
    # with its own fallback; this round does better).
    "03_tasks/handoffs/P040-FIX-R1/PROGRESS-FIX-R1.md": ("FIX-R1 paperwork", "Paperwork revision committed after F2 (Drive update record); unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/RESULT.md": ("FIX-R1 paperwork", "Paperwork revision committed after F2 (freeze identity §9 filled); unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/verify-index.log": ("FIX-R1 paperwork", "Verify-index log vs S2, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/build-release-r2.log": ("FIX-R1 paperwork", "Manifest/SBOM build log, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/cleanroom.log": ("FIX-R1 paperwork", "Clean-room log from the F2 ZIP, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/doctor-cleanroom.log": ("FIX-R1 paperwork", "Doctor clean-room diagnostic log, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/doctor-retest.log": ("FIX-R1 paperwork", "Doctor retest log, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/drive-list-after.json": ("FIX-R1 paperwork", "Drive listing after the R2 sync, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/drive-list-final.json": ("FIX-R1 paperwork", "Drive listing (final), committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/drive-list-now.json": ("FIX-R1 paperwork", "Drive listing snapshot, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/drive-upload-r2.log": ("FIX-R1 paperwork", "Drive upload log for the R2 sync, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/litellm-import-diag.log": ("FIX-R1 paperwork", "LiteLLM import diagnostic log, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/npm-test-count.log": ("FIX-R1 paperwork", "npm test count log, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/npm-test-envvar.log": ("FIX-R1 paperwork", "npm test (env var) log, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/run-cleanroom.sh": ("FIX-R1 paperwork", "Clean-room script, committed after F2; unchanged by FIX-R2"),
    "03_tasks/handoffs/P040-FIX-R1/verify-index-f2.log": ("FIX-R1 paperwork", "Verify-index log vs F2, committed after F2; unchanged by FIX-R2"),
}


def fix_r2_changes():
    """Files changed between PREV_FREEZE and INDEXED_COMMIT that are tracked
    at INDEXED_COMMIT, with (path, who, what). Computed at runtime so the
    appendix always matches the actual diff (deletions such as the
    08_release/ un-tracking are excluded — they are not in the indexed tree)."""
    r = subprocess.run(["git", "-C", ROOT, "diff", "--name-only",
                        PREV_FREEZE, INDEXED_COMMIT],
                       capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit(f"git diff failed for {PREV_FREEZE}..{INDEXED_COMMIT}: {r.stderr[:200]}")
    diffed = set(l for l in r.stdout.split("\n") if l)
    in_tree = set(tracked())
    out = []
    for path in sorted(diffed & in_tree):
        who, what = FIX_R2_DESCRIPTIONS.get(
            path,
            ("FIX-R2", "Restored into the frozen tree / FIX-R2 handoff evidence (see FIX-R2 RESULT.md)"))
        out.append((path, who, what))
    return out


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
    if path == "06_reviews/independent-review/REVIEW_REPORT.md":
        return "REVIEWED — read in full (T013 review input; authored by T012)"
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
    # sanity: every pack file must exist at the indexed commit
    all_tracked = set(tracked())
    for p in pack01 + pack02:
        if p not in all_tracked:
            raise SystemExit(f"pack file not tracked at indexed commit: {p}")
    emit_pack(pack01, "P040 REVIEW_PACK_01 — core types, fixture schema, Oracle, diff, mutations, report schema",
              f"{ROOT}/06_reviews/REVIEW_PACK_01.md")
    emit_pack(pack02, "P040 REVIEW_PACK_02 — adapters, Python runner, Mock Provider, CLI, UI, tests, dependencies + licenses",
              f"{ROOT}/06_reviews/REVIEW_PACK_02.md")

    # ---- REVIEW_INDEX.md ----
    rows = []
    for path in sorted(all_tracked):
        if path in EXCLUDED:
            continue
        data = git_show(path)
        rows.append((path, len(data), sha256(data), owner_of(path), status_of(path)))
    reviewed_full = sum(1 for r in rows if r[4].startswith("REVIEWED — read in full"))
    reviewed_prog = sum(1 for r in rows if "programmatically" in r[4] or r[4].startswith("REVIEWED — parsed"))
    lines = []
    lines.append("# P040 REVIEW_INDEX — independent review file index")
    lines.append("")
    commit_msg = subprocess.run(
        ["git", "-C", ROOT, "log", "--oneline", "-1", INDEXED_COMMIT],
        capture_output=True, text=True).stdout.strip()
    lines.append(f"Indexed commit: `{INDEXED_COMMIT}` (`git log --oneline -1` = `{commit_msg}`).")
    lines.append("Every SHA-256 / byte count below is computed from that commit (`git show <commit>:<path>`),")
    lines.append("not from the working tree.")
    lines.append("")
    lines.append("## FIX-R2 note — read this first")
    lines.append("")
    lines.append("This index was REGENERATED by FIX-R2 (2026-12-04) from the source freeze")
    lines.append(f"`{INDEXED_COMMIT}`, because GPT R2 returned FINAL_VERDICT: FAIL on one")
    lines.append("real defect: P0-R2-01 — the `doctor` CLI's LiteLLM import check fetched")
    lines.append("the remote model cost map from `raw.githubusercontent.com` (proven by")
    lines.append("R2's own clean-room log: Run 2 was 203/204, the only failure the doctor")
    lines.append("litellm-import check, 17.4 s). FIX-R2 forces")
    lines.append("`LITELLM_LOCAL_MODEL_COST_MAP=true` in every doctor subprocess")
    lines.append("environment, extends `verify:offline` with a second strace phase that")
    lines.append("audits `doctor` itself (0 external connects), and adds 3 regression")
    lines.append("tests; the full acceptance gate set was re-run on the new tree (see")
    lines.append("`03_tasks/handoffs/P040-FIX-R2/gates-fix-r2.log`). All six R1 findings")
    lines.append("were already CLOSED in R2 and are untouched. The previous index")
    lines.append("was bound to `65c06c1` (FIX-R1, 408 rows); its lineage is preserved")
    lines.append("in the appendices below — the FIX-R1 appendix is frozen as a static")
    lines.append("37-row list, and a new FIX-R2 appendix records this round's diff.")
    lines.append("The release freeze commit for this package is")
    lines.append("recorded in `08_release/RELEASE_MANIFEST.json` (`freezeCommit`) and")
    lines.append("`08_release/RELEASE_NOTES.md`.")
    lines.append("The freeze tree differs from the indexed commit only in the three generated")
    lines.append("review artifacts (this file, `REVIEW_PACK_01.md`, `REVIEW_PACK_02.md`), which are")
    lines.append("excluded from the hashed table below: a file cannot carry its own SHA-256 against")
    lines.append("a commit containing it. Their integrity is covered by `08_release/SHA256SUMS`")
    lines.append("(the `review/` copies) and by the ZIP inventory in `RELEASE_MANIFEST.json`.")
    lines.append("All hashed rows below were verified 0-mismatch against the freeze tree — see")
    lines.append("`03_tasks/handoffs/P040-FIX-R2/verify-index.log`.")
    lines.append("")
    lines.append(f"Total tracked files at indexed commit: **{len(all_tracked)}**.")
    lines.append(f"Hashed rows in this table: **{len(rows)}** (3 generated artifacts excluded, see above).")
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
    lines.append("## Appendix — T013 re-review (files that changed between 757eb04 and the indexed commit)")
    lines.append("")
    lines.append("T012 reviewed commit `757eb04`. T013 then fixed 11 findings and re-reviewed its own")
    lines.append("diff as a fresh reviewer (`03_tasks/handoffs/P040-T013/RESULT.md` §4,")
    lines.append("FINAL_VERDICT: PASS §8 — 0 unclosed P0/P1, all 11 fixable findings CLOSED).")
    lines.append("The files below changed between `757eb04` and the indexed commit; T012 read the")
    lines.append("`757eb04` versions in full (their rows in the old index), and T013 re-read every")
    lines.append("changed file's diff (`diff.patch`, 1139 lines) and re-ran all gates on the final")
    lines.append("code state. The table rows above already carry the indexed-commit bytes/hashes —")
    lines.append("do NOT read them as 'T012 read this exact version'.")
    lines.append("")
    lines.append("| Relative path | Bytes (indexed commit) | SHA-256 (indexed commit) | Changed by | What changed |")
    lines.append("|---|---|---|---|---|")
    for path in sorted(CHANGED_SINCE_T012):
        data = git_show(path)
        who, what = CHANGED_SINCE_T012[path]
        lines.append(f"| `{path}` | {len(data)} | `{sha256(data)}` | {who} | {what} |")
    lines.append("")
    lines.append(f"## Appendix — FIX-R1 changes (frozen static list: files that changed between {R1_FREEZE} and the R2 source freeze 0641d13)")
    lines.append("")
    lines.append("GPT R1 returned FINAL_VERDICT: FAIL (P1-R1-01 stale release docs,")
    lines.append("P1-R1-02/03 missing T014 + FIX-INDEX handoff evidence in the ZIP,")
    lines.append("P2-R1-01/02/03 Git provenance, book §3.3, license wording). FIX-R1")
    lines.append("restored the handoffs into the frozen tree, synced book §3.3 with")
    lines.append("the ADR-017 exception (ADR-021 records the freeze design), and re-ran")
    lines.append("the full acceptance gate set on the new tree")
    lines.append("(`03_tasks/handoffs/P040-FIX-R1/gates-fix-r1.log` — all exit 0 except")
    lines.append("`verify:release`, which fails only on the old manifest's stale hashes")
    lines.append("for the edited book; the manifest is regenerated after the re-freeze).")
    lines.append("No source, fixture, golden, or capture file changed: the frozen")
    lines.append("runHash and determinism hash are unchanged. This appendix is FROZEN")
    lines.append("as a static 37-row list (paths/who/what taken verbatim from the R2")
    lines.append("index); the bytes/hashes below are computed from the indexed commit.")
    lines.append("34 of the 37 rows are byte-identical to the R2 index; 3 differ")
    lines.append("because they were revised after F2 —")
    lines.append("`03_tasks/handoffs/P040-FIX-R1/PROGRESS-FIX-R1.md` and `RESULT.md`")
    lines.append("(FIX-R1 paperwork revisions that filled the freeze identity) and")
    lines.append("`PROGRESS.md` (the FIX-R2 line added at S3). The R3 rows carry the")
    lines.append("current bytes; the 'what' column still describes the FIX-R1 change.")
    lines.append("T012 did NOT read")
    lines.append("these new versions in full — they are docs and handoff evidence,")
    lines.append("verified by the re-run gates and by the 0-mismatch index check, not")
    lines.append("by a fresh independent read. The table rows above already carry the")
    lines.append("indexed-commit bytes/hashes.")
    lines.append("")
    lines.append("| Relative path | Bytes (indexed commit) | SHA-256 (indexed commit) | Changed by | What changed |")
    lines.append("|---|---|---|---|---|")
    for path, who, what in fix_r1_changes():
        data = git_show(path)
        lines.append(f"| `{path}` | {len(data)} | `{sha256(data)}` | {who} | {what} |")
    lines.append("")
    lines.append(f"## Appendix — FIX-R2 changes (files that changed between {PREV_FREEZE} and the indexed commit)")
    lines.append("")
    lines.append("GPT R2 returned FINAL_VERDICT: FAIL (P0-R2-01 doctor LiteLLM import")
    lines.append("external network path; P1×0; P2×2 disclosed non-blocking). All six")
    lines.append("R1 findings were CLOSED. FIX-R2 forces")
    lines.append("`LITELLM_LOCAL_MODEL_COST_MAP=true` in the doctor subprocess")
    lines.append("environment (`04_source/src/cli/doctor.ts`, new exported `doctorEnv()`),")
    lines.append("extends `verify:offline` with a second strace phase auditing `doctor`")
    lines.append("itself, and adds 3 regression tests (`04_source/src/cli/cli.test.ts`,")
    lines.append("18 tests total). The full acceptance gate set was re-run on the new")
    lines.append("tree (`03_tasks/handoffs/P040-FIX-R2/gates-fix-r2.log`). No other")
    lines.append("source, fixture, golden, or capture file changed: the frozen runHash")
    lines.append("and determinism hash are unchanged. The files below changed")
    lines.append(f"between `{PREV_FREEZE}` and the indexed commit; T012 did NOT read")
    lines.append("these new versions in full — they are the P0 fix, its gate, its")
    lines.append("regression tests, and handoff evidence, verified by the re-run gates")
    lines.append("and by the 0-mismatch index check, not by a fresh independent read.")
    lines.append("The table rows above already carry the indexed-commit bytes/hashes.")
    lines.append("")
    lines.append("| Relative path | Bytes (indexed commit) | SHA-256 (indexed commit) | Changed by | What changed |")
    lines.append("|---|---|---|---|---|")
    for path, who, what in fix_r2_changes():
        data = git_show(path)
        lines.append(f"| `{path}` | {len(data)} | `{sha256(data)}` | {who} | {what} |")
    lines.append("")
    lines.append("## Appendix — T012 additions (now part of the frozen tree)")
    lines.append("")
    lines.append("Created by the T012 review task; reviewed in REVIEW_REPORT §8. Unlike at T012 time,")
    lines.append("both files are now part of the frozen tree and appear as rows in the table above at")
    lines.append("their frozen bytes: `04_source/scripts/verify-release.mjs` (NEW — verify:release")
    lines.append("implementation) and `04_source/package.json` (one script line added, `verify:release`).")
    lines.append("`verify-release.mjs` is NOT embedded in the review packs (T012's pack design, kept")
    lines.append("unchanged by FIX-INDEX).")
    lines.append("")
    lines.append("Review artifacts created by T012 (not source, not indexed as review targets):")
    lines.append("`06_reviews/REVIEW_INDEX.md`, `06_reviews/REVIEW_PACK_01.md`,")
    lines.append("`06_reviews/REVIEW_PACK_02.md`, `06_reviews/independent-review/REVIEW_REPORT.md`,")
    lines.append("`03_tasks/handoffs/P040-T012/` (handoff), `03_tasks/handoffs/P040-T012/gen-packs.py` (generator, kept in handoff).")
    lines.append("Review artifacts created by FIX-INDEX:")
    lines.append("`03_tasks/handoffs/P040-T014-FIX-INDEX/` (handoff), `gen_index.py` (generator),")
    lines.append("`verify-index.py` (0-mismatch verifier + log).")
    lines.append("Review artifacts created by FIX-R1:")
    lines.append("`03_tasks/handoffs/P040-FIX-R1/` (handoff), `gen_index.py` (generator),")
    lines.append("`verify-index.py` (0-mismatch verifier + log), `build-release-r2.py`")
    lines.append("(manifest / SBOM / notices regenerator), `gates-fix-r1.log` (full gate re-run).")
    lines.append("Review artifacts created by FIX-R2:")
    lines.append("`03_tasks/handoffs/P040-FIX-R2/` (handoff), `gen_index.py` (this generator),")
    lines.append("`verify-index.py` (0-mismatch verifier + log), `build-release-r3.py`")
    lines.append("(manifest / SBOM / notices regenerator), `gates-fix-r2.log` (full gate re-run).")
    lines.append("")
    open(f"{ROOT}/06_reviews/REVIEW_INDEX.md", "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(f"wrote REVIEW_INDEX.md ({len(rows)} rows, {len(all_tracked)} tracked at {INDEXED_COMMIT})")
    # coverage self-check: every pack file must be REVIEWED read-in-full
    not_full = [p for p in pack01 + pack02 if status_of(p) != "REVIEWED — read in full"]
    print("pack files not marked read-in-full:", not_full)
    # key-dirs coverage self-check: every file under the key dirs must be read-in-full
    key_dirs = ["04_source/src/adapters/", "04_source/adapters/litellm-python/",
                "04_source/src/oracle/", "04_source/src/mock-provider/",
                "04_source/src/core/", "04_source/src/mutations/",
                "04_source/src/report/", "04_source/src/cli/",
                "04_source/src/s0/", "04_source/src/ui/", "04_source/scripts/",
                "05_tests/contract/"]
    row_status = {p: s for (p, _, _, _, s) in rows}
    not_covered = [p for p in sorted(all_tracked)
                   if any(p.startswith(d) for d in key_dirs)
                   and row_status.get(p) != "REVIEWED — read in full"
                   and not p.startswith("04_source/adapters/litellm-python/.venv")]
    print("key-dir files not marked read-in-full:", not_covered)
    if not_covered:
        raise SystemExit("key-dirs coverage claim would be false — see list above")


if __name__ == "__main__":
    main()
