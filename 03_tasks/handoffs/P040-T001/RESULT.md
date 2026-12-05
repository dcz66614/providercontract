# P040-T001 — RESULT.md

- **TASK_ID:** P040-T001
- **STATUS:** PASS (with one honest, documented exception: bare `python` on host PATH — see KNOWN_LIMITATIONS; it does not block the task)
- **BASE_COMMIT:** 5008e13
- **RESULT_COMMIT:** 8b5fe1b (work commit on main; contains 100% of the T001 work. Handoff paperwork — this file, SHA256SUMS, diff.patch, changed_files.txt — plus a PROGRESS.md hash fix were committed in a second commit on main; see `git log --oneline -3`. RESULT.md cannot contain the hash of the commit that contains it, so RESULT_COMMIT is defined as the work commit.)
- **DATE (UTC):** 2026-12-04 ~06:30–06:45 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (22 in work commit 8b5fe1b; see changed_files.txt)

- `00_control/ENVIRONMENT.md` — full environment report + locked versions + lock SHAs + first license check
- `04_source/package.json` — exact pins (no ranges)
- `04_source/package-lock.json` — lockfileVersion 3, 108 packages
- `04_source/tsconfig.json` — strict:true
- `04_source/src/index.ts` — skeleton stub (frozen identity constants only)
- `04_source/vite.config.ts`, `04_source/playwright.config.ts` — minimal skeletons
- `04_source/README.md`, `04_source/LICENSE` (MIT), `04_source/.gitignore`
- `04_source/adapters/litellm-python/pyproject.toml`, `requirements.lock` (60 pkgs), `runner.py` (stub, exits 1 "not implemented (T006)"), `README.md`
- `PROGRESS.md` — T001 line marked done
- `03_tasks/handoffs/P040-T001/` — TASK.md, BASE_COMMIT.txt, commands.txt, stdout.log, stderr.log, exit_codes.txt, decisions.md (+ this RESULT.md, SHA256SUMS, diff.patch, changed_files.txt)

## COMMANDS

See `03_tasks/handoffs/P040-T001/commands.txt` (acceptance run) and
`stdout.log` / `stderr.log`. Install commands (run once, serially):
`npm install --no-audit --no-fund` (04_source/) and
`python3 -m venv .venv && .venv/bin/python -m pip install "litellm==1.112.1"`
(adapters/litellm-python/). No real model / API / egress at runtime.

## EXIT_CODES

| Command | Exit |
|---|---|
| `node -v` (v24.22.1) | 0 |
| `npm -v` (10.9.4) | 0 |
| `python --version` | **127** — bare `python` absent on host (see KNOWN_LIMITATIONS) |
| `python -m pip --version` | **127** — same cause |
| `python3 --version` (3.12.3) | 0 |
| `python3 -m pip --version` (pip 24.0) | 0 |
| venv `python --version` (3.12.3) | 0 |
| venv `python -m pip --version` (pip 24.0) | 0 |
| `git --version` (2.43.0) | 0 |
| `npm run typecheck` | 0 |
| `npm run build` | 0 |

## TEST_COUNTS

- Unit/contract/E2E suites: **0 run — none exist yet** (T001 is skeleton-only; `npm test` has no suites and is not claimed as passing).
- Acceptance commands: 9/11 exit 0 (the 2 non-zero are the bare-`python` host-alias gap, documented, with working equivalents verified).
- `npm install`: 56 packages added, exit 0. `pip install litellm==1.112.1`: exit 0; `import litellm` OK, `litellm.completion` callable.

## LOCKED VERSIONS (exact)

Node 24.22.1, npm 10.9.4, TypeScript **5.9.3**, React **19.3.1**, react-dom **19.3.1**, Vite **7.3.8**, Vitest **5.1.2**, @playwright/test **1.65.2**, openai **7.69.0**, ai **7.1.0**, @ai-sdk/anthropic **4.0.114**, Python **3.12.3**, pip 24.0, litellm **1.112.1**. (TS 5.x / Vite 7.x per frozen spec, not latest majors 7.0.2 / 8.4.1.)

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/00_control/ENVIRONMENT.md`
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T001/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/04_source/package-lock.json`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/adapters/litellm-python/requirements.lock`
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md`

## SHA256

- `04_source/package-lock.json`: `5b77ee3a959021bab329840ea8c9eb5b8c4d0af530439986f190e8a853d13d53`
- `04_source/adapters/litellm-python/requirements.lock`: `5f345e05ca125d9fda4189a3cfc11f7ce70d75f0c0f95c179cb4ab6af8f8803b`
- `04_source/package.json`: `c1ca4c680c048a1c9215d06eed29667662912f54a467542c6f9e78eba50d7b70`
- `04_source/tsconfig.json`: `fc280db00cecc383e188a6f51d07c580e61248d21c3f8f4867bd51894f155aa7`
- `04_source/adapters/litellm-python/pyproject.toml`: `1604953440eae1ab31de7672866c6438a52d64fcd2d9cb0e252f7cc1e84354bd`
- Full per-file hashes: `03_tasks/handoffs/P040-T001/SHA256SUMS`

## KNOWN_LIMITATIONS

1. **Bare `python` missing on host (exit 127).** Ubuntu 24.04 ships `python3` only. Working equivalents verified (`python3` 3.12.3; venv `python` 3.12.3). Does NOT trigger the task STOP condition (a usable Python 3.12.3 environment exists and LiteLLM is installed in it). All later tasks must use `python3` on host or the venv's `python`.
2. **LiteLLM import attempts a remote cost-map fetch** (`raw.githubusercontent.com/.../model_prices_and_context_window.json`); on this VM it timed out and fell back to local backup. T006 must set `LITELLM_LOCAL_MODEL_COST_MAP=true` in the runner to keep runtime egress at 0. Verified clean with the var set.
3. **`litellm.__version__` does not exist** in 1.112.1 — use `importlib.metadata.version("litellm")`.
4. **No `uv`, no system browser binary.** Playwright browsers exist only as a pre-existing cache (`~/.cache/ms-playwright/`, newest Chromium for Testing 159.0.8154.6); T001 installed no browser. Provisioning is a T010/T011 step.
5. **Memory tight** (~126–183 MB free). Installs run serially; later tasks must limit parallelism (Playwright config already sets workers: 1).
6. **Skeleton only.** No fixtures, oracle, CLI, or UI yet (T002–T010). `runner.py` is a stub exiting 1.
7. **First license check only** (all permissive, no copyleft found). Full SBOM + THIRD_PARTY_NOTICES.md are T014 deliverables.

## NEXT_TASK_READY

**Yes — T002 (S0: three-adapter loopback capture) is unblocked.** Inputs ready: locked SDK versions, working Node + Python environments, venv with litellm 1.112.1 (`completion` callable), loopback-only rules documented. T002 notes: use `python3`/venv `python`; set `LITELLM_LOCAL_MODEL_COST_MAP=true` for the LiteLLM runner; Playwright browser install still pending (needed only from T010/T011).
