# P040-T010 — decisions made during this task

## ADR-015 — Mutation Lab replays the frozen judged mutation run; it is not a live re-run

The Lab's Inject + Re-run replays the frozen judged mutation report
(`mutations-report.json`, the T008 Oracle judgement over the 18 frozen mutation fixtures,
18/18 detected) for the selected mutation and reports DETECTED / MISSED against the
expected finding code. The panel states in plain text that this is an offline replay of
frozen judged data and does not execute a live adapter run. A live adapter re-run from
the browser would need the full live suite (~64–71 s, LiteLLM leg dominates, T009) and
a server round-trip the UI does not have. Recorded in `00_control/DECISIONS.md` as ADR-015.

## ADR-016 — `npm run build` now also builds the UI; Vitest no longer double-runs `dist/` tests

`build` is now `tsc -p tsconfig.json && vite build` (UI to `dist-web/`, git-ignored).
A `vitest.config.ts` excludes `dist/` and `tests-e2e/` (Playwright page tests need a
browser + dev server, not the unit runner). No test was deleted; the full suite now
reports its true count, 204 tests / 10 files (T009's doubled 408 fixed). Recorded in
`00_control/DECISIONS.md` as ADR-016.

## Other decisions (implementation, no ADR needed)

- **Bundled sample data are copies, not live links:** `src/ui/data/` holds copies of the
  T009 run/mutation reports and the frozen goldens (merged, keys sorted by the generator),
  plus the 18-entry mutation catalogue extracted from `05_tests/fixtures/mutations/`.
  Frozen source files were not modified; the UI compares against the copies for display only
  and never recomputes an Oracle verdict in the browser.
- **No `report.ts` import in the browser:** `src/report/report.ts` uses `node:crypto` /
  `node:fs`, so the UI carries its own browser-safe validator (`report-validate.ts`,
  mirroring `validateReport` structurally) and Markdown renderer (`report-md.ts`,
  mirroring `renderMarkdownReport`).
- **Playwright browser:** Chromium 159.0.8154.6 resolved from the pre-existing Playwright
  cache (`~/.cache/ms-playwright/chromium-1255`); no browser download was needed.
- **`@vitejs/plugin-react` 4.7.0** installed from the npm registry (package source only)
  — Vite 7 has no built-in JSX transform, and the UI is written in TSX.
- **JSON imports use import attributes** (`with { type: "json" }`), required by
  TypeScript under `module: NodeNext`.
- **Summary-bar label is suite-aware:** a mutations report shows “Mutants 18/18” instead
  of the misleading “Clean fixtures 18/30” (fixed after the first screenshot pass).
