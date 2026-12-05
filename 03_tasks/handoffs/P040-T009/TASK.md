# P040-T009 — CLI / JSON / Markdown / Compare (5h)

- **TASK_ID:** P040-T009
- **BASE_COMMIT:** a4d3ef6 (T008 handoff; verify with `git log --oneline -1`)
- **SPEC:** PROJECT_BOOK.md 1.0.0 FROZEN (§4 user flow, §7.3 report example,
  §7.4 report/CLI contracts); IMPLEMENTATION_PLAN.md §5 task card P040-T009
  (authoritative brief), §4.3 report contract.
- **Inputs:** T008 Oracle API (`judgeFixture`, `runCleanSuite` / `runMutations` /
  `canonicalRunHash`); T007 normalizer; T004–T006 adapters; frozen types
  `04_source/src/core/types.ts` (`provider-contract.report/v1`); fixtures
  `05_tests/fixtures/clean/` (30) + `05_tests/fixtures/mutations/` (18);
  DECISIONS.md ADR-001–012.

## Job (T009 only)

1. Implement the CLI in `04_source/src/cli/` with commands `doctor`, `run`,
   `mutations`, `compare`, `verify-report`, and the report generator in
   `04_source/src/report/` (JSON + Markdown output per
   `provider-contract.report/v1`, plus report comparison).
2. `run` executes the fixed core suite (30 clean fixtures via the T008 Oracle
   against the three real adapters through the loopback Mock Provider) and
   writes JSON + Markdown reports; `mutations` runs the 18-mutation suite;
   `compare` diffs two historical JSON reports structurally; `verify-report`
   validates a report's structure, hash and status consistency; `doctor`
   checks Node/Python/lock files/local ports.
3. A failing verdict MUST return a non-zero exit code — never swallow an
   error into exit 0. Report counts and findings must be independently
   recomputable from the JSON report alone.
4. Add CLI tests + the `test:cli` npm script, plus the `contract:run`,
   `contract:mutations`, `contract:compare`, `verify:report` npm scripts.
   Write command docs + synthetic sample reports under `07_evidence/`.
5. Keep the CLI honest: it runs the real adapters + real Oracle on real
   loopback captures (the T008 contract suite judges frozen captures; `run`
   must execute live adapter runs, not replay frozen verdicts).

## Hard constraints

- Do NOT modify Oracle core comparison semantics, adapter wire mappings,
  spec files, P018/P039 files, or any real user file.
- No real model / real API key / real egress / private monkeypatch /
  unpublished internal API / modifying third-party SDK source. Fake key
  only. Loopback only.
- VM memory is TIGHT (~150 MB free): run steps serially. Bare `python`
  does not exist — use `python3` / venv python. Each litellm fixture run
  re-imports litellm (~6s); keep the full `run` suite within the §11.2
  ≤120s budget if possible, and report honestly if it exceeds it.
- ABSOLUTE paths only.

## Acceptance (all must exit 0 for PASS)

- `npm run test:cli`
- `npm run contract:run -- --suite core --out artifacts/run.json`
- `npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json`
- `npm run verify:report -- artifacts/run.json`
