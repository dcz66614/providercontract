# P040-T003 — Canonical Contract 与 30 Fixtures (TASK.md)

- **Task:** P040-T003 Canonical Contract 与 30 Fixtures (5h)
- **Project:** P040 ProviderContract — offline cross-provider structured-output contract testing. SPEC 1.0.0 FROZEN (establishment GO 2026-11-29).
- **Workdir (absolute):** `/home/hatch/workspace/projects/P040-providercontract/`
- **Base commit:** `80fac7a` (T001 + T002 done, S0 PASS 3/3; verified with `git log --oneline -1` before starting)
- **Specs read in full first:** `01_project_book/PROJECT_BOOK.md` (§3–§7), `02_implementation_plan/IMPLEMENTATION_PLAN.md` (plan §5 task card P040-T003 is the authoritative brief; §4.2 is the fixture contract).
- **Prior handoffs read:** `03_tasks/handoffs/P040-T001/RESULT.md`, `03_tasks/handoffs/P040-T002/RESULT.md`; S0 evidence at `07_evidence/s0/S0_REPORT.md`.

## Job (T003 only — do NOT start T004/T005/T006 or any other task)

1. Freeze the canonical intent types, capability profile, fixture schema and report schema in `04_source/src/core/types.ts` and `04_source/src/core/fixture-schema.ts` (plan §4.2 `ContractFixture` interface is the contract; book §6.1/§6.4 define the intent + JSON Schema subset).
2. Write EXACTLY 30 clean fixtures under `05_tests/fixtures/clean/` (10 per adapter: 4 request-mapping — basic schema, nested schema, strict true/false, mode switch; 3 response — structured text, tool arguments, JSON object; 3 boundary — refusal, incomplete, Provider Error / explicit unsupported), plus golden contracts under `05_tests/golden/`.
3. Every fixture MUST have: unique `fixture_id`, `adapter_id` (litellm-zai | vercel-ai-anthropic | openai-node), `mode` (json_schema | json_object | json_tool), `model_profile`, `expected.capability` (NATIVE | EMULATED_TOOL | EXPLICIT_UNSUPPORTED | CONDITIONAL | NOT_APPLICABLE), request assertions, response class. Unsupported / N/A combinations must be explicitly declared with their reason and expected status — never silently dropped, never counted as PASS by default. Fixture count is FIXED at 30: do not delete a failing fixture, change an oracle, or reclassify unsupported as pass to get green.
4. Add `test:fixtures` npm script (schema validation over all 30 fixtures) and make it pass 30/30.
5. Record per-fixture provenance: source, oracle, response fixture, expected verdict.

## Hard constraints

- Do NOT modify the three adapter directories, the UI, or public interfaces outside the report format. Do NOT modify spec files, P018/P039 files, or any real user file.
- No real model / real API key / real egress / private monkeypatch / unpublished internal API. All data synthetic; loopback only.
- If a fixture oracle is disputed, fix the spec / write an ADR first — do NOT guess in the Oracle (there is no Oracle yet; T008 builds it).
- VM memory is TIGHT (~150 MB free): run steps serially. Bare `python` does not exist on this VM — use `python3` / venv python if Python is needed.
- ABSOLUTE paths only.

## Acceptance (all must exit 0 for PASS)

- `npm run test:fixtures` (30/30 schema validation)
- `npm run typecheck`

## Deliverables

- Handoff dir `03_tasks/handoffs/P040-T003/` with TASK.md, BASE_COMMIT.txt, changed_files.txt, diff.patch, commands.txt, stdout.log, stderr.log, exit_codes.txt, SHA256SUMS, decisions.md, RESULT.md.
- Commit work in the workdir repo; report the RESULT_COMMIT hash. Update PROGRESS.md T003 line.
