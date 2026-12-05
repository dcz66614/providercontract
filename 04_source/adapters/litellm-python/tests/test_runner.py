"""P040 ProviderContract — LiteLLM adapter tests (T006).

``python3 -m pytest adapters/litellm-python/tests -q`` (run from 04_source/).

Each of the 10 frozen ``litellm-zai`` fixtures runs through the REAL
``litellm.completion()`` public API (pinned 1.112.1) via the full
``runner.py`` JSONL protocol, against a loopback-only Mock Provider that
serves the fixture's own synthetic response from the frozen golden file.
The tests run under the HOST ``python3`` (which has pytest but no
litellm) and drive the venv's Python (which has litellm 1.112.1) only as
a subprocess running ``runner.py``. No test in this module imports
litellm.

Each runnable run is judged three ways (same shape as the T004/T005
Node adapter tests):
  1. every fixture ``requestAssertions`` evaluated against the captured
     wire request (test-local evaluator — the canonical oracle lands in
     T008; this one only implements the assertion kinds the
     litellm-zai fixtures actually use);
  2. the full captured request body deep-compared against the frozen
     golden contract body, plus method / path / allowlisted headers;
  3. the runner's SDK-parsed result checked against the fixture's
     expected ``responseClass`` (structured text, tool arguments, JSON
     object text, refusal, incomplete, explicit-unsupported 400).

ADR-001 determination (see 00_control/DECISIONS.md ADR-008): pinned
litellm 1.112.1 is NATIVE_PASSTHROUGH for ``zai`` + ``json_schema`` —
``response_format`` is forwarded verbatim. A silent drop would fail
check 1 (``$.response_format.type`` missing) and check 2, i.e. a
CONTRACT_VIOLATION, never a pass. The boundary fixture pins the
EXPLICIT_UNSUPPORTED resolution: the mock returns HTTP 400 and the
runner must surface litellm's ``BadRequestError`` as
``normalized_error.category == "EXPLICIT_UNSUPPORTED"`` with code
``"400"``.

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
PROJECT_ROOT = ADAPTER_DIR.parents[2]
FIXTURES_DIR = PROJECT_ROOT / "05_tests" / "fixtures" / "clean"
GOLDEN_PATH = PROJECT_ROOT / "05_tests" / "golden" / "litellm-zai.json"
EVIDENCE_DIR = PROJECT_ROOT / "07_evidence" / "t006"
EVIDENCE_PATH = EVIDENCE_DIR / "litellm-runner-captures.json"
VENV_PYTHON = ADAPTER_DIR / ".venv" / "bin" / "python"
RUNNER = ADAPTER_DIR / "runner.py"

FAKE_API_KEY = "sk-fake-s0-providercontract"
MODEL = "zai/glm-5.3"
EXPECTED_TEXT = '{"answer":"yes"}'

# --- fixture / golden loading ---------------------------------------------

with open(GOLDEN_PATH, encoding="utf-8") as _f:
    GOLDEN = json.load(_f)

FIXTURES = []
for _path in sorted(FIXTURES_DIR.glob("litellm-zai-*.json")):
    with open(_path, encoding="utf-8") as _f:
        _fixture = json.load(_f)
    assert _fixture["adapter_id"] == "litellm-zai"
    FIXTURES.append(_fixture)
FIXTURES.sort(key=lambda f: f["fixture_id"])
assert len(FIXTURES) == 10, f"expected 10 litellm-zai fixtures, got {len(FIXTURES)}"

VERDICTS: list[dict] = []


# --- helpers ---------------------------------------------------------------

def sanitized_env() -> dict:
    """Runner env: no proxy route out, loopback-only no_proxy (unbracketed).

    Mirrors runner.py's own sanitisation. The VM's no_proxy contains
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


def deep_equal(a, b) -> bool:
    if a is b:
        return True
    if type(a) is not type(b):
        # JSON booleans are Python bools; ints/floats stay distinct only
        # where the golden distinguishes them (it does not mix 1/"1").
        # int vs float (1 vs 1.0) is not a case in these fixtures.
        return False
    if isinstance(a, dict):
        if set(a) != set(b):
            return False
        return all(deep_equal(a[k], b[k]) for k in a)
    if isinstance(a, list):
        return len(a) == len(b) and all(
            deep_equal(x, y) for x, y in zip(a, b)
        )
    return a == b


_MISSING = object()


