#!/usr/bin/env python3
"""P040 FIX-INDEX: update 08_release/RELEASE_MANIFEST.json for the new freeze.

Only the freeze identity changes: freezeCommit, freezeDate, zip{bytes,
sha256, fileCount}, zipInventory (recomputed from the new ZIP). The
138-file release source set is asserted UNCHANGED (no source file changed
between cc1fc95 and the new freeze — only the 3 generated review
artifacts, which are not in the release set). Everything else in the
manifest (pins, gate results, verdicts) is copied verbatim.
"""
import hashlib
import json
import sys
import zipfile

ROOT = "/home/hatch/workspace/projects/P040-providercontract"
REL = f"{ROOT}/08_release"
NEW_FREEZE = sys.argv[1]
OLD_FREEZE = "cc1fc95"


def sha256(b):
    return hashlib.sha256(b).hexdigest()


old = json.load(open(f"{REL}/RELEASE_MANIFEST.json"))
assert old["freezeCommit"] == OLD_FREEZE, old["freezeCommit"]
assert old["zip"]["sha256"] == "9eec053afee6f7a2e6ff47d4133b8cb1185fe87dc90f0dd4a91923f246b464a5"
assert old["zip"]["bytes"] == 4422356 and old["zip"]["fileCount"] == 377

z = zipfile.ZipFile(f"{REL}/source-release.zip")
zip_inv = []
for info in z.infolist():
    if info.filename.endswith("/"):
        continue
    data = z.read(info.filename)
    zip_inv.append({"path": info.filename, "bytes": len(data), "sha256": sha256(data)})
zip_inv.sort(key=lambda e: e["path"])
assert len(zip_inv) == 377, len(zip_inv)
by_path = {e["path"][len("p040-providercontract/"):]: e for e in zip_inv}

# the 138-file release source set must be byte-identical to the old manifest
old_files = {f["path"]: (f["bytes"], f["sha256"]) for f in old["files"]}
assert len(old_files) == 138, len(old_files)
for p, (b, h) in old_files.items():
    e = by_path[p]
    assert (e["bytes"], e["sha256"]) == (b, h), f"release file changed: {p}"
print("release source set (138 files) unchanged vs old manifest")

# only the 3 generated artifacts may differ from the old inventory
old_inv = {e["path"]: (e["bytes"], e["sha256"]) for e in old["zipInventory"]}
diff = [p for p, e in by_path.items()
        if old_inv.get("p040-providercontract/" + p) != (e["bytes"], e["sha256"])]
print("files differing from old inventory:", diff)
assert sorted(diff) == sorted([
    "06_reviews/REVIEW_INDEX.md",
    "06_reviews/REVIEW_PACK_01.md",
    "06_reviews/REVIEW_PACK_02.md",
]), diff

zip_bytes = len(open(f"{REL}/source-release.zip", "rb").read())
new = dict(old)
new["freezeCommit"] = NEW_FREEZE
new["freezeDate"] = "2026-12-04"
new["zip"] = {"name": "source-release.zip", "bytes": zip_bytes,
              "sha256": sha256(open(f"{REL}/source-release.zip", "rb").read()),
              "fileCount": len(zip_inv), "prefix": "p040-providercontract/"}
new["zipInventory"] = zip_inv
new["verdicts"] = dict(old["verdicts"])
new["verdicts"]["FIX_INDEX_RegeneratedReviewIndex"] = (
    "DONE 2026-12-04: T012 index was bound to 757eb04 (26/331 rows stale vs "
    "cc1fc95); regenerated from cc1fc95 (374 rows, 0 mismatches vs this "
    "freeze); T013 re-review of changed files recorded in the index appendix")
json.dump(new, open(f"{REL}/RELEASE_MANIFEST.json", "w"), indent=2)
print(f"wrote RELEASE_MANIFEST.json: freeze={NEW_FREEZE} "
      f"zip bytes={zip_bytes} sha256={new['zip']['sha256']} files={len(zip_inv)}")
