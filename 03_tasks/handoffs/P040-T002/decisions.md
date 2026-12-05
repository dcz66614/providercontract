# P040-T002 — decisions.md

## D1. Vercel structured path: `generateText` + `Output.object`, not `generateObject`
- `ai` 7.1.0 marks `generateObject` deprecated (`AISDK_DEP_GENERATE_OBJECT`:
  "Use generateText with an output setting instead"). The S0 Vercel call
  therefore uses `generateText({ output: Output.object({ schema:
  jsonSchema(...) }) })` — the non-deprecated structured-output entry
  point. It sends native `output_config.format.type=json_schema` on
  `POST /v1/messages` and parses the synthetic text response back to
  `{"answer":"yes"}`. Using the deprecated API would have baked a warning
  into every S0 run and into T005's foundation.

## D2. Anthropic `baseURL` must carry the `/v1` prefix
- `createAnthropic({ baseURL })` appends only `/messages`, so passing the
  bare mock origin produced `POST /messages`. Passing
  `` `${baseUrl}/v1` `` reproduces the real endpoint shape
  (`POST /v1/messages`). This was caught by the verifier's own strict
  assertion (exactly 1 capture at the expected path) on the first run —
  the SDK call itself had succeeded; the expectation was wrong, not the
  adapter. Fixed the expectation, not the SDK call. No STOP triggered:
  the adapter was capturable via public config throughout.

## D3. LiteLLM runner env sanitisation (proxy vars + bracketed IPv6 no_proxy)
- First LiteLLM probe failed before any HTTP request:
  `ZaiException - Invalid port: ':1]'`, raised in `httpx._urlparse`
  while litellm built its sync `httpx.Client`. Bisected to this VM's
  `no_proxy`/`NO_PROXY`, which contains bracketed IPv6 entries (`[::1]`,
  `[fd8b:4f84:7d32:99::1]`): httpx 0.29.0 cannot parse a bracketed IPv6
  no_proxy entry (`[::1]` alone reproduces it; unbracketed `::1` works).
- Fix is environment configuration only (the documented way httpx/litellm
  pick up proxies), applied in `s0_runner.py` before `import litellm` and
  mirrored in the `verify-s0.ts` subprocess env and the pytest helper:
  remove all `*_PROXY` vars, set `NO_PROXY`/`no_proxy` to
  `localhost,127.0.0.1,::1` (unbracketed), set
  `LITELLM_LOCAL_MODEL_COST_MAP=true`. The runner then has no egress route
  at all. This is NOT a monkeypatch and does not touch litellm/httpx code.
- Consequence for later tasks: ANY Python code on this VM that constructs
  `httpx.Client()` inherits the broken `no_proxy` unless it sanitises the
  env the same way. T006 must carry this forward.

## D4. S0 LiteLLM runner is a separate file (`s0_runner.py`), not `runner.py`
- `runner.py` is T006-owned (full adapter runner, plan §4.4). T002 proves
  only the public-`api_base` transport, so it ships a minimal separate
  `s0_runner.py` with the same JSONL shape and leaves `runner.py` as the
  T001 stub. T006 may absorb `s0_runner.py`'s env handling into `runner.py`
  or keep it as the smoke path — its call.

## D5. Network audit is two-layer: fetch log + strace connect log
- In-process: both Node adapters run through an injected logging `fetch`,
  so every Node-side request URL is recorded; the audit asserts 0
  non-loopback URLs.
- OS-level: `scripts/verify-s0.mjs` runs the verifier under
  `strace -f -e trace=connect` (preflight-checked) and parses every
  `connect()` for non-loopback `AF_INET`/`AF_INET6` targets — this covers
  the Python runner's httpx connections too, which the fetch log cannot
  see. If strace is unavailable the wrapper falls back to the fetch log
  only and records the downgrade in `network-audit.json` (never silently).
- The wrapper also greps the machine logs for real-vendor hostnames
  (`api.openai.com`, `api.anthropic.com`, `api.z.ai`,
  `raw.githubusercontent.com`): 0 hits. The only non-`127.0.0.1` connects
  in the strace log are `AF_UNIX /var/run/nscd/socket` glibc lookups
  (denied, `EPERM`) — not network egress.

## D6. Header allowlist: values for 4 headers, names only for the rest
- Persisted with values: `content-type`, `accept`, `anthropic-version`,
  `anthropic-beta`. Every other header (including `authorization` and
  `x-api-key`, which the real SDKs do send with the fake key) is recorded
  by NAME only. Verified: the full fake-key string occurs 0 times in
  `07_evidence/s0/` (only its 8-char prefix appears in `verify-s0.log`,
  by design).

## D7. pytest provisioning for the host `python3`
- Host `python3` had no pytest and `PYTHONNOUSERSITE=1` disables the user
  site, so `--user` installs are invisible to it. Installed pytest 9.2.0
  system-wide (`python3 -m pip install --break-system-packages pytest`,
  lands in `/usr/local/lib/python3.12/dist-packages`).
- A VM reboot during this task wiped `/usr/local` (uptime was 3 min on
  re-check) and pytest had to be reinstalled; the `--user` copy in
  `~/.local` survived the reboot. Known limitation recorded in
  `S0_REPORT.md`: after any VM reboot, re-run the install command before
  the pytest acceptance command. The Python tests themselves never import
  litellm in the host process — they drive the venv's Python as a
  subprocess — so only pytest needs to exist on the host.

## D8. `npm run verify:s0` builds first, then verifies
- `scripts/verify-s0.mjs` runs `npm run build` (tsc) and then the compiled
  `dist/s0/verify-s0.js`. `dist/` is git-ignored, so the committed
  deliverable is source + script; the build step is part of the command.
  The wrapper patches `s0-report.json`'s embedded audit copy as well as
  `network-audit.json` so the two never disagree about the strace result,
  and renders `S0_REPORT.md` from the final JSON.

## D9. Observed wire facts (for T004–T006, not S0 verdicts)
- OpenAI JS SDK: `POST /v1/chat/completions`, `response_format`
  `json_schema` (name `answer`, `strict: true`, full schema) sent intact.
- Vercel Anthropic: `POST /v1/messages`, `output_config.format.type`
  `json_schema` sent; `anthropic-version: 2023-06-01` present, NO
  `anthropic-beta` header on this native-output path in 4.0.114.
- LiteLLM zai: `POST /chat/completions` (no `/v1` prefix — litellm
  appends `/chat/completions` to `api_base` as given), body `model`
  `glm-5.3` (litellm strips the `zai/` provider prefix),
  `response_format` `json_object` sent intact.