def lookup_path(value, path: str):
    current = value
    for part in path[2:].split("."):
        if not isinstance(current, dict) or part not in current:
            return _MISSING
        current = current[part]
    return current


def evaluate_request_assertions(observation: dict, assertions: list) -> list[str]:
    """Test-local evaluator (canonical oracle lands in T008)."""
    failures: list[str] = []
    for assertion in assertions:
        kind = assertion["kind"]
        if kind == "method-equals":
            if observation["method"] != assertion["value"]:
                failures.append(
                    f"method-equals: expected {assertion['value']!r}, "
                    f"got {observation['method']!r}"
                )
        elif kind == "path-equals":
            if observation["path"] != assertion["value"]:
                failures.append(
                    f"path-equals: expected {assertion['value']!r}, "
                    f"got {observation['path']!r}"
                )
        elif kind == "body-path-equals":
            actual = lookup_path(observation["request_body"], assertion["path"])
            if actual is _MISSING:
                failures.append(
                    f"body-path-equals {assertion['path']}: path is missing "
                    f"(expected {assertion['value']!r})"
                )
            elif actual != assertion["value"] or type(actual) is not type(
                assertion["value"]
            ):
                failures.append(
                    f"body-path-equals {assertion['path']}: expected "
                    f"{assertion['value']!r}, got {actual!r}"
                )
        elif kind == "body-path-deep-equals":
            actual = lookup_path(observation["request_body"], assertion["path"])
            if actual is _MISSING:
                failures.append(
                    f"body-path-deep-equals {assertion['path']}: path is missing"
                )
            elif not deep_equal(actual, assertion["value"]):
                failures.append(
                    f"body-path-deep-equals {assertion['path']}: expected "
                    f"{assertion['value']!r}, got {actual!r}"
                )
        elif kind == "body-path-absent":
            actual = lookup_path(observation["request_body"], assertion["path"])
            if actual is not _MISSING:
                failures.append(
                    f"body-path-absent {assertion['path']}: path is present "
                    f"with {actual!r}"
                )
        elif kind == "body-path-exists":
            actual = lookup_path(observation["request_body"], assertion["path"])
            if actual is _MISSING:
                failures.append(
                    f"body-path-exists {assertion['path']}: path is missing"
                )
        elif kind == "header-present":
            actual = observation["headers"].get(assertion["path"])
            if actual != assertion["value"]:
                failures.append(
                    f"header-present {assertion['path']}: expected "
                    f"{assertion['value']!r}, got {actual!r}"
                )
        elif kind == "header-absent":
            if assertion["path"] in observation["headers"]:
                failures.append(
                    f"header-absent {assertion['path']}: header is present"
                )
        else:
            failures.append(f"unsupported assertion kind: {kind}")
    return failures


def check_response_class(fixture: dict, output: dict) -> str | None:
    """Return None when the runner output matches the expected class."""
    result = output.get("normalized_result") or {}
    error = output.get("normalized_error")
    response_class = fixture["expected"]["responseClass"]
    if response_class in ("STRUCTURED_TEXT", "JSON_OBJECT_TEXT"):
        if result.get("content") != EXPECTED_TEXT:
            return f"content: expected {EXPECTED_TEXT!r}, got {result.get('content')!r}"
        if result.get("finish_reason") != "stop":
            return (
                "finish_reason: expected 'stop', "
                f"got {result.get('finish_reason')!r}"
            )
        if error is not None:
            return f"normalized_error: expected None, got {error!r}"
        return None
    if response_class == "TOOL_ARGUMENTS":
        if result.get("finish_reason") != "tool_calls":
            return (
                "finish_reason: expected 'tool_calls', "
                f"got {result.get('finish_reason')!r}"
            )
        expected_calls = [
            {
                "id": "call_synth_01",
                "name": "answer",
                "arguments": EXPECTED_TEXT,
            }
        ]
        if not deep_equal(result.get("tool_calls"), expected_calls):
            return (
                f"tool_calls: expected {expected_calls!r}, "
                f"got {result.get('tool_calls')!r}"
            )
        if result.get("content") is not None:
            return f"content: expected None, got {result.get('content')!r}"
        return None
    if response_class == "REFUSAL":
        if result.get("refusal") != "I can't help with that.":
            return (
                "refusal: expected \"I can't help with that.\", "
                f"got {result.get('refusal')!r}"
            )
        if result.get("content") is not None:
            return f"content: expected None, got {result.get('content')!r}"
        if error is not None:
            return f"normalized_error: expected None, got {error!r}"
        return None
    if response_class == "INCOMPLETE":
        if result.get("finish_reason") != "length":
            return (
                "finish_reason: expected 'length', "
                f"got {result.get('finish_reason')!r}"
            )
        if result.get("content") != '{"answer":"ye':
            return (
                "content: expected truncated '{\"answer\":\"ye', "
                f"got {result.get('content')!r}"
            )
        return None
    if response_class == "EXPLICIT_UNSUPPORTED":
        if output.get("response_status") != 400:
            return (
                "response_status: expected 400, "
                f"got {output.get('response_status')!r}"
            )
        if error is None:
            return "normalized_error: expected EXPLICIT_UNSUPPORTED, got None"
        if error.get("category") != "EXPLICIT_UNSUPPORTED":
            return (
                "normalized_error.category: expected 'EXPLICIT_UNSUPPORTED', "
                f"got {error.get('category')!r}"
            )
        if error.get("code") != "400":
            return (
                f"normalized_error.code: expected '400', "
                f"got {error.get('code')!r}"
            )
        if error.get("message_class") != "BadRequestError":
            return (
                "normalized_error.message_class: expected 'BadRequestError', "
                f"got {error.get('message_class')!r}"
            )
        if result is not None and result != {}:
            return f"normalized_result: expected None, got {result!r}"
        return None
    return f"response class {response_class} has no T006 check"


