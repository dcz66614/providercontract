"""P040 ProviderContract — S0 LiteLLM adapter tests (T002).

Proves the real ``litellm.completion()`` public API can send a minimal
request via public ``api_base`` to a loopback-only Mock Provider, be
captured, and parse back a synthetic response — with zero real egress.

The tests run under the HOST ``python3`` (which has pytest but no litellm)
and drive the venv's Python (which has litellm 1.112.1) only as a
subprocess running ``s0_runner.py``. No test in this module imports litellm.

Fake key only: ``sk-fake-s0-providercontract``. No real model, no real key.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ADAPTER_DIR = Path(__file__).resolve().parent.parent
VENV_PYTHON = ADAPTER_DIR / ".venv" / "bin" / "python"
S0_RUNNER = ADAPTER_DIR / "s0_runner.py"

FAKE_API_KEY = "sk-fake-s0-providercontract"
MODEL = "zai/glm-5.3"
SYNTHETIC_CONTENT = '{"answer":"yes"}'

SYNTHETIC_OPENAI_RESPONSE = {
    "id": "chatcmpl-s0-test",
    "object": "chat.completion",
    "created": 1700000000,
    "model": "glm-5.3",
    "choices": [
        {
            "index": 0,
            "message": {"role": "assistant", "content": SYNTHETIC_CONTENT},
            "finish_reason": "stop",
        }
    ],
    "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
}


def sanitized_env() -> dict:
    """Runner env: no proxy route out, loopback-only no_proxy (unbracketed).

    Mirrors s0_runner.py's own sanitisation. The VM's no_proxy contains
    bracketed IPv6 entries (``[::1]``) that httpx 0.29.0 cannot parse
    (``Invalid port: ':1]'`` on every Client() construction), so the
    subprocess must not inherit it.
    """
    env = dict(os.environ)
    for var in (
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "http_proxy",
        "https_proxy",
        "ALL_PROXY",
        "all_proxy",
    ):
        env.pop(var, None)
    env["NO_PROXY"] = "localhost,127.0.0.1,::1"
    env["no_proxy"] = "localhost,127.0.0.1,::1"
    env["LITELLM_LOCAL_MODEL_COST_MAP"] = "true"
    return env


class MockHandler(BaseHTTPRequestHandler):
    """Loopback-only mock: records requests, returns a fixed synthetic body."""

    captures: list = []
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):  # silence stdlib request logging
        pass

    def do_POST(self):  # noqa: N802 - stdlib handler name
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        try:
            body = json.loads(raw.decode("utf-8")) if raw else None
        except json.JSONDecodeError:
            body = {"__raw": raw.decode("utf-8", "replace")[:1000]}
        # Allowlist only: credential headers are never persisted (names only).
        allowlisted = {"content-type", "accept"}
        headers = {}
        other_names = []
        for name, value in self.headers.items():
            if name.lower() in allowlisted:
                headers[name.lower()] = value
            else:
                other_names.append(name.lower())
        MockHandler.captures.append(
            {
                "method": self.command,
                "path": self.path,
                "headers": headers,
                "other_header_names": sorted(other_names),
                "body": body,
            }
        )
        payload = json.dumps(SYNTHETIC_OPENAI_RESPONSE).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


@pytest.fixture()
def mock_provider():
    MockHandler.captures = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()


def run_s0_runner(request: dict) -> subprocess.CompletedProcess:
    assert VENV_PYTHON.exists(), (
        f"venv python missing at {VENV_PYTHON} — rebuild per "
        "00_control/ENVIRONMENT.md §2.2 (python3 -m venv .venv + pip install "
        "-r requirements.lock)"
    )
    assert S0_RUNNER.exists(), f"S0 runner missing at {S0_RUNNER}"
    return subprocess.run(
        [str(VENV_PYTHON), str(S0_RUNNER)],
        input=json.dumps(request) + "\n",
        capture_output=True,
        text=True,
        timeout=180,
        env=sanitized_env(),
        check=False,
    )


def test_litellm_completion_captured_via_public_api_base(mock_provider):
    """Real litellm.completion() -> loopback mock -> synthetic response parsed."""
    proc = run_s0_runner(
        {
            "endpoint": mock_provider,
            "model": MODEL,
            "api_key": FAKE_API_KEY,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": "Answer with JSON."}],
        }
    )
    assert proc.returncode == 0, f"s0_runner failed: {proc.stderr[:500]}"
    assert len(MockHandler.captures) == 1, f"expected 1 capture, got {len(MockHandler.captures)}"
    capture = MockHandler.captures[0]
    assert capture["method"] == "POST"
    assert capture["path"] == "/chat/completions"
    body = capture["body"]
    assert isinstance(body, dict)
    assert body["model"] == "glm-5.3"  # litellm strips the zai/ provider prefix
    assert body["response_format"] == {"type": "json_object"}
    assert body["messages"] == [{"role": "user", "content": "Answer with JSON."}]
    # Credential headers must have been sent (proves the request is real)
    # but their VALUES must never be persisted by the capture.
    assert "authorization" in capture["other_header_names"]
    assert FAKE_API_KEY not in json.dumps(capture)

    observation = json.loads(proc.stdout.strip().splitlines()[-1])
    assert observation["adapter_id"] == "litellm-zai"
    assert observation["sdk_version"] == "1.112.1"  # T001 locked version
    assert observation["error"] is None
    assert observation["parsed_content"] == SYNTHETIC_CONTENT
    assert observation["finish_reason"] == "stop"
    # No credential may leak into the runner's stdout observation.
    assert FAKE_API_KEY not in proc.stdout


def test_runner_reports_harness_error_when_endpoint_unreachable():
    """A dead endpoint must surface as a structured error + non-zero exit."""
    proc = run_s0_runner(
        {
            "endpoint": "http://127.0.0.1:1",
            "model": MODEL,
            "api_key": FAKE_API_KEY,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": "Answer with JSON."}],
        }
    )
    assert proc.returncode != 0
    observation = json.loads(proc.stdout.strip().splitlines()[-1])
    assert observation["error"] is not None
    assert observation["parsed_content"] is None
    assert FAKE_API_KEY not in proc.stdout


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
