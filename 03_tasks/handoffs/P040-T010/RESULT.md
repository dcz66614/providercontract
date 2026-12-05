# P040-T010 — RESULT.md

- **TASK_ID:** P040-T010
- **STATUS:** PASS
- **BASE_COMMIT:** 2f5064a
- **RESULT_COMMIT:** 930c5e9 (work commit on main; contains the 41 files in
  changed_files.txt. This file, SHA256SUMS, diff.patch and the PROGRESS.md
  T010 line fix were committed in a second commit on main; see
  `git log --oneline -3`. RESULT.md cannot contain the hash of the commit
  that contains it, so RESULT_COMMIT is defined as the work commit.)
- **DATE (UTC):** 2026-12-04 ~10:03–10:25 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (41 files in 930c5e9; see changed_files.txt)

- `04_source/src/ui/` (new, 16 files) — `App.tsx` (matrix + legend + import/export
  toolbar + summary bar), `Matrix.tsx` (3×3 table + narrow-screen adapter cards),
  `CellDetail.tsx` (fixture detail: expected/actual, JSON path diff, Header diff,
  synthetic response, normalized result/error), `MutationLab.tsx` (fixed 18-mutation
  selector + Inject + Re-run), `status.tsx` (six statuses, icon + text label),
  `types.ts`, `report-validate.ts` (browser-safe import validation),
  `report-md.ts` (Markdown export), `json-diff.ts` (deterministic JSON/Header diff),
  `main.tsx`, `styles.css`, `vite-env.d.ts`, `data/` (bundled copies of the T009
  run/mutation reports, the frozen goldens merged, the 18-entry mutation catalogue).
- `04_source/index.html` (new) — Vite entry (`/src/ui/main.tsx`).
- `04_source/tests-e2e/ui.spec.ts` (new) — 12 Playwright page tests.
- `04_source/vite.config.ts` — React plugin, dev server 127.0.0.1:5173, build to
  `dist-web/`.
- `04_source/vitest.config.ts` (new) — excludes `dist/` and `tests-e2e/` from Vitest.
- `04_source/tsconfig.json` — added `"jsx": "react-jsx"`.
- `04_source/package.json` / `package-lock.json` — `@vitejs/plugin-react` 4.7.0
  (devDep, npm registry); scripts `dev`, `build:ui`, `test:ui` added; `build` is now
  `tsc && vite build`.
- `04_source/playwright.config.ts` — webServer starts the Vite dev server on
  127.0.0.1:5173.
- `.gitignore`, `04_source/.gitignore` — `dist-web/` and `tests-e2e/.bad-*.json`
  (temporary invalid-import fixtures the spec writes) ignored.
- `00_control/DECISIONS.md` — new ADR-015 (Mutation Lab offline replay) and ADR-016
  (build includes Vite; Vitest dedup). Purely additive; no prior ADR touched.
- `07_evidence/t010/` (new, 5 files) — `T010_REPORT.md` + 4 screenshots.
- `PROGRESS.md` — T010 line (work commit hash fixed in the paperwork commit).

## COMMANDS

See `03_tasks/handoffs/P040-T010/commands.txt` (final acceptance sweep) and
`stdout.log` / `stderr.log`. All from `04_source/` unless noted:
`npm run typecheck`, `npm run test:ui`, `npm run build`.
Regression (not in the sweep logs, run before the final sweep): `npm test`.

## EXIT_CODES

| Command | Exit |
|---|---|
| `git log --oneline -1` (base check: 2f5064a) | 0 |
| `npm run typecheck` | 0 |
| `npm run test:ui` | 0 — 12/12 Playwright tests |
| `npm run build` | 0 — tsc + vite build (41 modules, dist-web JS 385.59 kB) |
| `npm test` (regression) | 0 — 204/204, 10 files |

## TEST_COUNTS

- Acceptance: **`test:ui` 12/12** — matrix 3×3, status legend (6 statuses), cell
  detail (expected/actual, JSON path diff, Header diff, synthetic response,
  normalized result/error), json_object note, NOT_APPLICABLE never PASS, import
  valid + invalid JSON + structurally invalid report, export JSON + Markdown
  downloads, Mutation Lab Inject + Re-run → DETECTED, Re-run all 18/18, mutations
  failure detail, narrow viewport adapter cards.
- Regression: **full Vitest suite 204/204, 10 files** (~89 s). Count changed from
  T009's 408: the new `vitest.config.ts` excludes `dist/`, so compiled `dist/`
  test files are no longer run twice (T009 known limitation 1 fixed; no test
  deleted).
