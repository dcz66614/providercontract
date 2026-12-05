# P040-T002 — RESULT.md

- **TASK_ID:** P040-T002
- **STATUS:** S0 PASS
- **BASE_COMMIT:** e20471f9a79274ab4760f717291d851766c3473b
- **RESULT_COMMIT:** 777a373 (work commit on main; contains 100% of the T002 work. Handoff paperwork — this file, SHA256SUMS, diff.patch, changed_files.txt — plus a PROGRESS.md hash fix were committed in a second commit on main; see `git log --oneline -3`. RESULT.md cannot contain the hash of the commit that contains it, so RESULT_COMMIT is defined as the work commit.)
- **DATE (UTC):** 2026-12-04 ~06:50–07:30 GMT
- **WORKDIR:** `/home/hatch/workspace/projects/P040-providercontract/`

## CHANGED_FILES (17 in work commit 777a373; see changed_files.txt)

- `04_source/src/mock-provider/mock-provider.ts` — loopback-only (127.0.0.1) Mock Provider; captures method/path/allowlisted headers/body; fixed synthetic OpenAI + Anthropic envelopes; credential header values never stored
- `04_source/src/s0/s0-types.ts` — S0-local types (AdapterObservation, NetworkAudit, S0Report)
- `04_source/src/s0/adapters.ts` — real-SDK smoke calls: OpenAI JS via public `baseURL` (+ injected `fetch`), Vercel Anthropic via public `baseURL` (+ injected `fetch`, `generateText` + `Output.object`)
- `04_source/src/s0/verify-s0.ts` — S0 orchestrator: mock start → 3 adapters → assertions → evidence + in-process network audit
- `04_source/scripts/verify-s0.mjs` — `npm run verify:s0` entry: build + run under `strace -f -e trace=connect` + hostname grep + `S0_REPORT.md` rendering
- `04_source/package.json` — added `"verify:s0": "node scripts/verify-s0.mjs"` (no dependency changes)
- `04_source/adapters/litellm-python/s0_runner.py` — minimal S0 LiteLLM runner (public `api_base`, JSONL in/out; env sanitised before `import litellm`). T006's `runner.py` stub untouched
- `04_source/adapters/litellm-python/tests/test_s0_litellm.py` — 2 pytest tests (capture + harness-error)
- `07_evidence/s0/` — `S0_REPORT.md`, `s0-report.json`, `network-audit.json`, `strace-connect.log`, `verify-s0.log`, `captures/{openai-node,vercel-ai-anthropic,litellm-zai}.json`
- `PROGRESS.md` — T002 line marked done
- `03_tasks/handoffs/P040-T002/` — TASK.md, BASE_COMMIT.txt, commands.txt, stdout.log, stderr.log, exit_codes.txt, decisions.md (+ this RESULT.md, SHA256SUMS, diff.patch, changed_files.txt)

## COMMANDS

See `03_tasks/handoffs/P040-T002/commands.txt` (acceptance run) and
`stdout.log` / `stderr.log`. Final logged run (2026-12-04 ~07:27 GMT):
`npm run verify:s0` then `python3 -m pytest adapters/litellm-python/tests -q`
(both from `04_source/`).

## EXIT_CODES

| Command | Exit |
|---|---|
| `npm run verify:s0` | 0 — S0 PASS, 3/3 adapters captured + parsed |
| `python3 -m pytest adapters/litellm-python/tests -q` | 0 — 2 passed in 13.77s |
| `npm run typecheck` | 0 |

## TEST_COUNTS

- Python S0 tests: **2 passed, 0 failed** (`test_litellm_completion_captured_via_public_api_base`, `test_runner_reports_harness_error_when_endpoint_unreachable`).
- S0 adapter captures: **3/3** — each adapter produced exactly 1 request at the mock, and the real SDK parsed the synthetic payload back (`{"answer":"yes"}`).
- Network audit: **0 external requests** — Node fetch log 2 requests / 0 non-loopback; strace 7 `connect()` calls, 0 non-loopback targets (3× `AF_INET 127.0.0.1:<mock-port>`, 4× `AF_UNIX /var/run/nscd/socket` glibc lookups, denied `EPERM`); real-vendor hostname hits in machine logs: 0.
- Fake-key leakage: the full fake-key string occurs **0 times** in `07_evidence/s0/` (only its 8-char prefix appears in `verify-s0.log`, by design).

## PER-ADAPTER CAPTURE EVIDENCE

