"""P040 ProviderContract — LiteLLM S0 smoke runner (T002).

Minimal S0-only runner. The full LiteLLM adapter runner is T006's
``runner.py`` (complete since T006); this file proves the public
``api_base`` transport works and is kept separate so T006 owns
``runner.py`` outright.

Protocol (plan §4.4, S0 subset): read ONE JSON line on stdin
``{endpoint, model, api_key, response_format, messages}``, call the real
``litellm.completion()`` public API with ``api_base`` pointed at the local
Mock Provider, and print ONE JSON observation line on stdout.

Hard rules (PROJECT_BOOK.md §6.2, §12):
- loopback only (127.0.0.1 / ::1); never a real provider, never a real key
  (only the fixed fake key from the input);
- no private monkeypatch, no unpublished internal LiteLLM API;
- non-zero exit on harness failure — never swallow an error as success.

Environment handling (plain configuration, set BEFORE importing litellm):
- ``LITELLM_LOCAL_MODEL_COST_MAP=true`` so litellm never attempts its
  remote model-cost-map fetch (T001 finding — otherwise runtime egress);
- proxy variables are removed and ``NO_PROXY``/``no_proxy`` are set to
  loopback-only WITHOUT brackets: httpx 0.29.0 cannot parse bracketed IPv6
  entries such as ``[::1]`` in this VM's ``no_proxy`` and fails every
  ``httpx.Client()`` construction with ``Invalid port: ':1]'``. The
  runner therefore has no egress route at all.
"""

from __future__ import annotations

import json
import os
import sys

# --- environment sanitisation: MUST run before `import litellm` -----------
os.environ["LITELLM_LOCAL_MODEL_COST_MAP"] = "true"
for _var in (
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "http_proxy",
    "https_proxy",
    "ALL_PROXY",
    "all_proxy",
):
    os.environ.pop(_var, None)
os.environ["NO_PROXY"] = "localhost,127.0.0.1,::1"
os.environ["no_proxy"] = "localhost,127.0.0.1,::1"

import importlib.metadata  # noqa: E402

import litellm  # noqa: E402
from urllib.parse import urlparse  # noqa: E402

_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "localhost"})


def litellm_version() -> str:
    # litellm.__version__ does not exist in 1.112.1 (T001 finding).
    return importlib.metadata.version("litellm")


def run(request: dict) -> dict:
    endpoint = str(request["endpoint"])
    # T013/F-07: exact hostname match, not a substring check —
    # "127.0.0.1" in endpoint would also accept 127.0.0.1.evil.com.
    host = urlparse(endpoint).hostname
    if host is None or host.lower() not in _LOOPBACK_HOSTS:
        raise ValueError(f"refusing non-loopback endpoint: {endpoint!r}")
    response = litellm.completion(
        model=str(request["model"]),
        messages=request["messages"],
        api_base=endpoint,
        api_key=str(request["api_key"]),
        response_format=request.get("response_format"),
    )
    choice = response.choices[0]
    return {
        "adapter_id": "litellm-zai",
        "sdk_name": "litellm",
        "sdk_version": litellm_version(),
        "model": str(request["model"]),
        "parsed_content": choice.message.content,
        "finish_reason": choice.finish_reason,
        "error": None,
    }


def main() -> int:
    line = sys.stdin.readline()
    if not line.strip():
        print(
            json.dumps({"error": {"type": "HarnessError", "message": "empty stdin"}}),
            flush=True,
        )
        return 1
    try:
        request = json.loads(line)
    except json.JSONDecodeError as exc:
        print(
            json.dumps(
                {"error": {"type": "HarnessError", "message": f"invalid JSON input: {exc}"}}
            ),
            flush=True,
        )
        return 1
    try:
        observation = run(request)
    except Exception as exc:  # noqa: BLE001 - runner must report, not crash
        print(
            json.dumps(
                {
                    "adapter_id": "litellm-zai",
                    "sdk_name": "litellm",
                    "sdk_version": litellm_version(),
                    "model": str(request.get("model", "")),
                    "parsed_content": None,
                    "finish_reason": None,
                    "error": {"type": type(exc).__name__, "message": str(exc)[:500]},
                }
            ),
            flush=True,
        )
        return 1
    print(json.dumps(observation), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
