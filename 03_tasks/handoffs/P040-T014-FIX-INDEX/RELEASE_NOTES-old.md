# P040 ProviderContract — Release Notes (freeze `cc1fc95`, 2026-12-04)

## What this is

ProviderContract checks whether three real SDK structured-output paths do
what they claim: `litellm-zai` (LiteLLM 1.112.1 → Z.AI), `vercel-ai-anthropic`
(Vercel AI SDK 7.1.0 + @ai-sdk/anthropic 4.0.114), and `openai-node`
(OpenAI JS SDK 7.69.0), across three modes (`json_schema`, `json_object`,
`json_tool`). Every request goes to a local loopback Mock Provider and
receives a fixed synthetic response; no real model, real API key, or
external network is ever used. An independent Oracle compares each wire
observation against a frozen 30-fixture contract and 18 deterministic
mutations.

## What is in the ZIP (377 files)

- `04_source/` — TypeScript source, CLI, React matrix UI, Python LiteLLM
  runner, scripts, configs, lockfiles (`package-lock.json`,
  `requirements.lock`)
- `05_tests/` — 30 clean fixtures, 18 mutation fixtures, goldens, contract
  and e2e tests
- `06_reviews/` — review index (329 files), review packs, independent
  review report (T012 PASS)
- `07_evidence/` — S0 captures, runtime logs, screenshots (T010 + T011),
  per-task reports and metrics
- `00_control/` / `01_project_book/` / `02_implementation_plan/` /
  `03_tasks/` / `09_references/` — decisions (ADR-001–ADR-020), specs,
  task handoffs, sources

Excluded from the ZIP: `node_modules/`, `dist/`, `dist-web/`,
`04_source/artifacts/`, `test-results/`, `.venv/`, `.git/`.

## Frozen gate results

| Gate | Result |
|---|---|
| lint / typecheck | exit 0 |
| `npm test` | 204/204 |
| `test:contract` / `test:fixtures` / `test:e2e` / `test:cli` / `test:normalizer` | 9/9 / 25/25 / 12/12 / 35/35 / 65/65 |
| pytest (LiteLLM runner) | 19/19 |
| Live run (`contract:run`, 30 clean fixtures) | 30/30 — 28 PASS / 2 NOT_APPLICABLE; runHash `d975d0d5c751265d026cd8efc7adee76233c01326ea49a06afd186d7d2a4b96c` |
| Mutations | 18/18 detected; clean FPR 0/30 |
| Determinism (100 runs) | 100/100 identical; hash `cd482cbf94d30f7306d56ba1ee55f76dfc80c2c864bf219021eac08b82c5da4b` |
| Offline (`verify:offline`) | PASS — 0 external requests, loopback only |
| `doctor` | 8/8 |
| S0 (`verify:s0`) | PASS 3/3 |
| `verify:release` | exit 0 |
| Clean-room (`npm ci` from the frozen tree) | PASS — `verify:release` exit 0, full `npm test` 204/204 |
| Privacy scan (T014 tightened rule) | PASS — 0 fake-key literals, 0 real-credential hits (84 files) |

## Review history

- T012 independent review (commit `757eb04`): FINAL_VERDICT PASS —
  0 P0 / 0 P1, P2×4, P3×8.
- T013 fix + re-review (work commit `9c188f2`): FINAL_VERDICT PASS —
  all 11 fixable findings CLOSED (F-03 release artifacts deferred to
  T014 by design); runHash and determinism hash unchanged by the fixes.
- T014 (this release): freeze commit `cc1fc95`; F-03 closed by the
  manifest / SHA256SUMS / SBOM in this folder; privacy-scan rule
  tightened (a key prefix flags only with ≥8 chars of key-like material
  after it — the 2 bare prefix-name mentions in T011 prose no longer
  flag; a synthetic real-looking key still flags).

## Known limitations (carried, not fixed)

- Windows NOT_TESTED — all verification ran on Linux (Node 24.22.1,
  Python 3.12.3).
- Vercel `strict:true` is silently dropped by the SDK; reports record it
  as `droppedIntentFields: ["strict"]` rather than enforcing it
  (ADR-007 / ADR-017).
- LiteLLM runner omits `response_status` on success when the pinned SDK
  exposes no HTTP status (F-12); the Node driver takes the status from
  its own mock capture instead.
- T012 limitation L-2 carries: fixture/golden programmatic validation and
  opening of PNG/DOCX evidence were not part of the independent review;
  the clean-room `npm ci` check T012 lacked was performed at T014 and
  passed (see HOW_TO_REPRODUCE.md).
