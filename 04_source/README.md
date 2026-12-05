# P040 ProviderContract — source

Offline cross-provider structured-output contract testing.
SPEC 1.0.0 FROZEN (see `../01_project_book/PROJECT_BOOK.md`).

## Rules (frozen)

- No real model, no real API key, no real egress. Every provider request
  goes to a loopback Mock Provider (`127.0.0.1` / `::1`) only.
- All fixtures, responses and errors are synthetic.
- Adapters must use the real SDKs' public call paths — no private
  monkeypatch, no unpublished internal API.
- MIT licence, £0 / $0 budget, zero real humans.

## Layout (plan §3)

- `src/` — TypeScript core, adapters, mock provider, oracle, report, CLI, UI
  (built in T002–T010; T001 only ships the skeleton `src/index.ts`).
- `adapters/litellm-python/` — isolated Python runner for the LiteLLM
  Z.AI adapter (JSONL subprocess). Implemented in T006; T001 only pins
  the LiteLLM version and the lock file.

## Commands

```bash
npm ci
npm run typecheck
npm run build
npm test            # vitest (suites land from T003)
```

### CLI (T009) — `provider-contract`

```bash
npm run doctor
npm run contract:run -- --suite core --out artifacts/run.json
npm run contract:mutations -- --out artifacts/mutations.json
npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json
npm run verify:report -- artifacts/run.json
npm run test:cli
```

- `doctor` — checks Node ≥ 24, npm, python3 ≥ 3.12, the LiteLLM venv
  (importable), both lock files, and a loopback port bind. Exit 0 only
  when every check passes.
- `run` — executes the **live** core suite: the 30 clean fixtures
  through the real adapters against the loopback Mock Provider, judged
  by the T008 Oracle. Writes `<out>.json` (`provider-contract.report/v1`)
  plus a `<out>.md` sibling. `--adapter <id>` limits the run to one
  adapter (for testing). Exit 0 only when the run status is PASS.
- `mutations` — the 18 known mutations over the frozen mutation
  fixtures (T008 runner) plus a report pair. Exit 0 only on 18/18
  detected with clean FPR ≤ 1/30. Also regenerates the T008 evidence
  files (`07_evidence/t008/`).
- `compare` — structural diff of two run reports (verdicts, finding
  codes, fixture set; run metadata ignored). Exit 0 when identical,
  1 when they differ, 2 on usage/input errors.
- `verify-report` — validates a report's structure, summary counts,
  overall status, determinism hash and self-hash, recomputed from the
  JSON alone. Exit 0 when valid, 1 when invalid.

A failing verdict is never swallowed into exit 0. Full command docs:
`../07_evidence/t009/CLI.md`. Implementation: `src/cli/`, `src/report/`.

Python runner:

```bash
python3 -m venv adapters/litellm-python/.venv
. adapters/litellm-python/.venv/bin/activate
python -m pip install -r adapters/litellm-python/requirements.lock
```

## Locked versions

See `00_control/ENVIRONMENT.md` and the lock files
(`package-lock.json`, `adapters/litellm-python/requirements.lock`).