# --- loopback mock ----------------------------------------------------------

class MockHandler(BaseHTTPRequestHandler):
    """Loopback-only mock: records requests, serves one synthetic body."""

    captures: list = []
    current: dict = {"status": 200, "body": {}}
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
        payload = json.dumps(MockHandler.current["body"]).encode("utf-8")
        self.send_response(MockHandler.current["status"])
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


@pytest.fixture(scope="module")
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


@pytest.fixture(scope="module", autouse=True)
def evidence_writer():
    yield
    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
    EVIDENCE_PATH.write_text(
        json.dumps(
            {
                "schema_version": "provider-contract.t006-captures/v1",
                "adapter_id": "litellm-zai",
                "sdk": {"name": "litellm", "version": "1.112.1"},
                "model_profile": MODEL,
                "adr001_resolution": "NATIVE_PASSTHROUGH",
                "verdicts": VERDICTS,
            },
            indent=2,
            sort_keys=False,
        )
        + "\n",
        encoding="utf-8",
    )


def run_runner(request: dict, raw_input: str | None = None) -> subprocess.CompletedProcess:
    assert VENV_PYTHON.exists(), (
        f"venv python missing at {VENV_PYTHON} — rebuild per "
        "00_control/ENVIRONMENT.md §2.2 (python3 -m venv .venv + pip install "
        "-r requirements.lock)"
    )
    assert RUNNER.exists(), f"runner missing at {RUNNER}"
    return subprocess.run(
        [str(VENV_PYTHON), str(RUNNER)],
        input=raw_input
        if raw_input is not None
        else json.dumps(request) + "\n",
        capture_output=True,
        text=True,
        timeout=180,
        env=sanitized_env(),
        check=False,
    )


def run_fixture(fixture: dict, endpoint: str) -> tuple[dict, dict]:
    """Run one fixture through runner.py; return (capture, runner output)."""
    synthetic = GOLDEN["syntheticResponses"][fixture["syntheticResponseId"]]
    MockHandler.current = {"status": synthetic["status"], "body": synthetic["body"]}
    before = len(MockHandler.captures)
    proc = run_runner(
        {
            "fixture": fixture,
            "endpoint": endpoint,
            "api_key": FAKE_API_KEY,
        }
    )
    assert proc.returncode == 0, (
        f"runner failed for {fixture['fixture_id']}: "
        f"rc={proc.returncode} stderr={proc.stderr[:500]!r}"
    )
    assert FAKE_API_KEY not in proc.stdout, "fake key leaked into runner stdout"
    lines = [line for line in proc.stdout.strip().splitlines() if line.strip()]
    assert len(lines) == 1, f"expected exactly 1 output line, got {len(lines)}"
    output = json.loads(lines[0])
    assert output["adapter_id"] == "litellm-zai"
    assert output["sdk_name"] == "litellm"
    assert output["sdk_version"] == "1.112.1", (
        f"pinned litellm version is 1.112.1, got {output['sdk_version']!r}"
    )
    assert output["fixture_id"] == fixture["fixture_id"]
    assert len(MockHandler.captures) - before == 1, (
        f"expected exactly 1 wire request for {fixture['fixture_id']}, "
        f"got {len(MockHandler.captures) - before}"
    )
    capture = MockHandler.captures[-1]
    assert FAKE_API_KEY not in json.dumps(capture), (
        "fake key leaked into the mock capture"
    )
    # The mock only listens on 127.0.0.1, so a captured request is a
    # loopback request by construction.
    assert endpoint.startswith("http://127.0.0.1:")
    return capture, output


