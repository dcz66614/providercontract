# P040 ProviderContract — ENVIRONMENT.md

**Task:** P040-T001 环境盘点与工程骨架
**Date (UTC):** 2026-12-04 ~06:30–06:40 GMT
**Base commit:** `5008e13` (verified: `git log --oneline -1`)
**Workdir (absolute):** `/home/hatch/workspace/projects/P040-providercontract/`
**Source dir:** `/home/hatch/workspace/projects/P040-providercontract/04_source/`

## 1. Host environment (measured live on the VM)

| Item | Measured value |
|---|---|
| OS | Ubuntu 24.04.5 LTS (Noble Numbat) |
| Kernel | Linux 7.0.0-44-generic x86_64 |
| CPU | AMD EPYC 9D25 126-Core Processor, 4 vCPUs visible (`nproc` = 4) |
| RAM | 7,934 MB total; ~126–183 MB free at measurement time, ~582–986 MB available; swap 1,023 MB (471 MB used) |
| Disk (`/home/hatch`) | 150 GB total, 86 GB used, **65 GB free** (57% used) |
| Node.js | **v24.22.1** |
| npm | **10.9.4** |
| Python | **3.12.3** via `python3` (see §4 limitation: bare `python` is absent from system PATH) |
| pip | **24.0** (system `python3 -m pip`; venv pip is the same 24.0) |
| uv | **not installed** (`uv: command not found`) — not required; pip + venv used |
| Git | **2.43.0** |
| System browser binary | **none** — no `chromium` / `google-chrome` / `firefox` binary on PATH |
| Playwright browser cache (pre-existing, not installed by T001) | `~/.cache/ms-playwright/`: chromium-1228, chromium-1248, chromium-1254, **chromium-1255** + matching headless shells, ffmpeg-1011/1013. Newest binary reports `Google Chrome for Testing 159.0.8154.6`. T001 did **not** run `npx playwright install`; browser provisioning is a T010/T011 step. |
| Uptime at measurement | 42 min (VM rebooted recently) |
| Network for installs | npm registry + PyPI reachable at build time (free open-source sources only, per PROJECT_BOOK.md §10). No real model/API call was made. |

Memory note: the VM is tight (~150 MB free). Both installs (`npm install`, `pip install litellm`) were run serially, one at a time, with no parallel heavy jobs. No OOM occurred during T001.

## 2. Locked dependency versions (exact — no ranges)

Installed from the npm registry / PyPI on 2026-12-04. All versions in
`package.json` / `pyproject.toml` are exact pins; the lock files are the
source of truth.

### 2.1 Node / TypeScript (04_source/package.json)

| Package | Locked version | Role / note |
|---|---|---|
| node (runtime) | 24.22.1 | Spec: Node 24.x ✓ |
| npm | 10.9.4 | |
| typescript | **5.9.3** | Latest 5.x (spec: TS 5.x; latest overall is 7.0.2 — deliberately NOT used) |
| react | **19.3.1** | Spec: React 19.x ✓ |
| react-dom | **19.3.1** | Spec: React 19.x ✓ |
| vite | **7.3.8** | Latest 7.x (spec: Vite 7.x; latest overall is 8.4.1 — deliberately NOT used) |
| vitest | **5.1.2** | Peer allows vite ^6.4 / ^7 / ^8 — compatible with vite 7.3.8 ✓ |
| @playwright/test | **1.65.2** | |
| openai (JS SDK) | **7.69.0** | engines: node >= 22 ✓ |
| ai | **7.1.0** | Vercel AI SDK core |
| @ai-sdk/anthropic | **4.0.114** | Vercel AI SDK Anthropic provider |
| @types/node | 26.6.11 | |
| @types/react | 19.3.3 | |
| @types/react-dom | 19.3.0 | |
| zod (transitive, via `ai`) | 4.6.7 | Resolved by npm; not a direct dependency |

`npm install` result: `added 56 packages in 28s`, exit 0.
`package-lock.json`: lockfileVersion 3, 1,712 lines, 108 `packages` entries.

### 2.2 Python (04_source/adapters/litellm-python/)

| Item | Locked version |
|---|---|
| Python | 3.12.3 (spec: Python 3.12+ ✓) |
| pip (venv) | 24.0 |
| litellm | **1.112.1** (latest on PyPI at lock time) |
| openai (Python, transitive via litellm) | 3.63.0 |
| httpx | 0.29.0 |
| pydantic | 2.14.4 |
| aiohttp | 3.14.5 |

`requirements.lock`: `pip freeze` output, 60 lines / 60 packages.
Venv location: `04_source/adapters/litellm-python/.venv/` (git-ignored,
not committed). Rebuild with:
`python3 -m venv .venv && . .venv/bin/activate && python -m pip install -r requirements.lock`.

Verified live: `import litellm` succeeds and `litellm.completion` is callable.

## 3. Lock-file SHA-256

| File | SHA-256 |
|---|---|
| `04_source/package-lock.json` | `5b77ee3a959021bab329840ea8c9eb5b8c4d0af530439986f190e8a853d13d53` |
| `04_source/adapters/litellm-python/requirements.lock` | `5f345e05ca125d9fda4189a3cfc11f7ce70d75f0c0f95c179cb4ab6af8f8803b` |
| `04_source/package.json` | `c1ca4c680c048a1c9215d06eed29667662912f54a467542c6f9e78eba50d7b70` |
| `04_source/tsconfig.json` | `fc280db00cecc383e188a6f51d07c580e61248d21c3f8f4867bd51894f155aa7` |
| `04_source/adapters/litellm-python/pyproject.toml` | `1604953440eae1ab31de7672866c6438a52d64fcd2d9cb0e252f7cc1e84354bd` |

