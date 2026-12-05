# P040-T010 — React 契约矩阵 UI (8h)

## Task

Build the React UI under `04_source/src/ui/` with Vite 7.3.8 + React 19.3.1:

- the 3×3 adapter×mode contract matrix,
- cell detail view (expected/actual, JSON path diff, Header diff, synthetic response,
  normalized SDK result/error),
- Mutation Lab (fixed mutation selector + Inject + Re-run, using the 18 frozen mutations —
  no arbitrary code execution),
- report import/export (JSON import parses + schema-validates only, never executes content;
  export JSON + Markdown).

Status rendering must follow PROJECT_BOOK.md §5.2 exactly: PASS / CONTRACT_VIOLATION /
EXPECTED_UNSUPPORTED / NOT_APPLICABLE / HARNESS_ERROR / INCONCLUSIVE with text labels +
icons, never color alone. `EXPECTED_UNSUPPORTED` and `NOT_APPLICABLE` must NEVER display
as PASS. `json_object` cells carry the note “只检查 JSON 模式映射，不保证 Schema 约束”
(or the English equivalent used consistently in the UI).

Add Playwright page tests + the `test:ui` npm script. The UI must be runnable locally
(Vite dev server on 127.0.0.1 only) and buildable.

Produce evidence: desktop + narrow-screen screenshots, status legend, a failure-detail
view, and a Mutation Lab demo (screenshots under `07_evidence/`).

## Inputs

- PROJECT_BOOK.md 1.0.0 §5 (full UI/interaction design)
- IMPLEMENTATION_PLAN.md §5 task card P040-T010
- `03_tasks/handoffs/P040-T009/RESULT.md` (report schema `provider-contract.report/v1`,
  sample reports in `07_evidence/t009/`)
- `03_tasks/handoffs/P040-T008/RESULT.md` (Oracle verdicts + mutation results)
- Frozen types: `04_source/src/core/types.ts`, `04_source/src/report/report.ts`
- `00_control/DECISIONS.md` (ADR-001–014)

## Hard constraints

- Do NOT modify core verdict logic, fixtures, adapter request mappings, spec files,
  P018/P039 files, or any real user file.
- No real model / real API key / real egress (beyond package-source installs) / private
  monkeypatch / unpublished internal API. Fake key only. Loopback only.
- ABSOLUTE paths only. If a low-value animation or decoration blocks completion, drop it
  and keep matrix/diff/status/export.

## Acceptance (all must exit 0 for PASS)

- `npm run typecheck`
- `npm run test:ui`
- `npm run build`