| Adapter | SDK | Request captured | Structured-output field on the wire | Parsed back |
|---|---|---|---|---|
| openai-node | openai 7.69.0 | POST /v1/chat/completions | `response_format` `json_schema` (name `answer`, `strict: true`, full schema) | `{"answer":"yes"}` |
| vercel-ai-anthropic | @ai-sdk/anthropic 4.0.114 | POST /v1/messages | `output_config.format.type=json_schema` (native path); `anthropic-version: 2023-06-01`, no `anthropic-beta` header | `{"answer":"yes"}` |
| litellm-zai | litellm 1.112.1 | POST /chat/completions | `response_format` `json_object`; body `model` `glm-5.3` (litellm strips the `zai/` prefix) | `{"answer":"yes"}` |

## EVIDENCE_PATHS

- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/s0/S0_REPORT.md`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/s0/s0-report.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/s0/network-audit.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/s0/strace-connect.log`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/s0/verify-s0.log`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/s0/captures/openai-node.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/s0/captures/vercel-ai-anthropic.json`
- `/home/hatch/workspace/projects/P040-providercontract/07_evidence/s0/captures/litellm-zai.json`
- `/home/hatch/workspace/projects/P040-providercontract/03_tasks/handoffs/P040-T002/` (all 11 files)
- `/home/hatch/workspace/projects/P040-providercontract/PROGRESS.md`

## SHA256

- `04_source/src/mock-provider/mock-provider.ts`: see `03_tasks/handoffs/P040-T002/SHA256SUMS`
- `04_source/src/s0/verify-s0.ts`: see SHA256SUMS
- `04_source/scripts/verify-s0.mjs`: see SHA256SUMS
- `04_source/adapters/litellm-python/s0_runner.py`: `629212f6749697ba70d3d0a4a89ecf3c53a121e46b8de7ee67243ed33a301cc0`
- `07_evidence/s0/s0-report.json`: see SHA256SUMS
- Full per-file hashes: `03_tasks/handoffs/P040-T002/SHA256SUMS` (17 files)

## KNOWN_LIMITATIONS

1. **S0 proves transport + capture + synthetic-response parsing only.** It does NOT prove per-mode coverage (`json_schema` / `json_object` / `json_tool` per adapter), Oracle verdicts, or mutation detection — those are T003–T008.
2. **pytest provisioning is reboot-fragile.** Host `python3` needs pytest for the acceptance command; installed system-wide (`/usr/local/lib/python3.12/dist-packages`), but a VM reboot during this task wiped `/usr/local` and pytest had to be reinstalled (a `--user` copy in `~/.local` survives reboots; `PYTHONNOUSERSITE=1` in this shell hides it). After any VM reboot, re-run `python3 -m pip install --break-system-packages pytest` before the pytest acceptance command.
3. **LiteLLM runner needs a sanitised proxy env on this VM.** The VM's `no_proxy` contains bracketed IPv6 entries (`[::1]`) that httpx 0.29.0 cannot parse — every `httpx.Client()` construction fails with `Invalid port: ':1]'` unless the env is sanitised (see decisions.md D3). Any later Python code that builds an httpx client on this VM must do the same. T006 must carry this forward.
4. **Vercel call uses `generateText` + `Output.object`, not `generateObject`** — `generateObject` is deprecated in `ai` 7.1.0 (see decisions.md D1).
5. **A VM reboot happened mid-task** (~07:19 GMT, uptime 3 min on re-check). It wiped the system-wide pytest install (reinstalled, see #2) but no work was lost — all work files live under the persistent home directory. The reboot also explains the earlier disappearing exec session.
6. **Mock binds an ephemeral port** (port 0 → OS-assigned). Evidence files record the actual port per run; runs are not byte-identical across runs for that reason (ports + timestamps differ). The verdict logic does not depend on a fixed port.
7. **`strace` audit depends on strace being present and able to attach.** The wrapper preflight-checks it and records a downgrade to fetch-log-only audit in `network-audit.json` if unavailable (never silently). On this VM it was available in all runs.

## NEXT_TASK_READY

**Yes — T003 (Canonical Contract + 30 Fixtures) is unblocked: S0 PASS.** Inputs ready: loopback Mock Provider, three proven public-config adapter paths, `verify:s0` gate, evidence layout. Notes for T003–T006: reuse `src/mock-provider/` and `src/s0/adapters.ts` as the transport foundation; the LiteLLM env sanitisation (D3) and the wire facts (D9) in `decisions.md` must be carried into T006; `runner.py` (full T006 runner) is still a stub by design.
