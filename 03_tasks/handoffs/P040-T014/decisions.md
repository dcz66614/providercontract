# P040-T014 — decisions

- **Privacy-scan rule (T013 caveat 1):** tightened, not weakened. A key
  prefix flags only with >=8 chars of key-like material after it. Bare
  prefix-name mentions no longer flag; a synthetic real-looking key still
  flags (self-test). The defined gate scope is the T011 scope (84 files);
  a broader informational sweep finds 0 real credentials and 33 quotes of
  the sanctioned fake placeholder in historical diff.patch/review files —
  documented in RESULT.md §3, not edited away (diffs are historical record).
- **SBOM counts:** the brief said 108 npm packages; the lock holds 152
  entries (99 non-optional + 53 optional platform packages). SBOM lists
  all 152. No count was forced to match the brief.
- **Licenses:** re-verified per package at the pinned version (installed
  package.json, else npm registry / PyPI). Two PyPI `license` fields carry
  full license text (hyperframe, tiktoken) — normalised to MIT; three loose
  Apache names normalised to Apache-2.0. "BSD License" (fastuuid, Jinja2)
  and "Dual License" (python-dateutil) kept verbatim as declared on PyPI.
  0 GPL/AGPL, 0 unknown.
- **Clean-room procedure:** the naive "unzip + npm ci + verify:release +
  npm test" fails for packaging reasons (no git index, no 08_release/,
  no .venv, no dist/). The corrected procedure (copy 08_release/,
  git init+add, rebuild venv from requirements.lock, npm run build before
  npm test) is documented in HOW_TO_REPRODUCE.md §2 and passes fully.
  No source or test was changed to make the clean-room pass.
- **Drive layout:** release files uploaded into the existing `08_release`
  subfolder (id 1PioyWaJHscQH2V8yXIKzMozfVfK9LLJI) of
  `P040-providercontract`, mirroring the local tree. Folder listing pulled
  before uploading; subfolder was empty, no overwrite.
- **No gate weakened; no source/fixture/golden/capture change after the
  freeze commit.** `verify:s0` re-run rewrote S0 evidence (timestamps
  only); reverted, as in T013.
