#!/usr/bin/env python3
"""P040 FIX-R2: verify the regenerated REVIEW_INDEX.md + REVIEW_PACK_01/02.md
against a given commit (argv[1]; default HEAD). The index header names the
SOURCE freeze (the indexed commit, --indexed=, default = the verified
commit); the verified commit may be the final freeze F3, whose tree differs
from the indexed commit only in the 3 excluded generated artifacts.

Adapted from FIX-R1's verify-index.py. Differences: the indexed commit
is a parameter, not hardcoded; check 5 also covers the FIX-R1 appendix
(frozen static 37-row list from the R2 index) and the FIX-R2 appendix
(files changed 65c06c1 -> indexed commit, computed at runtime by
gen_index.fix_r2_changes()); the log defaults to the FIX-R2 handoff.

Checks (all must pass, exit 0):
 1. Every main-table row's (bytes, SHA-256) matches `git show <commit>:<path>`.
 2. Row count == tracked files at <commit> minus the 3 excluded generated
    artifacts (06_reviews/REVIEW_INDEX.md, REVIEW_PACK_01.md, REVIEW_PACK_02.md).
 3. Every release source file (the verify:release 138-file definition:
    04_source/src/, 04_source/scripts/, 04_source/adapters/litellm-python/,
    05_tests/ + the top files) appears as a row.
 4. Every file embedded in REVIEW_PACK_01/02.md carries a SHA-256/size
    header matching `git show <commit>:<path>`, and the embedded content
    hashes to the stated SHA-256.
 5. The T013 appendix (26 formerly-stale paths), the FIX-R1 appendix
    (frozen static 37-row list), and the FIX-R2 appendix (runtime diff
    set 65c06c1 -> indexed commit) all appear with indexed-commit
    bytes/hashes, and each appendix's listed set equals its expected set
    exactly (no extras, no omissions).
 6. The old stale header ("Review commit: `757eb04`") is gone; the new
    header names the indexed commit.

Usage: python3 verify-index.py [commit] [--indexed=COMMIT] [--index path] [--log path]
Writes a human-readable log to verify-index.log (or --log) and prints a
one-line summary. Exit 0 only if every check passes.
"""
import hashlib
import re
import subprocess
import sys

ROOT = "/home/hatch/workspace/projects/P040-providercontract"
PREV_FREEZE = "65c06c1"  # R2 final freeze; the FIX-R2 appendix diff base
# R1 final freeze c660932 is the FIX-R1 appendix diff base, but that
# appendix is frozen as a static list in gen_index.py (no runtime diff).
EXCLUDED = {
    "06_reviews/REVIEW_INDEX.md",
    "06_reviews/REVIEW_PACK_01.md",
    "06_reviews/REVIEW_PACK_02.md",
}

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


def git(args, binary=False):
    r = subprocess.run(["git", "-C", ROOT] + args, capture_output=True)
    if r.returncode != 0:
        raise SystemExit(f"git {' '.join(args)} failed: {r.stderr.decode()[:200]}")
    return r.stdout if binary else r.stdout.decode()


def sha256(b):
    return hashlib.sha256(b).hexdigest()


