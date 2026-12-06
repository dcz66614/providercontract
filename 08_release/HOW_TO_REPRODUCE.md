# P040 ProviderContract — How to Reproduce

All commands run on Linux with Node v24.22.1, npm 10.9.4, Python 3.12.3.
No real API key or external network is used at any point.

## 1. Verify the package itself

```bash
cd 08_release
sha256sum -c SHA256SUMS            # every file in this folder verifies
sha256sum source-release.zip       # c71fc9bdf1d141998906595a4c3d4a1c728c610fd250012edb954498519514de (4,656,746 bytes, 436 files)
```

## 2. Clean-room rebuild from the frozen tree

```bash
unzip source-release.zip -d /tmp/p040-cleanroom   # or any empty directory
cd /tmp/p040-cleanroom/p040-providercontract
cp -r /path/to/08_release ./08_release   # release metadata (manifest, SHA256SUMS, SBOM) lives beside the ZIP, not inside it
git init -q && git add -A                # verify:release derives the source set from `git ls-files`
cd 04_source/adapters/litellm-python
python3 -m venv .venv && . .venv/bin/activate && python -m pip install -r requirements.lock
cd ../..                                 # back to 04_source/
npm ci                             # exact lockfile install
npm run build                      # required before `npm test`: cli.test.ts asserts dist/cli/main.js exists (`test:cli` builds first; a bare `npm test` in a fresh tree fails that one assertion)
npm run verify:release             # exit 0 (manifest / SHA256SUMS / SBOM / REVIEW_INDEX)
npm test                           # 207/207
```

Why the extra steps: the ZIP is the frozen source tree only, so the
release metadata (`08_release/`) and the git-ignored Python venv
(`.venv/`, rebuilt from `requirements.lock` per ENVIRONMENT.md §2.2)
must be restored beside it — a bare unzip fails `verify:release` (no
manifest, no git index) and the 14 litellm-adapter tests fail without
the venv. Those are properties of the packaging, not lockfile drift:
`npm ci` itself installs exactly the locked versions.

(FIX-R1 performed this clean-room check on 2026-12-04 from the R2 ZIP:
see `03_tasks/handoffs/P040-FIX-R1/cleanroom.log` — `npm ci`, `npm run
build`, `verify:release`, full `npm test`.)

(FIX-R2 performed this clean-room check on 2026-12-04 from the R3 ZIP:
see `03_tasks/handoffs/P040-FIX-R2/cleanroom.log` — `npm ci --offline`
exit 0, `npm run build` exit 0, `verify:release` 12/12, `npm test`
207/207, and `npm run doctor` 8/8 with `LITELLM_LOCAL_MODEL_COST_MAP`
explicitly unset — the P0 proof: doctor no longer needs the variable,
it forces it itself.)

## 3. Re-run the frozen gates (from `04_source/`)

```bash
npm run lint                       # exit 0
npm run typecheck                  # exit 0
npm run test:contract              # 9/9
npm run test:fixtures              # 25/25
npm run test:e2e                   # 12/12
npm run test:cli                   # 38/38
npm run test:normalizer            # 65/65
python3 -m pytest adapters/litellm-python/tests -q   # 19/19
npm run contract:mutations         # 18/18 detected, clean FPR 0/30
npm run verify:determinism -- --runs 100   # 100/100 identical, hash cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b
npm run contract:run -- --suite core       # 30/30 (28 PASS / 2 NOT_APPLICABLE), runHash d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c
npm run verify:offline             # PASS, 0 external requests (loopback only)
npm run doctor                     # 8/8
npm run verify:s0                  # S0 PASS 3/3
```

Note on `doctor` (FIX-R2, P0-R2-01 — fixed, no longer a flake): the
"litellm importable in venv" check used to shell out to `import litellm`
with the caller's environment, so litellm fetched the remote model cost
map from `raw.githubusercontent.com` — a real external request from
production code. Since FIX-R2, `doctor` forces
`LITELLM_LOCAL_MODEL_COST_MAP=true` (and strips proxy variables) in
every subprocess it spawns, so the import is local-only and no shell
variable is needed for `doctor` anymore. `verify:offline` now also
audits `doctor` itself under strace (second phase: 0 external connects),
so a regression fails the offline gate instead of flaking a test.
No shell variable is needed for the `python3 -m pytest` line above: the
pytest process never imports litellm — the test modules import only the
standard library and pytest ("No test in this module imports litellm",
`tests/test_runner.py` docstring). litellm is imported only inside
`runner.py` / `s0_runner.py`, which run as subprocesses under the venv
Python and set `LITELLM_LOCAL_MODEL_COST_MAP=true` themselves before the
import; the tests' own `sanitized_env()` forces the same variable into
the subprocess environment as well. Verified 2026-12-06: the suite
passes 19/19 with the variable unset and no prefix, with 0 external
connects under strace (all TCP connects loopback-only).

Expected wall times (T011/T013, this VM): full `npm test` ~95 s, live run
~65 s (≤120 s budget), determinism ~1–2 min, offline ~100 s.

## 4. Verify the manifest against the ZIP

```bash
python3 - <<'EOF'
import json, zipfile, hashlib
m = json.load(open('08_release/RELEASE_MANIFEST.json'))
z = zipfile.ZipFile('08_release/source-release.zip')
inv = {e['path']: e for e in m['zipInventory']}
names = [n for n in z.namelist() if not n.endswith('/')]
assert sorted(names) == sorted(inv), 'ZIP file list != manifest inventory'
for n in names:
    assert hashlib.sha256(z.read(n)).hexdigest() == inv[n]['sha256'], n
print('ZIP inventory verified:', len(names), 'files')
EOF
```

## 5. Privacy scan

```bash
node 03_tasks/handoffs/P040-T014/privacy-scan.mjs   # PASS (0 fake-key, 0 real-credential, 84 files)
```

The tightened rule flags a key prefix only when ≥8 chars of key-like
material follow it; bare prefix-name mentions do not flag.
