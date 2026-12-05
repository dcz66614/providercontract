# ProviderContract CLI — command documentation (T009)

SPEC 1.0.0 FROZEN. All commands run from `04_source/` unless noted.
No real model, no real API key, no egress — every provider request goes
to the loopback Mock Provider (`127.0.0.1`) only.

## Commands

### `provider-contract doctor`

```
npm run doctor
```

Checks Node ≥ 24, npm, python3 ≥ 3.12, the LiteLLM venv python
(`adapters/litellm-python/.venv/bin/python`) and that `litellm` imports
in it, `package-lock.json` and `requirements.lock`, and that a loopback
port can be bound (a Mock Provider starts and closes). Prints one
PASS/FAIL line per check. **Exit 0 only when all 8 checks pass.**

Note: the pinned `litellm` 1.112.1 exposes no `__version__` attribute
(its lazy `__getattr__` raises `AttributeError` for it), so the check
is a bare `import litellm`; the version is read from
`requirements.lock` (see `src/adapters/litellm/litellm-adapter.ts`).

### `provider-contract run --suite core --out <path> [--adapter <id>]`

```
npm run contract:run -- --suite core --out artifacts/run.json
```

Executes the **live** core suite: all 30 clean fixtures through the
real adapters (OpenAI JS SDK 7.69.0, Vercel AI SDK + `@ai-sdk/anthropic`
4.0.114, LiteLLM 1.112.1 via the isolated Python runner) against the
loopback Mock Provider, which serves each fixture's synthetic response
from its golden file. Every run is judged by the independent T008 Oracle
(`judgeFixture`). This is not a replay of the frozen T004–T006 captures.

- `--suite core` is required (the mutation suite lives under `mutations`).
- `--adapter <id>` limits the run to one adapter (`litellm-zai`,
  `vercel-ai-anthropic`, `openai-node`) — for testing; a full run omits it.
- `NOT_APPLICABLE` fixtures are never run through an adapter (no request
  is ever made for them).
- Exactly one loopback request per adapter run is expected (retries are
  disabled in every adapter); anything else is a fail-closed
  `HARNESS_ERROR`.
- Writes `<out>.json` (`provider-contract.report/v1`) plus a Markdown
  sibling (`<out>.md`).
- **Exit 0 only when the run status is PASS** (28 PASS + 2 N/A on the
  frozen suite). Any `CONTRACT_VIOLATION`, `HARNESS_ERROR` or
  `INCONCLUSIVE` exits 1, with the failing fixtures listed.

Typical full-suite wall time on this VM: ~71s of suite time (~78s
including the build step), inside the §11.2 ≤ 120s budget. The LiteLLM
leg dominates (~6s per fixture: each run re-imports litellm).

### `provider-contract mutations [--out <path>]`

```
npm run contract:mutations -- --out artifacts/mutations.json
```

Runs the 18 known mutations (PROJECT_BOOK.md §6.6) over the frozen
mutation fixtures with the T008 runner, re-judging the clean suite as
the false-positive control (budget ≤ 1/30). Writes a report pair
(`suite: "mutations"`, one entry per mutant, plus a `mutationSummary`
with `detected` / `total` / `missed`). Also regenerates the T008
evidence files (`07_evidence/t008/clean-suite-results.json`,
`mutation-results.json`) — byte-identical to the committed files.
**Exit 0 only on 18/18 detected with clean FPR within budget.**

### `provider-contract compare --before <a> --after <b> [--out <diff.json>]`

```
npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json
```

Structural diff of two run reports. Compares fixture verdicts, finding
codes, and the fixture set; run metadata (run_id, timestamps, durations)
is ignored, so two runs of the same suite compare identical when the
Oracle judged them the same. Prints the run-hash comparison, the summary
delta, and every verdict / finding-code change. **Exit 0 when identical,
1 when they differ, 2 on usage or unreadable-input errors.**

### `provider-contract verify-report <report.json>`

```
npm run verify:report -- artifacts/run.json
```

Validates a report file: schema version, per-fixture structure, summary
counts recomputed from `results`, overall status against the worst
verdict, determinism `runHash` recomputed from the stored Oracle
verdicts, `selfHash` recomputed from the report content, mutation-summary
consistency (mutations reports), and a scan for credential headers in
stored observations (any `authorization` / `cookie` / `x-api-key` header
fails the report). Accepts both run reports and single-fixture reports
(§7.3 example shape). **Exit 0 when valid, 1 when invalid, 2 when the
file is missing or unparseable.**

## Report shape (`provider-contract.report/v1`)

- A **fixture report** is exactly the frozen `ProviderContractReport`
  from `src/core/types.ts` (run_id, adapter, fixture_id, findings, plus
  a single-entry `summary` with total 1).
- A **run report** wraps the fixture reports of a whole suite run:
  `kind: "run"`, run-level `status` / `summary`, `adapters`,
  `durationMs`, `runHash` (SHA-256 over the canonical Oracle verdicts),
  `selfHash` (SHA-256 over the report's canonical JSON without that
  field), and a `results` array. Each entry additionally carries the full
  Oracle verdict, the wire observation it was judged from (or `null` for
  NOT_APPLICABLE), its duration, and an optional `harnessError` — so
  every count, finding and verdict is independently recomputable from
  the JSON alone.
- A **mutation report** is a run report with `suite: "mutations"` plus
  `mutationSummary`; entry identity is `mutation_id` (several mutants
  share one base fixture).

Overall run status: worst verdict wins; `EXPECTED_UNSUPPORTED` and
`NOT_APPLICABLE` are legitimate outcomes and never fail a run.

## Exit-code contract (all commands)

| Code | Meaning |
| ---: | --- |
| 0 | Success (run PASS; mutations 18/18; compare identical; verify valid; doctor all pass) |
| 1 | Command ran but the outcome failed (failing verdict, missed mutant, differing reports, invalid report, failed doctor check) |
| 2 | Usage error, unreadable input, or a harness failure that prevented the command from running |

A failing verdict is never swallowed into exit 0.

## Tests

```
npm run test:cli   # vitest run src/cli src/report (builds first)
```

35 tests: report pure functions (summaries, status, hash round-trip,
tamper detection, diff, Markdown, file writing), CLI dispatch and exit
codes, doctor checks (stubbed + real through the built CLI), `compare`
/ `verify-report` over synthetic reports, the `mutations` command
end-to-end, and a live `openai-node` subset run (10 real SDK calls).