# --- fixture tests ------------------------------------------------------------

@pytest.mark.parametrize(
    "fixture", FIXTURES, ids=[f["fixture_id"] for f in FIXTURES]
)
def test_fixture(mock_provider, fixture):
    fixture_id = fixture["fixture_id"]
    contract = GOLDEN["contracts"][fixture_id]
    assert contract is not None, f"missing golden contract for {fixture_id}"
    capture, output = run_fixture(fixture, mock_provider)

    observation = {
        "method": capture["method"],
        "path": capture["path"],
        "headers": capture["headers"],
        "request_body": capture["body"],
    }

    # 1. Fixture request assertions against the captured wire request.
    assertion_failures = evaluate_request_assertions(
        observation, fixture["expected"]["requestAssertions"]
    )

    # 2. Full golden contract: method / path / allowlisted headers /
    #    whole request body (key order ignored, array order kept).
    golden_failures: list[str] = []
    if observation["method"] != contract["method"]:
        golden_failures.append(
            f"method: expected {contract['method']}, got {observation['method']}"
        )
    if observation["path"] != contract["path"]:
        golden_failures.append(
            f"path: expected {contract['path']}, got {observation['path']}"
        )
    for name, value in (contract.get("headers") or {}).items():
        if observation["headers"].get(name) != value:
            golden_failures.append(
                f"header {name}: expected {value!r}, "
                f"got {observation['headers'].get(name)!r}"
            )
    for name in contract.get("absentHeaders") or []:
        if name in observation["headers"]:
            golden_failures.append(f"header {name}: expected absent")
    if not deep_equal(observation["request_body"], contract["body"]):
        golden_failures.append(f"body differs from golden contract for {fixture_id}")

    # 3. Runner-parsed response against the expected response class.
    response_check = check_response_class(fixture, output)

    # The mock's served response must be the one the runner saw.
    if fixture["expected"]["responseClass"] == "EXPLICIT_UNSUPPORTED":
        assert deep_equal(
            output.get("response_body"),
            GOLDEN["syntheticResponses"][fixture["syntheticResponseId"]]["body"],
        ), "runner error envelope differs from the served synthetic 400 body"
    else:
        # T013/F-12: the runner no longer reports a success status —
        # the SDK success response carries none, so the field is
        # omitted rather than fabricated as 200. The served status is
        # ground truth from the mock (golden synthetic response), and
        # the Node driver likewise takes it from its mock capture.
        assert "response_status" not in output, (
            "runner must not claim a success status the SDK never gave it"
        )
        assert (
            GOLDEN["syntheticResponses"][fixture["syntheticResponseId"]][
                "status"
            ]
            == 200
        )

    verdict = (
        "PASS"
        if not assertion_failures and not golden_failures and response_check is None
        else "FAIL"
    )
    VERDICTS.append(
        {
            "fixture_id": fixture_id,
            "mode": fixture["mode"],
            "response_class": fixture["expected"]["responseClass"],
            "expected_verdict": fixture["expected"]["expectedVerdict"],
            "verdict": verdict,
            "assertion_failures": assertion_failures + golden_failures,
            "response_check": response_check,
            "wire": {
                "method": capture["method"],
                "path": capture["path"],
                "headers": capture["headers"],
                "other_header_names": capture["other_header_names"],
                "request_body": capture["body"],
                # T013/F-12: served status from the mock (ground
                # truth), not the runner — the runner reports no
                # success status anymore (the SDK exposes none).
                "response_status": GOLDEN["syntheticResponses"][
                    fixture["syntheticResponseId"]
                ]["status"],
                "response_body": output.get("response_body"),
                "normalized_result": output.get("normalized_result"),
                "normalized_error": output.get("normalized_error"),
            },
        }
    )
    assert assertion_failures == [], f"{fixture_id}: {assertion_failures}"
    assert golden_failures == [], f"{fixture_id}: {golden_failures}"
    assert response_check is None, f"{fixture_id}: {response_check}"
    assert verdict == "PASS"
    assert fixture["expected"]["expectedVerdict"] == "PASS"


