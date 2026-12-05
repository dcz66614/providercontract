# P040-T005 — TASK.md

- **TASK_ID:** P040-T005
- **Title:** Vercel AI Anthropic Adapter (7h)
- **BASE_COMMIT:** eacb129
- **Workdir:** `/home/hatch/workspace/projects/P040-providercontract/`
- **Spec:** `01_project_book/PROJECT_BOOK.md` 1.0.0 (§6.6 mutations + §7.2 example fixture `ANTHROPIC-JSONTOOL-HEADER-NEG-01`) and `02_implementation_plan/IMPLEMENTATION_PLAN.md` (plan §5 task card P040-T005; §4.1 AdapterRunner contract)
- **Inputs read:** `03_tasks/handoffs/P040-T001/RESULT.md`, `.../P040-T002/RESULT.md`, `.../P040-T003/RESULT.md`, `.../P040-T004/RESULT.md` (T004 is the model for adapter structure, test style, evidence layout); frozen types `04_source/src/core/types.ts`, `04_source/src/core/fixture-schema.ts`; fixtures `05_tests/fixtures/clean/anthropic-*.json` (10) + goldens in `05_tests/golden/`; S0 evidence `07_evidence/s0/`; decisions `00_control/DECISIONS.md` (ADR-001/002/003/004).

## Job (T005 only)

1. Implement the Vercel Anthropic adapter under `04_source/src/adapters/vercel-anthropic/` using the OFFICIAL `ai` (pinned 7.1.0) + `@ai-sdk/anthropic` (pinned 4.0.114) public call paths only, via the T002 loopback transport (public provider `fetch` / base URL config pointing at the local Mock Provider on 127.0.0.1). Requests must come from real SDK calls, never hand-built JSON.
2. Cover the 10 anthropic fixtures: native `outputFormat` path AND `jsonTool` fallback path, plus tool-use / incomplete / error synthetic responses and their parsing.
3. Beta Header rule (the core of this task): native mode sends the structured-output beta Header ONLY per the capability profile; `jsonTool` mode must NOT carry that Header. Capture Header present/absent samples for both paths as evidence.
4. Add adapter unit tests + the `test:adapter:vercel-anthropic` npm script. Capture samples under `07_evidence/` as needed.
5. Judge every applicable fixture against its golden contract. If the pinned SDK does not support some path, record it as `EXPECTED_UNSUPPORTED` (with the SDK's explicit error) for independent review — do NOT fake native support and do NOT change fixture oracles without an ADR.

## Carry-forward questions determined (not assumed)

- D5: the frozen intent carries `strict:true`, but the pinned native format appears to have no strict wire field — determine what the pinned SDK actually does with strict and record the answer (ADR if it changes any oracle). → **ADR-007: silently dropped; no public entry point.**
- ADR-002: S0 observed NO `anthropic-beta` header on the native path in pinned 4.0.114, contra the book §6.6 presumption — determine the truth for the pinned SDK: does it send a structured-output beta header for native `outputFormat`, under what conditions, and what is the exact header value? → **ADR-007 refinement: absent on both P040 paths; the `structured-outputs-2025-11-13` beta is added only for user-defined function tools.**
- T002 note: `generateObject` is DEPRECATED in `ai` 7.1.0 — use `generateText` + `Output.object` (the path S0 already proved). → Done.
- Golden `max_tokens: 64000` is a PREDICTION from T003 — verify against the pinned SDK and ADR-correct if it differs. → **Verified exact; no correction.**
- Frozen synthetic prompt is `"Answer with JSON."` — use it for all adapter runs. → Done (via `SYNTHETIC_USER_PROMPT`).

## Hard constraints (observed)

- Did NOT modify the OpenAI or LiteLLM adapter directories, the public contract (`src/core/types.ts`), spec files, P018/P039 files, or any real user file.
- No real model / real API key / real egress / private monkeypatch / unpublished internal API / modifying third-party SDK source. Fake key only. Loopback only.
- Oracle corrections (ADR-005/006) made via ADR with pre-change hashes recorded — never by silent fixture edits.
- Steps run serially (VM memory tight). `python3` used where Python was needed.

## Acceptance

- `npm run test:adapter:vercel-anthropic` — exit 0 (16/16).
