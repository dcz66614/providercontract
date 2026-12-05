# P040-T004 — TASK.md (task card, verbatim brief)

- **TASK_ID:** P040-T004
- **TITLE:** OpenAI JavaScript Adapter (6h)
- **PROJECT:** P040 ProviderContract — offline cross-provider structured-output contract testing. SPEC 1.0.0 FROZEN.
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`
- **BASE_COMMIT:** `55f196c` (coordinator's S0-evidence commit on top of T003 handoff `311ce47`)
- **SPEC:** `01_project_book/PROJECT_BOOK.md`, `02_implementation_plan/IMPLEMENTATION_PLAN.md` (plan §5 task card P040-T004 is the authoritative brief; §4.1 is the AdapterRunner contract)
- **INPUTS:** `03_tasks/handoffs/P040-T001/RESULT.md`, `.../P040-T002/RESULT.md`, `.../P040-T003/RESULT.md`; frozen types `04_source/src/core/types.ts`, `04_source/src/core/fixture-schema.ts`; fixtures `05_tests/fixtures/clean/openai-*.json` (10) + goldens in `05_tests/golden/`; S0 evidence `07_evidence/s0/`; decisions `00_control/DECISIONS.md` (ADR-001/002/003)

## Job (T004 only)

1. Implement the OpenAI adapter under `04_source/src/adapters/openai/` using the OFFICIAL `openai` JS SDK (pinned 7.69.0) public call path only, via the T002 loopback transport (public `baseURL` + injected `fetch` pointing at the local Mock Provider on 127.0.0.1). Requests must come from real SDK calls, never hand-built JSON.
2. Cover the 10 openai fixtures: `json_schema` (incl. strict true/false, nested schema, mode switch) and `json_object` request/response mapping; inject synthetic success responses AND Provider Error responses and verify the SDK parses them.
3. Add adapter unit tests + the `test:adapter:openai` npm script. Capture samples (method/path/body/header, Schema/strict fields) under `07_evidence/` as needed.
4. Judge every applicable fixture against its golden contract. If the pinned SDK does not support some path, record it as `EXPECTED_UNSUPPORTED` (with the SDK's explicit error) for independent review to confirm — do NOT fake native support and do NOT change fixture oracles without an ADR.

## Carry-forward notes from T003 (verified, not assumed)

- Frozen synthetic prompt is `"Answer with JSON."` — used for all adapter runs.
- Golden `tools`/`tool_choice` shapes are PREDICTIONS flagged for verification against the pinned SDK — if they differ from what openai 7.69.0 actually sends, record an ADR correction; do not silently rewrite goldens.
- Vercel `strict:true` question (D5) is T005's problem, not T004's.

## Hard constraints

- Do NOT modify public `src/core/types.ts`, the other two adapter directories, the Oracle (doesn't exist yet), spec files, P018/P039 files, or any real user file.
- No real model / real API key / real egress / private monkeypatch / unpublished internal API / modifying third-party SDK source. Fake key only. Loopback only.
- VM memory is TIGHT (~150 MB free): run steps serially. Bare `python` does not exist on this VM — use `python3` / venv python if Python is needed.
- ABSOLUTE paths only.

## Acceptance (must exit 0 for PASS)

- `npm run test:adapter:openai`
