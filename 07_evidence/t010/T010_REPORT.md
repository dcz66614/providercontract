# P040-T010 — React Contract Matrix UI — Evidence Report

- **TASK_ID:** P040-T010
- **DATE (UTC):** 2026-12-04 ~10:03–10:20 GMT
- **BASE_COMMIT:** 2f5064a (T009 handoff)
- **SPEC:** PROJECT_BOOK.md 1.0.0 §5 (UI/interaction design), IMPLEMENTATION_PLAN.md §5 task card P040-T010

## What was built

React 19.3.1 + Vite 7.3.8 UI under `04_source/src/ui/` (entry `04_source/index.html`,
dev server bound to `127.0.0.1:5173` only, production build to `04_source/dist-web/`):

- **3×3 contract matrix** (`Matrix.tsx`): adapters `litellm-zai` / `vercel-ai-anthropic` /
  `openai-node` × modes `json_schema` / `json_object` / `json_tool`. Each cell aggregates
  every fixture of that pair from the loaded report and shows the worst verdict plus an
  `n/m PASS` count. Clicking a cell selects it (blue outline) and shows the fixture detail.
- **Status rendering** (`status.tsx`, book §5.2): all six statuses — PASS, CONTRACT_VIOLATION,
  EXPECTED_UNSUPPORTED, NOT_APPLICABLE, HARNESS_ERROR, INCONCLUSIVE — each with an icon
  AND a text label, never colour alone. EXPECTED_UNSUPPORTED and NOT_APPLICABLE are their
  own grey badges and are never shown as PASS (verified by a dedicated Playwright test on
  the vercel-ai-anthropic `json_object` cell, 0/2 PASS).
- **Cell detail** (`CellDetail.tsx`): fixture / SDK version / mode / verdict / normalized
  response class / adapter claim / resolution / duration; fixture picker when a cell holds
  several fixtures; Expected Request (frozen golden contract) vs Actual Request (captured
  observation); JSON path diff — the Oracle findings plus a recomputed expected-vs-actual
  body diff (MISSING / UNEXPECTED / VALUE_CHANGED / TYPE_CHANGED, §6.3 rules: object keys
  order-insensitive, arrays order-sensitive, types strict); Header diff (names
  case-insensitive, values strict); synthetic response (status + body); normalized SDK
  result / error.
- **`json_object` note** (book §5.2): every `json_object` column header, card and detail view
  carries “只检查 JSON 模式映射，不保证 Schema 约束 (JSON-mode mapping only — Schema
  adherence is not guaranteed.)”.
- **Mutation Lab** (`MutationLab.tsx`, §6.6): fixed selector over the 18 frozen mutations —
  no arbitrary code execution, no free-text input. Inject + Re-run replays the frozen
  judged mutation run (`mutations-report.json`, the T008 Oracle judgement) for the selected
  mutation and shows DETECTED / MISSED against the expected finding code; “Re-run all 18”
  reports 18/18 detected. The panel states explicitly that this is an offline replay of
  frozen judged data, not a live adapter run (ADR-015).
- **Report import / export** (`report-validate.ts`, `report-md.ts`): Import reads a JSON
  file, `JSON.parse`s it and structurally validates it (schema version, run shape, summary
  counts recomputed from results, worst-verdict status, duplicate entries, forbidden
  credential headers) — content is never executed. Invalid JSON and structurally invalid
  reports are rejected with an error list and the previously loaded report stays on screen.
  Export downloads the loaded report as JSON and as Markdown (renderer mirrors
  `src/report/report.ts` output structure). Bundled samples: the live T009 core run
  (28 PASS / 2 NOT_APPLICABLE, run `pc-core-20261204-095829`) and the frozen mutation run
  (18/18 detected, run `pc-mutations-20261204-095955`); golden contracts are bundled from
  the frozen `05_tests/golden/*.json`.
- **Accessibility / visuals** (§5.3): high-contrast text, focus outlines, table with
  `th scope`, buttons with `aria-label`/`aria-pressed`, `role="alert"`/`role="status"`
  for import and mutation results; below 720 px the table is replaced by one card per
  adapter; no remote fonts, CDN, third-party scripts or external images — all assets local.

## Acceptance (all exit 0)

| Command | Result |
|---|---|
| `npm run typecheck` | 0 |
| `npm run test:ui` | 0 — **12/12 Playwright tests** (Chromium 159.0.8154.6 from the pre-existing Playwright cache; no browser download needed) |
| `npm run build` | 0 — `tsc` + `vite build` (41 modules, `dist-web/` 385.59 kB JS / 87.65 kB gzip) |

Regression: `npm test` (full Vitest suite) **204/204, 10 files, exit 0** (~89 s). Note the
count changed from T009's 408: the new `vitest.config.ts` excludes `dist/` and `tests-e2e/`,
so compiled `dist/` test files are no longer run twice — T009's known limitation 1
(double-counting) is fixed by this task, not by deleting any test.

## Evidence

- `07_evidence/t010/desktop-matrix.png` — desktop 1280×800, core run: legend, 3×3 matrix,
  detail for `OPENAI-BOUNDARY-INCOMPLETE-01` (expected/actual, header diff, synthetic
  response, normalized result/error).
- `07_evidence/t010/desktop-failure-detail.png` — mutations run: all cells
  CONTRACT_VIOLATION, detail for `OPENAI-BOUNDARY-PROVIDER-ERROR-01` with finding
  `PROVIDER_ERROR_AS_SUCCESS` (`$.response.adapterOutcome`, VALUE_CHANGED).
- `07_evidence/t010/desktop-mutation-lab.png` — Mutation Lab: `OPENAI-DROP-RESPONSE-FORMAT-01`
  injected, Re-run → CONTRACT_VIOLATION, expected code `PARAM_DROPPED` — **DETECTED ✓**.
- `07_evidence/t010/narrow-matrix.png` — 390×844: adapter cards instead of the table,
  same statuses, counts and detail.

## Notes / limitations

1. **Mutation Lab is an offline replay, not a live re-run** (ADR-015): Re-run replays the
   frozen T008/T009 judged mutation report. A live adapter re-run would take ~64–71 s
   (LiteLLM leg) and is out of the UI's scope; the panel labels the replay as such.
2. The bundled golden contracts are a build-time copy of the frozen `05_tests/golden/*.json`
   (generated from the frozen files, keys sorted by the generator); the UI compares against
   them only for display — no Oracle verdict is recomputed in the browser and no frozen
   file was modified.
3. `npm run build` now runs `tsc` **and** `vite build` (the UI must be buildable per the
   task card); `test:cli` also runs `build`, so it now builds the UI too.
4. Playwright `test-results/` and the temporary invalid-import fixtures used by the spec
   are removed after the run (both are git-ignored / cleaned).