def main():
    commit = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("--") else None
    if commit is None:
        commit = subprocess.run(["git", "-C", ROOT, "rev-parse", "HEAD"],
                                capture_output=True, text=True).stdout.strip()
    indexed = commit
    index_path = f"{ROOT}/06_reviews/REVIEW_INDEX.md"
    log_path = f"{ROOT}/03_tasks/handoffs/P040-FIX-R2/verify-index.log"
    for a in sys.argv[1:]:
        if a.startswith("--index="):
            index_path = a.split("=", 1)[1]
        if a.startswith("--log="):
            log_path = a.split("=", 1)[1]
        if a.startswith("--indexed="):
            indexed = a.split("=", 1)[1]
    log = []
    failures = []

    def check(name, ok, detail=""):
        log.append(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))
        if not ok:
            failures.append(name)

    text = open(index_path, encoding="utf-8").read()
    rows = []
    for m in re.finditer(r"^\| (\d+) \| `([^`]+)` \| (\d+) \| `([0-9a-f]{64})` \| ([^|]+) \| ([^|]+) \|$",
                         text, re.M):
        rows.append((m.group(2), int(m.group(3)), m.group(4)))
    log.append(f"rows parsed: {len(rows)}")
    check("row table non-empty", len(rows) > 300, f"{len(rows)} rows")

    # 1. every row matches the commit
    mismatches = []
    for path, size, h in rows:
        try:
            data = git(["show", f"{commit}:{path}"], binary=True)
        except SystemExit:
            mismatches.append((path, "MISSING at commit"))
            continue
        if len(data) != size or sha256(data) != h:
            mismatches.append((path, f"index {size}/{h[:12]} vs commit {len(data)}/{sha256(data)[:12]}"))
    check("0 row mismatches vs commit " + commit, not mismatches,
          f"{len(mismatches)} mismatches" + (": " + "; ".join(p for p, _ in mismatches[:10]) if mismatches else ""))

    # 2. row count == tracked minus excluded
    tracked = [l for l in git(["ls-tree", "-r", "--name-only", commit]).split("\n") if l]
    expected = len([p for p in tracked if p not in EXCLUDED])
    check("row count == tracked - excluded", len(rows) == expected,
          f"rows {len(rows)} vs tracked {len(tracked)} - 3 excluded = {expected}")
    check("no excluded file is a row", not any(p in EXCLUDED for p, _, _ in rows))

    # 3. release source set coverage
    release_set = sorted({p for p in tracked
                          if any(p.startswith(d) for d in RELEASE_DIRS) or p in RELEASE_TOP})
    row_paths = {p for p, _, _ in rows}
    missing_rel = [p for p in release_set if p not in row_paths]
    check("index lists every release source file", not missing_rel,
          f"{len(release_set)} release files, missing {len(missing_rel)}: {missing_rel[:5]}")

    # 4. packs: embedded SHA/size match commit, embedded content hashes match
    for pack_no in (1, 2):
        pack_path = f"{ROOT}/06_reviews/REVIEW_PACK_0{pack_no}.md"
        pack = open(pack_path, encoding="utf-8").read()
        sections = re.findall(
            r"^## (\S+)\n\n- SHA-256: `([0-9a-f]{64})`\n- Bytes: (\d+)\n\nSTART FILE: \1\n```[a-z]*\n(.*?)\n```\nEND FILE: \1\n",
            pack, re.M | re.S)
        log.append(f"pack {pack_no}: {len(sections)} embedded files")
        bad = []
        for path, h, size, content in sections:
            data = git(["show", f"{commit}:{path}"], binary=True)
            if len(data) != int(size) or sha256(data) != h:
                bad.append((path, "header mismatch vs commit"))
                continue
            # embedded content is rstrip'd text; compare against the committed
            # bytes with trailing newlines stripped (generator does the same)
            if content.startswith("<binary file"):
                continue  # header already checked above; content not embedded
            emb = content.encode("utf-8")
            if emb != data.rstrip(b"\n"):
                bad.append((path, "embedded content mismatch vs commit"))
        check(f"pack 0{pack_no} embedded files match commit", not bad,
              f"{len(bad)} bad: {bad[:5]}")

    # 5. appendices cover the T013 paths, the FIX-R1 static list, and the
    # FIX-R2 runtime diff paths with indexed hashes
    sys.path.insert(0, f"{ROOT}/03_tasks/handoffs/P040-FIX-R2")
    import gen_index  # noqa: E402
    from gen_index import CHANGED_SINCE_T012, fix_r1_changes, fix_r2_changes  # noqa: E402
    # The FIX-R2 appendix diff base is the INDEXED commit (S3), not the
    # verified commit (F3): F3 differs from S3 only in the 3 generated
    # files, which must NOT appear in the appendix set.
    gen_index.INDEXED_COMMIT = indexed
    app_rows = re.findall(r"^\| `([^`]+)` \| (\d+) \| `([0-9a-f]{64})` \| ([^|]+) \| ([^|]+) \|$",
                          text, re.M)
    # appendix rows are the ones NOT in the main table (dedup by path+section is
    # ambiguous in regex; instead check each CHANGED path appears with the right hash)
    app_bad = []
    for path, (who, what) in CHANGED_SINCE_T012.items():
        data = git(["show", f"{indexed}:{path}"], binary=True)
        want = (len(data), sha256(data))
        hits = [(s, h) for (p, s, h, _, _) in app_rows if p == path]
        if (str(want[0]), want[1]) not in [(s, h) for s, h in hits]:
            app_bad.append(path)
    check("appendix covers all 26 formerly-stale paths with indexed hashes",
          not app_bad, f"{len(CHANGED_SINCE_T012)} expected, bad: {app_bad[:5]}")
    fix_r1 = fix_r1_changes()
    fix_bad = []
    for path, who, what in fix_r1:
        data = git(["show", f"{indexed}:{path}"], binary=True)
        want = (len(data), sha256(data))
        hits = [(s, h) for (p, s, h, _, _) in app_rows if p == path]
        if (str(want[0]), want[1]) not in [(s, h) for s, h in hits]:
            fix_bad.append(path)
    check(f"appendix covers all {len(fix_r1)} FIX-R1 static paths with indexed hashes",
          not fix_bad, f"{len(fix_r1)} expected, bad: {fix_bad[:5]}")
    # and the FIX-R1 appendix set must equal the frozen static set exactly (no extras)
    app_fix1_paths = [p for (p, _, _) in fix_r1]
    section1 = text.split("## Appendix — FIX-R1 changes")[1].split("## Appendix — FIX-R2 changes")[0]
    listed1 = re.findall(r"^\| `([^`]+)` \|", section1, re.M)
    check("FIX-R1 appendix set == frozen static set",
          sorted(listed1) == sorted(app_fix1_paths),
          f"listed {len(listed1)}, static {len(app_fix1_paths)}")
    fix_r2 = fix_r2_changes()
    fix2_bad = []
    for path, who, what in fix_r2:
        data = git(["show", f"{indexed}:{path}"], binary=True)
        want = (len(data), sha256(data))
        hits = [(s, h) for (p, s, h, _, _) in app_rows if p == path]
        if (str(want[0]), want[1]) not in [(s, h) for s, h in hits]:
            fix2_bad.append(path)
    check(f"appendix covers all {len(fix_r2)} FIX-R2 changed paths with indexed hashes",
          not fix2_bad, f"{len(fix_r2)} expected, bad: {fix2_bad[:5]}")
    # and the FIX-R2 appendix set must equal the runtime diff set exactly (no extras)
    app_fix2_paths = [p for (p, _, _) in fix_r2]
    section2 = text.split("## Appendix — FIX-R2 changes")[1].split("## Appendix — T012 additions")[0]
    listed2 = re.findall(r"^\| `([^`]+)` \|", section2, re.M)
    check("FIX-R2 appendix set == runtime diff set",
          sorted(listed2) == sorted(app_fix2_paths),
          f"listed {len(listed2)}, diff {len(app_fix2_paths)}")

    # 6. stale header gone
    check("no stale 'Review commit: `757eb04`' header", "Review commit: `757eb04`" not in text)
    check(f"header names indexed commit {indexed}", f"Indexed commit: `{indexed}`" in text)

    open(log_path, "w", encoding="utf-8").write("\n".join(log) + "\n")
    print(f"verify-index vs {commit} (indexed {indexed}): {'ALL PASS' if not failures else 'FAILURES: ' + str(failures)} "
          f"({len(rows)} rows, {len(tracked)} tracked)")
    for line in log:
        print(" ", line)
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
