# P040-T002 — S0: Three-Adapter Local Capture Technical Verification (TASK.md)

- **Task:** P040-T002 S0 三 Adapter 本地捕获技术验证 (7h)
- **Project:** P040 ProviderContract — offline cross-provider structured-output contract testing. SPEC 1.0.0 FROZEN.
- **Workdir (absolute):** `/home/hatch/workspace/projects/P040-providercontract/`
- **Base commit:** `e20471f` (T001 done; verified with `git log --oneline -1` before starting)
- **Specs read in full first:** `01_project_book/PROJECT_BOOK.md`, `02_implementation_plan/IMPLEMENTATION_PLAN.md`. Plan §5 task card P040-T002 is the authoritative brief; book §6.2 is the capture contract.
- **T001 handoff read:** `03_tasks/handoffs/P040-T001/RESULT.md` + `00_control/ENVIRONMENT.md`. Locked versions: TypeScript 5.9.3, React 19.3.1, Vite 7.3.8, Vitest 5.1.2, Playwright 1.65.2, openai 7.69.0, ai 7.1.0, @ai-sdk/anthropic 4.0.114, litellm 1.112.1 (Python 3.12.3).

## Job (T002 only — do NOT start T003 or any other task)

1. Build a minimal smoke harness + a Mock Provider that listens ONLY on `127.0.0.1` (never 0.0.0.0), captures method/path/allowlisted headers/body, and returns fixed synthetic responses.
2. Prove EACH of the three real SDK adapters can send a minimal request via PUBLIC config to the local Mock Provider, be captured, and receive a synthetic response parsed by the real SDK:
   - OpenAI JS SDK via public `baseURL` / `fetch` injection;
   - Vercel AI SDK Anthropic provider via public provider `fetch` / base URL config;
   - LiteLLM Python via public `api_base` (isolated Python runner, JSONL handoff per plan §4.4).
3. Provide `scripts/verify-s0.*` (npm script `verify:s0`) and Python tests `adapters/litellm-python/tests` runnable with `python3 -m pytest adapters/litellm-python/tests -q` (bare `python` does NOT exist on this VM — use `python3` or the venv's python).
4. Run a network audit proving 0 successful external requests during the whole run; use only fake API keys (never a real key; none exists here).
5. Write the S0 report + full logs and capture samples under `07_evidence/s0/`.

## T001 findings carried forward (verified by the coordinator)

- `import litellm` attempts a remote fetch of the model cost map from raw.githubusercontent.com (times out here, falls back to local backup). The runner MUST set `LITELLM_LOCAL_MODEL_COST_MAP=true` so runtime egress stays 0.
- `litellm.__version__` does not exist in 1.112.1 — use `importlib.metadata.version("litellm")` for version reporting.
- Bare `python` is absent (exit 127); use `python3` / venv python.
- VM memory is TIGHT (~150 MB free): run steps serially; if a step OOMs, retry serially and report honestly.

## S0 STOP RULE (hard gate)

If ANY adapter cannot be captured via public transport / base URL injection, OR needs a real vendor / real key / external model, OR can only be observed via a private monkeypatch or by modifying third-party SDK source, report **S0 FAIL / STOP** immediately with the exact evidence (which adapter, which public entry point failed, what error). Do NOT delete an adapter, do NOT fake a capture with a hand-built request, do NOT proceed to T003. A STOP report is a successful outcome of this task, not a failure to hide.

## Hard constraints

- No real model, no real API key, no real egress, no private monkeypatch, no unpublished internal API, no modifying third-party SDK source or the SDK install directory.
- Do NOT modify the spec files, P018/P039 project files, or any real user file. Do NOT touch `src/core/types.ts` beyond what T002 needs (T002 owns only the smoke harness + mock provider).
- Budget £0/$0; MIT; 0 real humans; all fixtures/responses synthetic. ABSOLUTE paths only.

## Acceptance (all must exit 0 for PASS)

- `npm run verify:s0`
- `python3 -m pytest adapters/litellm-python/tests -q`