## 4. Acceptance commands (run from 04_source/, 2026-12-04 ~06:35 GMT)

| Command | Exit | Result |
|---|---|---|
| `node -v` | 0 | v24.22.1 |
| `npm -v` | 0 | 10.9.4 |
| `python --version` | **127** | **FAIL (honest): bare `python` does not exist on this VM** — `/bin/bash: python: command not found`. Ubuntu 24.04 ships `python3` only. Working equivalents verified: `python3 --version` → Python 3.12.3 (exit 0); venv `python --version` → Python 3.12.3 (exit 0). The plan §10 flow (`python -m venv` + activate) works because the venv provides `python`. This is a host-alias gap, not a missing Python environment, so T001 does not STOP (the task's stop condition is "no usable Python environment exists and one cannot be installed" — a usable 3.12.3 environment exists and is installed). |
| `python -m pip --version` | **127** | Same cause as above. Equivalents: `python3 -m pip --version` → pip 24.0 (exit 0); venv `python -m pip --version` → pip 24.0 (exit 0). |
| `git --version` | 0 | git version 2.43.0 |
| `npm run typecheck` | 0 | `tsc --noEmit -p tsconfig.json`, strict:true, clean |
| `npm run build` | 0 | `tsc -p tsconfig.json`, emits `dist/index.js` + `dist/index.d.ts` |

Full logs: `03_tasks/handoffs/P040-T001/stdout.log`, `stderr.log`,
`exit_codes.txt`, `commands.txt`.

## 5. First license check (T001 pass — full SBOM is a T014 deliverable)

Method: read `license` from every installed `node_modules/*/package.json`
(direct + top-level transitive), and `License` / `License-Expression` /
`Classifier` fields from every installed Python `dist-info/METADATA`
(9 packages had no license field in metadata; their `License:` line was
read directly from the METADATA file — all permissive, see below).

### 5.1 Node — direct pinned dependencies

| Package | License |
|---|---|
| typescript 5.9.3 | Apache-2.0 |
| react 19.3.1, react-dom 19.3.1 | MIT |
| vite 7.3.8, vitest 5.1.2 | MIT |
| @playwright/test 1.65.2 | Apache-2.0 |
| openai 7.69.0, ai 7.1.0, @ai-sdk/anthropic 4.0.114 | Apache-2.0 |
| @types/node, @types/react, @types/react-dom | MIT |
| zod 4.6.7 (transitive) | MIT |

Transitive top-level summary (35 packages): MIT 26, Apache-2.0 6,
(AFL-2.1 OR BSD-3-Clause) 1, ISC 1, BSD-3-Clause 1.

### 5.2 Python — all 60 locked packages

All 60 are permissive: MIT, Apache-2.0, BSD-2/3-Clause, PSF-2.0, MPL-2.0,
ISC, or dual combinations thereof (e.g. `tqdm MPL-2.0 AND MIT`,
`regex Apache-2.0 AND CNRI-Python`). `litellm 1.112.1` itself is MIT.
The 9 packages whose metadata carried no license classifier
(boto3, botocore, charset-normalizer, frozenlist, propcache,
python-dotenv, tiktoken, tqdm, yarl) were resolved from their METADATA
`License:` lines: Apache-2.0 ×4, MIT ×2, BSD-3-Clause ×1,
MPL-2.0 AND MIT ×1, MIT License ×1.

### 5.3 Verdict

**No copyleft (GPL / AGPL / LGPL / SSPL) and no proprietary licence found
in either dependency tree.** Project's own code is MIT (`04_source/LICENSE`).
A complete `THIRD_PARTY_NOTICES.md` + SBOM is still required at T014.

## 6. Known limitations / findings for later tasks

1. **Bare `python` missing on host** (see §4). All Python steps must use
   `python3` on the host or the venv's `python`. T002/T006 scripts must
   not assume a bare `python` on PATH.
2. **LiteLLM import attempts a remote fetch.** `import litellm` (1.112.1)
   tries to fetch the remote model cost map from
   `raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json`;
   on this VM the fetch timed out and LiteLLM fell back to the local
   backup with a warning — import still succeeds and `completion` is
   callable. For the project's 0-external-request runtime rule
   (PROJECT_BOOK.md §11), the T006 runner **must** set
   `LITELLM_LOCAL_MODEL_COST_MAP=true` (or equivalent) so the runner
   never attempts that fetch at runtime. Verified in T001 with that env
   var set: clean import, no warning.
3. **`litellm.__version__` does not exist** in 1.112.1 (lazy-import
   module raises `AttributeError`). Version must be read via
   `importlib.metadata.version("litellm")`. A T001 check script using
   `__version__` failed on this — corrected, not a product defect.
4. **No `uv`, no system browser binary.** `uv` is absent; pip+venv is the
   Python toolchain. Playwright browsers exist only as a pre-existing
   cache; T001 installed no browser binary.
5. **Memory is tight** (~126–183 MB free). Installs were serial; later
   tasks must keep parallelism limited (e.g. `vitest --maxWorkers=1`,
   single Playwright worker — already set in `playwright.config.ts`).
6. **Skeleton only.** `src/index.ts` is a stub exporting frozen identity
   constants; `adapters/litellm-python/runner.py` exits 1 with
   "not implemented (T006)". No fixtures, oracle, CLI or UI exist yet —
   those are T002–T010. `npm test` (vitest) has no suites yet and was not
   claimed as passing.
