# P040-T007 — TASK.md

- **TASK_ID:** P040-T007
- **Title:** 响应归一化与错误分类 (5h)
- **BASE_COMMIT:** c94440f
- **Workdir:** `/home/hatch/workspace/projects/P040-providercontract/`
- **Spec:** `01_project_book/PROJECT_BOOK.md` 1.0.0 (§6.5 response/error categories) and `02_implementation_plan/IMPLEMENTATION_PLAN.md` (plan §5 task card P040-T007; §4.3 WireObservation/Report contract)
- **Inputs read:** `03_tasks/handoffs/P040-T004/RESULT.md`, `.../P040-T005/RESULT.md`, `.../P040-T006/RESULT.md` (the three adapters' real capture samples — `07_evidence/t004/`, `07_evidence/t005/`, `07_evidence/t006/`); frozen types `04_source/src/core/types.ts`, `04_source/src/core/fixture-schema.ts`; fixtures `05_tests/fixtures/clean/` (30) + goldens in `05_tests/golden/`; decisions `00_control/DECISIONS.md` (ADR-001–009).

## Job (T007 only)

1. Implement the response normalizer in `04_source/src/core/response-normalizer.ts` and the error taxonomy in `04_source/src/core/error-taxonomy.ts`, unifying across the three adapters: STRUCTURED_TEXT, JSON_OBJECT_TEXT, TOOL_ARGUMENTS, REFUSAL, INCOMPLETE, PROVIDER_ERROR, EXPLICIT_UNSUPPORTED, ADAPTER_PARSE_ERROR, HARNESS_ERROR (book §6.5 fixed categories).
2. The three adapters currently classify refusal/incomplete differently at the adapter level — litellm returns them as normal completions (refusal field / finish_reason "length"), Vercel throws `AI_NoObjectGeneratedError` (classification via wire `stop_reason`), OpenAI parses them via the SDK — the normalizer must map all three onto the SAME taxonomy so the same synthetic response gets the same category regardless of adapter. Do NOT change any adapter's wire mapping to do this; normalize from the observation.
3. Error fallback coverage: HTTP 400 unsupported, HTTP 429 rate-limit envelope (mapping only, never retry a real service — none exists), HTTP 500 provider error, truncated/incomplete, refusal. Unknown envelopes MUST be `INCONCLUSIVE` / `HARNESS_ERROR`, never success.
4. Add tests + the `test:normalizer` npm script. Evidence: per synthetic-response-class input/output/classification logs under `07_evidence/` as needed.
5. If evidence is missing for some class, add a fixture or mark it unsupported — do NOT classify an unknown response as success, and do NOT change any fixture `expected` without an ADR.

## Hard constraints (observed)

- Do NOT modify any adapter's wire mapping, spec files, P018/P039 files, or any real user file. Do NOT change fixture `expected` values without an ADR.
- No real model / real API key / real egress / private monkeypatch / unpublished internal API / modifying third-party SDK source. Fake key only. Loopback only.
- VM memory is TIGHT (~150 MB free): run steps serially. Bare `python` does not exist on this VM — use `python3` / venv python if Python is needed.
- ABSOLUTE paths only.

## Acceptance

```bash
npm run test:normalizer
```

## Carry-forward facts (verified by T004–T006)

- OpenAI/litellm refusal arrives as a normal completion: `choices[0].message.refusal` non-null, `finish_reason: "stop"`; incomplete: `finish_reason: "length"` with truncated content `'{"answer":"ye'`.
- Vercel throws `AI_NoObjectGeneratedError` for refusal/incomplete under `Output.object`; the adapter classifies via wire `stop_reason` (`refusal` / `max_tokens`); `messageClass` is the SDK error name.
- Anthropic tool_use: `content[0].type: "tool_use"` with parsed `input`; the jsonTool tool is the SDK-fixed `"json"` (ADR-005).
- OpenAI 500 envelope: `{ error: { type: "server_error", code: "internal_error" } }`; Anthropic 429: `{ type: "error", error: { type: "rate_limit_error" } }`; litellm 400: `{ error: { code: "unsupported_response_format" } }` → `BadRequestError` → EXPLICIT_UNSUPPORTED.
- The 2 vercel-ai-anthropic `json_object` fixtures are NOT_APPLICABLE (D4) and produce no observation.
- `npm test` double-runs compiled tests under gitignored `dist/` as well as `src/` (pre-existing quirk); acceptance commands target `src/` files explicitly.
- `npm run verify:s0` regenerates `07_evidence/s0/` files; restore them to HEAD after running so the diff stays scoped (T004–T006 precedent).
