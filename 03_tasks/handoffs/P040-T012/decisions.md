# T012 decisions

## D-T012-1 — `verify:release` implemented by the reviewer, fail-closed, not weakened

The script did not exist at the review commit. T012 implemented it
(`04_source/scripts/verify-release.mjs`, one script line in `package.json`)
to verify: release-manifest existence + coverage of the 137-file release source
set + per-file SHA-256/bytes; SHA256SUMS existence + line verification; lock
files + pinned versions (openai 7.69.0, ai 7.1.0, @ai-sdk/anthropic 4.0.114,
litellm 1.112.1); SBOM presence/validity/pinned-SDK names; REVIEW_INDEX
coverage of every release source file. On the review commit it exits 1
(8 pass / 3 fail — manifest, SHA256SUMS, SBOM all absent, T014 deliverables).
No check was weakened to manufacture a pass; the 8 passing checks prove the
script works. T014 must produce the three artifacts and re-run to exit 0.

## D-T012-2 — F-02 graded P2, not P1

The Oracle false-pass (success wire + adapter REFUSAL error judged PASS) is
real and reproduced, but no live adapter can produce that observation through
the real SDK paths, the 18/18 mutation bar is met, and
`expected.responseClass` catches it whenever the fixture expects success.
Graded P2 with a concrete fix direction (fail-closed in the REFUSAL/INCOMPLETE
branch when the wire carries no terminal signal) and a regression test.

## D-T012-3 — F-04 graded P2, not P1

The Vercel `strict:true` drop is the pinned SDK's faithful behaviour with no
public entry point (verified: 0 `strict` in both SDKs' public type
declarations), deliberately decided in ADR-007 and recorded in a test. The
defect is the drop's invisibility in run outputs and the unamended blanket
rule in book §3.3. Fix: surface `droppedIntentFields` in reports; do NOT
"fix" by failing the fixtures.

## D-T012-4 — `verify:s0` not re-run independently

S0 code was read in full and the same live adapter paths were audited by
`verify:offline`'s strace (14 connects, all 127.0.0.1, 0 external). Re-running
`verify:s0` would add no new information about the review commit. Recorded
as limitation L-1 in the review report.

## D-T012-5 — Pre-existing dirty working tree left untouched

The 3 modified `07_evidence/runtime_logs/verify-offline.*` files pre-date this
task (rewritten 2026-12-04 10:38:40 UTC, task started 10:38:54). They were
NOT committed and NOT folded into any hash or pack. My own `verify:offline`
re-run rewrote them again (same 3 files only). Recorded as F-09 (P3).

## D-T012-6 — Fixture/golden JSONs: programmatic validation + targeted full reads

48 JSON files were machine-checked (counts, capability distribution, ADR
field values, synthetic-response resolution, mutation-transform diffs against
frozen captures) and the load-bearing ones read in full, rather than read
line-by-line. Recorded as limitation L-2 in the review report; full text is
embedded in REVIEW_PACK_01.md.
