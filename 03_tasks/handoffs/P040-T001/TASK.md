# P040-T001 — Environment inventory & engineering skeleton (TASK.md)

- **Task:** P040-T001 环境盘点与工程骨架 (3h)
- **Project:** P040 ProviderContract — offline cross-provider structured-output contract testing. SPEC 1.0.0 FROZEN (establishment GO 2026-11-29).
- **Workdir (absolute):** `/home/hatch/workspace/projects/P040-providercontract/`
- **Base commit:** `5008e13`
- **Specs read in full first:** `01_project_book/PROJECT_BOOK.md` (36,562 B), `02_implementation_plan/IMPLEMENTATION_PLAN.md` (31,012 B). Plan §5 task card P040-T001 is the authoritative brief; book §9 is the tech-stack policy.

## Job (T001 only — do NOT start T002)

1. Probe the real VM environment: OS, CPU, RAM, Node, npm, Python, pip/uv, Git, browser version, free disk. Record exact versions.
2. Create the Node + TypeScript skeleton under `04_source/` (package.json, tsconfig.json with strict:true, minimal README, LICENSE MIT) and the Python runner directory `04_source/adapters/litellm-python/` (pyproject.toml / requirements.lock skeleton).
3. Lock EXACT dependency versions for: Node 24.x / TypeScript 5.x / React 19.x / Vite 7.x / Vitest / Playwright, plus `openai` JS SDK, `ai` + `@ai-sdk/anthropic`, and LiteLLM (Python 3.12+). Install from free open-source package sources only (npm registry / PyPI). Generate package-lock.json and the Python lock file. Record lock-file SHAs.
4. Verify the acceptance commands all exit 0: `node -v`, `npm -v`, `python --version`, `python -m pip --version`, `git --version`, `npm run typecheck`, `npm run build` (last two from `04_source/`).
5. Write `00_control/ENVIRONMENT.md` with the full environment report + locked versions + lock SHAs. Do a first license check of the pinned dependencies and note it.

## Hard constraints

- No real model, no real API key, no real egress, no private monkeypatch, no unpublished internal API. Everything loopback-only.
- Do NOT modify the two spec files, P018/P039 project files, or any real user file.
- Do NOT delete or weaken anything to fake success. If no usable Python environment exists and one cannot be installed with already-available free tools, STOP and report — do not delete the LiteLLM adapter target.
- Budget £0/$0; MIT; 0 real humans; all fixtures/responses synthetic.
- VM memory is TIGHT (~150 MB free): limited parallelism; if a step OOMs, retry serially and report honestly.
- ABSOLUTE paths only. Never write to `~/workspace/targets/` or any relative path.
