# P040 ProviderContract — User Guide

## Install

```bash
unzip source-release.zip
cd p040-providercontract/04_source
npm ci
```

Node 24.x and Python 3.12+ are required. No real API key, no network, no
account is needed — everything runs against a local loopback Mock Provider
with fixed synthetic responses and a sanctioned fake placeholder key.

## CLI (from `04_source/`)

```bash
npm run doctor                    # environment + dependency check (8/8)
npm run contract:run -- --suite core --out artifacts/run.json
npm run contract:mutations        # 18 deterministic mutations, 18/18 expected
npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json
npm run verify:report -- artifacts/run.json
npm run verify:offline            # live run + strace audit: 0 external requests
npm run verify:determinism -- --runs 100
npm run verify:release            # release manifest / SHA256SUMS / SBOM check
```

`contract:run` executes the live 30-fixture suite (28 PASS / 2
NOT_APPLICABLE) and writes a `provider-contract.report/v1` JSON report plus
a Markdown export. A failing verdict returns a non-zero exit code.

## Matrix UI

```bash
npm run build                     # tsc + vite build
npm run dev                       # vite on 127.0.0.1:5173
```

The UI shows the 3×3 adapter×mode matrix with worst-verdict cells, cell
detail (expected/actual, JSON path diff, Header diff, synthetic response,
normalized result/error), a Mutation Lab (offline replay of the frozen
judged 18/18 mutation run), and report import (parse + schema-validate
only) / JSON + Markdown export. `EXPECTED_UNSUPPORTED` and
`NOT_APPLICABLE` are never shown as PASS.

## Tests

```bash
npm test                          # 207/207 (vitest)
npm run test:contract             # 9/9
npm run test:fixtures             # 25/25
npm run test:e2e                  # 12/12 (Playwright, Chromium)
npm run test:cli                  # 38/38 (includes build)
npm run test:normalizer           # 65/65
python3 -m pytest adapters/litellm-python/tests -q   # 19/19
```

## Interpreting results

- `PASS` — wire observation matches the frozen fixture contract.
- `EXPECTED_UNSUPPORTED` — the SDK path is documented as unsupported for
  that fixture (e.g. Vercel `json_object` is NOT_APPLICABLE per D4).
- `NOT_APPLICABLE` — the mode does not apply to the adapter.
- `CONTRACT_VIOLATION` — the SDK silently dropped or changed a required
  field (e.g. LiteLLM `response_format` handling).
- `HARNESS_ERROR` / inconclusive — the observation cannot be judged;
  never reported as success.

Vercel fixtures with intent `strict:true` carry
`droppedIntentFields: ["strict"]` in run reports: the SDK drops the field
and the report says so (ADR-007 / ADR-017). The LiteLLM success payload
omits `response_status` when the SDK exposes none (F-12).
