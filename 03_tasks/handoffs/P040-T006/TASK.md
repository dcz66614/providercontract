# P040-T006 — TASK.md

- **TASK_ID:** P040-T006
- **Title:** LiteLLM Z.AI Adapter (7h)
- **BASE_COMMIT:** 1c3f270
- **Workdir:** `/home/hatch/workspace/projects/P040-providercontract/`
- **Spec:** `01_project_book/PROJECT_BOOK.md` 1.0.0 (§1.4 LiteLLM #37720 seed + §3.3 Z.AI json_schema contract) and `02_implementation_plan/IMPLEMENTATION_PLAN.md` (plan §5 task card P040-T006; §4.4 Python runner JSONL contract)
- **Inputs read:** `03_tasks/handoffs/P040-T001/RESULT.md`, `.../P040-T002/RESULT.md`, `.../P040-T003/RESULT.md`, `.../P040-T004/RESULT.md`, `.../P040-T005/RESULT.md` (T004/T005 are the model for adapter structure, test style, evidence layout); frozen types `04_source/src/core/types.ts`, `04_source/src/core/fixture-schema.ts`; fixtures `05_tests/fixtures/clean/litellm-zai-*.json` (10) + goldens in `05_tests/golden/`; S0 evidence `07_evidence/s0/` (litellm-zai proven: POST /chat/completions with response_format json_object, parsed {"answer":"yes"}; S0 runner `04_source/adapters/litellm-python/s0_runner.py` + `tests/test_s0_litellm.py` — the real `runner.py` stub is still unimplemented and is this task's to build); decisions `00_control/DECISIONS.md` (ADR-001/002/003/004/005/006/007).

## Job (T006 only)

1. Implement the LiteLLM Python runner under `04_source/adapters/litellm-python/runner.py` using the REAL `litellm.completion()` (pinned litellm 1.112.1, Python 3.12.3) via the public `api_base` pointing at the local Mock Provider on 127.0.0.1, driven through the JSONL stdin/stdout protocol in plan §4.4 (input: one synthetic fixture + loopback endpoint + fake API key + adapter profile; output: one `WireObservation` or structured `HARNESS_ERROR`; non-zero exit must fail the upper run verdict, never swallow an error into success).
2. Cover the 10 litellm-zai fixtures: `response_format` forwarding (json_schema / json_object), explicit unsupported, and `json_tool` `tools` / `tool_choice` paths. Capture the actual request bodies.
3. The decisive question is ADR-001: litellm `json_schema` is CONDITIONAL with three allowed resolutions — determine empirically which one pinned litellm 1.112.1 produces (supported native / supported tool fallback / explicit unsupported) and record it; a SILENT DROP of `response_format` must be identified as `CONTRACT_VIOLATION`, never passed. The boundary fixture pins the EXPLICIT_UNSUPPORTED resolution (HTTP 400, LiteLLM #37720 class).
4. Add Python tests + the `test:adapter:litellm` npm script (which drives the Node-side contract tests against the Python runner). Capture samples under `07_evidence/` as needed.
5. Judge every applicable fixture against its golden contract. Do NOT change fixture oracles without an ADR.

## Carry-forward environment facts (verified by T001/T002)

- Set `LITELLM_LOCAL_MODEL_COST_MAP=true` in the runner: `import litellm` otherwise attempts a remote fetch of the model cost map from raw.githubusercontent.com.
- The VM's `no_proxy` contains bracketed IPv6 entries (`[::1]`) that httpx 0.29.0 cannot parse — every `httpx.Client()` fails with `Invalid port: ':1]'` until `*_PROXY` vars are removed and `no_proxy` is set unbracketed. Fix by env config only (no monkeypatch).
- Bare `python` does NOT exist on this VM — use `python3` or the venv's python in every command and script.
- `litellm.__version__` does not exist in 1.112.1 — use `importlib.metadata.version("litellm")` for version reporting.
- pytest is reboot-fragile: a VM reboot wipes the system-wide pytest install — after any reboot, re-run `python3 -m pip install --break-system-packages pytest` before the pytest acceptance command.
- Frozen synthetic prompt is `"Answer with JSON."` — use it for all adapter runs.
- VM memory is TIGHT (~150 MB free): run steps serially.

## Hard constraints (observed)

- Do NOT modify Node public types, the other two adapter directories, spec files, P018/P039 files, third-party site-packages, or any real user file. Only fix my own runner / transport — if requests can only be observed via a private monkeypatch, that is the S0 STOP rule: report STOP, do not fake it.
- No real model / real API key / real egress / private monkeypatch / unpublished internal API / modifying third-party SDK source. Fake key only. Loopback only.
- ABSOLUTE paths only.

## Acceptance

- `python3 -m pytest adapters/litellm-python/tests -q` (run from `04_source/`)
- `npm run test:adapter:litellm`
