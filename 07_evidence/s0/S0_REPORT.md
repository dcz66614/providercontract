# P040 ProviderContract — S0 Report

- **Status:** S0 PASS
- **Generated (UTC):** 2026-12-04T07:28:43.456Z
- **Base commit:** `80fac7afa9353738501e8ab4fe67c4933b92dd52`
- **Schema:** `provider-contract.s0-report/v1`

## Per-adapter capture evidence (3/3 required)

| Adapter | SDK | Model | Request | Parsed back |
|---|---|---|---|---|
| `openai-node` | openai 7.69.0 | `gpt-4o-mini` | POST /v1/chat/completions | `{"answer":"yes"}` |
| `vercel-ai-anthropic` | @ai-sdk/anthropic 4.0.114 | `claude-sonnet-4-5-20250929` | POST /v1/messages | `{"answer":"yes"}` |
| `litellm-zai` | litellm 1.112.1 | `zai/glm-5.3` | POST /chat/completions | `{"answer":"yes"}` |

Each adapter drove its REAL SDK through a PUBLIC config entry point only:
- `openai-node`: OpenAI JS SDK, public `baseURL` (+ injected `fetch`) — `response_format` `json_schema` sent intact.
- `vercel-ai-anthropic`: Vercel AI SDK Anthropic provider, public `baseURL` (+ injected `fetch`) — `generateText` + `Output.object` sent native `output_config.format.type=json_schema`.
- `litellm-zai`: LiteLLM Python `litellm.completion()`, public `api_base` — `response_format` `json_object` sent intact; body `model` is `glm-5.3` (litellm strips the `zai/` provider prefix).

Full captures (method / path / allowlisted headers / body / synthetic response): `captures/<adapter-id>.json`.
Credential headers (`authorization`, `x-api-key`) are recorded by NAME only — their values never appear in any evidence file.

## Network audit — external requests: 0

- In-process Node fetch log: 2 request(s), 0 non-loopback.
- OS-level strace connect audit: 7 connect() calls, non-loopback targets: none.
- Real-vendor hostname hits in machine logs: 0.
- Method: in-process fetch log (Node adapters) + strace connect audit (wrapper, if available).

All three requests went to the loopback-only Mock Provider (`127.0.0.1`, ephemeral port). The only other connects in the strace log are `AF_UNIX /var/run/nscd/socket` name-service lookups (denied, `EPERM`) — not network egress.

## Notes

- None — no adapter failures recorded in this run.

## Known limitations

- S0 proves transport + capture + synthetic-response parsing only. It does NOT prove mode coverage (`json_schema` / `json_object` / `json_tool` per adapter), Oracle verdicts, or mutation detection — those are T003–T008.
- The Vercel call uses `generateText` + `Output.object` (the non-deprecated structured-output entry point in `ai` 7.1.0); `generateObject` is deprecated in this version.
- The LiteLLM runner subprocess runs with a sanitized proxy environment (see `04_source/adapters/litellm-python/s0_runner.py`): the VM's `no_proxy` contains bracketed IPv6 entries (`[::1]`) that httpx 0.29.0 cannot parse, and all `*_PROXY` vars are removed so the runner has no egress route.
- `python3 -m pytest` needs pytest on the host Python: installed system-wide (`/usr/local/lib/python3.12/dist-packages`), but a VM reboot wipes `/usr/local` — after a reboot reinstall with `python3 -m pip install --break-system-packages pytest` (a `--user` copy also persists in `~/.local`, usable with `PYTHONNOUSERSITE=0`).

## Evidence files

- `s0-report.json` — machine-readable S0 verdict + per-adapter observations
- `network-audit.json` — fetch log + strace audit
- `strace-connect.log` — raw `strace -f -e trace=connect` output
- `verify-s0.log` — full verifier stdout
- `captures/openai-node.json`, `captures/vercel-ai-anthropic.json`, `captures/litellm-zai.json`