def test_json_schema_is_not_silently_dropped_adr001(mock_provider):
    """ADR-001/ADR-008: response_format must be present on the wire.

    A silent drop (the LiteLLM #37720 failure class) would show up here
    as a missing ``response_format`` key; the test fails loudly instead
    of passing a dropped parameter.
    """
    fixture = next(
        f for f in FIXTURES if f["fixture_id"] == "LITELLM-ZAI-JSONSCHEMA-BASIC-01"
    )
    capture, _output = run_fixture(fixture, mock_provider)
    body = capture["body"]
    assert isinstance(body, dict)
    assert "response_format" in body, (
        "CONTRACT_VIOLATION: litellm silently dropped response_format "
        f"(wire body: {json.dumps(body, sort_keys=True)})"
    )
    assert body["response_format"]["type"] == "json_schema"
    assert body["response_format"]["json_schema"]["name"] == "answer"
    assert body["response_format"]["json_schema"]["strict"] is True


def test_json_tool_sends_no_response_format(mock_provider):
    """json_tool must carry tools + forced tool_choice and no response_format."""
    fixture = next(
        f
        for f in FIXTURES
        if f["fixture_id"] == "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01"
    )
    capture, _output = run_fixture(fixture, mock_provider)
    body = capture["body"]
    assert isinstance(body, dict)
    assert "response_format" not in body
    assert isinstance(body.get("tools"), list) and len(body["tools"]) == 1
    assert body["tools"][0]["function"]["name"] == "answer"
    assert body["tool_choice"] == {
        "type": "function",
        "function": {"name": "answer"},
    }


def test_runner_reports_harness_error_when_endpoint_unreachable():
    """A dead endpoint must surface as structured HARNESS_ERROR + non-zero exit."""
    fixture = FIXTURES[0]
    proc = run_runner(
        {
            "fixture": fixture,
            "endpoint": "http://127.0.0.1:1",
            "api_key": FAKE_API_KEY,
        }
    )
    assert proc.returncode != 0
    lines = [line for line in proc.stdout.strip().splitlines() if line.strip()]
    assert len(lines) == 1
    output = json.loads(lines[0])
    assert output.get("kind") == "HARNESS_ERROR"
    assert output["error"]["type"] != ""
    assert FAKE_API_KEY not in proc.stdout


def test_runner_refuses_non_loopback_endpoint_without_request():
    """A non-loopback endpoint must be refused before any request is made."""
    fixture = FIXTURES[0]
    # T013/F-07: lookalike hosts must be refused too — the old
    # substring check accepted http://127.0.0.1.evil.com as loopback.
    # Each endpoint is refused before any request (fast: validation
    # raises before litellm is even imported), so the error must say
    # "non-loopback", not report a transport failure.
    for endpoint in (
        "https://api.example.com",
        "http://127.0.0.1.evil.com:8080",
        "http://localhost.evil.com:8080",
    ):
        proc = run_runner(
            {
                "fixture": fixture,
                "endpoint": endpoint,
                "api_key": FAKE_API_KEY,
            }
        )
        assert proc.returncode != 0, f"{endpoint}: expected non-zero exit"
        output = json.loads(proc.stdout.strip().splitlines()[-1])
        assert output.get("kind") == "HARNESS_ERROR"
        assert "non-loopback" in output["error"]["message"], (
            f"{endpoint}: expected a pre-request non-loopback refusal, "
            f"got {output['error']['message']!r}"
        )
        assert FAKE_API_KEY not in proc.stdout


def test_runner_reports_harness_error_on_invalid_json_input():
    proc = run_runner({}, raw_input="not json\n")
    assert proc.returncode != 0
    output = json.loads(proc.stdout.strip().splitlines()[-1])
    assert output.get("kind") == "HARNESS_ERROR"


def test_runner_reports_harness_error_on_empty_stdin():
    proc = run_runner({}, raw_input="")
    assert proc.returncode != 0
    output = json.loads(proc.stdout.strip().splitlines()[-1])
    assert output.get("kind") == "HARNESS_ERROR"


def test_verdict_rollup_10_pass():
    assert len(VERDICTS) == 10, f"expected 10 fixture verdicts, got {len(VERDICTS)}"
    assert all(v["verdict"] == "PASS" for v in VERDICTS), (
        "failing fixtures: "
        + ", ".join(v["fixture_id"] for v in VERDICTS if v["verdict"] != "PASS")
    )