- Playwright browser: Chromium 159.0.8154.6 from the pre-existing cache
  (`~/.cache/ms-playwright/chromium-1255`); no browser download needed.

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t010/T010_REPORT.md`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t010/desktop-matrix.png` (1280×800, core run 28 PASS / 2 N/A, legend + matrix + detail)
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t010/desktop-failure-detail.png` (mutations run, `OPENAI-BOUNDARY-PROVIDER-ERROR-01`, finding `PROVIDER_ERROR_AS_SUCCESS`)
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t010/desktop-mutation-lab.png` (`OPENAI-DROP-RESPONSE-FORMAT-01` injected, Re-run → `PARAM_DROPPED` DETECTED ✓)
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/t010/narrow-matrix.png` (390×844, adapter cards)
- `/home/hatch/workspace/projects/P040-providercontract/04_source/src/ui/`
- `/home/hatch/workspace/projects/P040-providercontract/04_source/tests-e2e/ui.spec.ts`
- `/home/hatch/workspace/projects/P040-providercontract/00_control/DECISIONS.md` (ADR-015, ADR-016)
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T010/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md`

## SHA256

- `04_source/src/ui/App.tsx`: `d5d82e0c53d5da82a6740b7d8b565b0d3b4f6d71a03d1fd1efd4ec0392ce86f8`
- `04_source/tests-e2e/ui.spec.ts`: `4d1563a9a0b1bfee1797ee4c702b3f49f2fa67d872a2b1e075658792aa2c5b09`
- `04_source/package.json`: `d9482986176f26e31d06a216e39c23ee8f1fbd8b2ce0851d4d72d6c53f714e99`
- `00_control/DECISIONS.md`: `fcedc6d6f9bb32d02354f6108cb86764fc6beac200b6ada02a4659a2850fa25d`
- `07_evidence/t010/T010_REPORT.md`: `bb0b23bd9e24ceaf9e1b2675b6273e8a7f3cc545a2b5f24f59e21f8f76c5a2ca`
- `07_evidence/t010/desktop-matrix.png`: `c11290e9cf498479d2935c52f3da9ed49b0198aa1df0d40f3cf8bffb8fad3606`
- `07_evidence/t010/desktop-failure-detail.png`: `cec21e6646a89dc0b5f72aac4c8a8222c65af82f29c0d34dff79a3226af2488c`
- `07_evidence/t010/desktop-mutation-lab.png`: `1dcf2db580614a572e65d54b13b23349593875403e012c452cf4df4d415fd90f`
- `07_evidence/t010/narrow-matrix.png`: `ae3e29c4cae113b6841d51423c1be29f74d058403a931ead2bb54855691a1e48`
- Full per-file hashes (41 files + diff.patch): `03_tasks/handoffs/P040-T010/SHA256SUMS` (all 42 verify with `sha256sum -c`)
- `03_tasks/handoffs/P040-T010/diff.patch` SHA-256: `4d73c18b8dc41dff75ee20c4b157bf97f1084d8f6aab62fde4a6ac8609b98254`

## KNOWN_LIMITATIONS

1. **Mutation Lab is an offline replay, not a live re-run (ADR-015):** Re-run replays
   the frozen T008/T009 judged mutation report. A live adapter re-run would take
   ~64–71 s and needs a server round-trip the static UI does not have; the panel
   labels the replay as such. A live re-run button is a T011-or-later server-side
   feature, not claimed here.
2. **Bundled data are build-time copies:** `src/ui/data/` copies the T009 reports and
   frozen goldens (keys sorted by the generator). The UI compares against them for
   display only; no Oracle verdict is recomputed in the browser and no frozen file
   was modified.
3. **`npm run build` now runs `tsc` and `vite build`:** `test:cli` (which runs `build`)
   now builds the UI too. `dist-web/` is git-ignored.
4. **Vitest count baseline changed (ADR-016):** full `npm test` now reports its true
   count, 204 tests / 10 files, not T009's doubled 408. T011's gate counts should use
   the 204 baseline.
5. **Six Playwright failures during development were test-locator bugs** (missing table
   accessible name, exact-text match on badges, `selectOption` label form, Re-run
   strict-mode match, and a wrong assumption about which fixture sorts first in a
   cell) — all fixed in the spec; no UI behaviour was changed to make tests pass
   except adding `aria-label="Contract matrix table"` to the matrix table.

## NEXT_TASK_READY

**Yes — T011 (integration, E2E, offline and performance verification) is unblocked and
can proceed in its own session.** Inputs ready: the UI (`npm run dev` on 127.0.0.1:5173,
`npm run build`, `npm run test:ui` 12/12), the CLI/report stack from T009, and the
evidence in `07_evidence/t010/`. Notes for T011: the Vitest baseline is now 204 tests
(not 408); the Mutation Lab is an offline replay (ADR-015), so a live re-run is still
open if T011 wants it; the dev server must be started per test run (Playwright's
webServer does this for `test:ui`).
