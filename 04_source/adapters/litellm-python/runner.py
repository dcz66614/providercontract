"""P040 ProviderContract — LiteLLM Python runner (T006).

Drives the REAL ``litellm.completion()`` public API (pinned litellm
1.112.1, Python 3.12.3) via the public ``api_base`` pointing at the local
Mock Provider on 127.0.0.1. No private monkeypatch, no unpublished
internal LiteLLM API, no real model, no real key (only the fixed fake key
from the input line), loopback only.

JSONL protocol (IMPLEMENTATION_PLAN.md §4.4): one input line on stdin,
one output line on stdout.

Input line::

    {
      "fixture": { ...ContractFixture... },   // adapter "litellm-zai"
      "endpoint": "http://127.0.0.1:PORT",   // loopback Mock Provider
      "api_key": "sk-fake-..."               // fake key only, never echoed
    }

Output line — success or provider outcome (exit 0)::

    {
      "adapter_id": "litellm-zai",
      "fixture_id": "LITELLM-ZAI-...",
      "sdk_name": "litellm",
      "sdk_version": "1.112.1",
      "response_status": 200,               // HTTP status when the SDK
                                             // exposes one (400 on a
                                             // provider error raised
                                             // by litellm); OMITTED on
                                             // the success path — the
                                             // SDK success response
                                             // carries no status (T013/
                                             // F-12: probed, none
                                             // exposed), so the runner
                                             // never fabricates 200 and
                                             // the Node driver takes the
                                             // status from its mock
                                             // capture instead
      "response_body": { ... },             // SDK-parsed response
                                             // envelope (or the error
                                             // envelope on failure)
      "normalized_result": {
        "content": ..., "refusal": ...,
        "finish_reason": ..., "tool_calls": [...] | null
      } | null,
      "normalized_error": null | {
        "category": "EXPLICIT_UNSUPPORTED" | "PROVIDER_ERROR",
        "code": "400",                       // HTTP status as a string
        "message_class": "BadRequestError"   // litellm exception name
      },
      "error": null
    }

Output line — harness failure (exit 1)::

    {
      "kind": "HARNESS_ERROR",
      "adapter_id": "litellm-zai",
      "fixture_id": "..." | null,
      "error": {"type": "...", "message": "..."}
    }

Exit-code contract: a *provider* outcome — including the synthetic HTTP
400 that pins the EXPLICIT_UNSUPPORTED resolution — is a fixture outcome,
not a harness failure, so it exits 0 with ``normalized_error`` set (the
same rule as the T004/T005 Node adapters, which return an observation
with ``normalizedError`` instead of throwing on an SDK API error). A
provider outcome is recognised only by a real HTTP response from the
loopback mock (the attached response's request URL starts with the
endpoint); litellm synthesises a fake 500 response for transport
failures, so status alone is not enough — see ``_run_one``. A
*harness* failure — bad input JSON, a non-loopback endpoint, an
unreachable endpoint, a transport failure — emits a structured
``HARNESS_ERROR`` line and exits non-zero; the error is never swallowed
into a success observation.

Mapping (intent -> litellm call, PROJECT_BOOK.md §6.1):
- ``json_schema`` -> ``response_format: {type: "json_schema",
  json_schema: {name, strict, schema}}`` with ``name`` taken verbatim
  from ``intent.schemaName``. ADR-001 determination (T006 probe,
  loopback capture): pinned litellm 1.112.1 forwards this intact —
  NATIVE_PASSTHROUGH. No drop, no tool fallback, no local rejection.
- ``json_object`` -> ``response_format: {type: "json_object"}``.
- ``json_tool`` -> one function tool named after ``intent.schemaName``
  with ``parameters`` = the intent schema, forced via ``tool_choice``
  ``{type: "function", function: {name}}``. No ``response_format`` is
  sent on this path. The frozen fixture intent carries no ``description``
  field, so the tool description is the fixed synthetic string
  "Return the answer as JSON." (the golden contract predicts exactly
  this string; see DECISIONS.md D6 / D9 — the same rule as T004).

``num_retries=0`` (a public ``litellm.completion`` parameter) so one
fixture run produces exactly one wire request: the golden contract
models one request per fixture, and a retried Provider Error would
otherwise multiply the capture. This is call configuration, not a
monkeypatch.

Stdout discipline: litellm prints a "Give Feedback / Get Help" banner
to stdout when a call raises (observed on the HTTP 400 path). The JSONL
protocol requires stdout to carry exactly one JSON line per input line,
so the ``litellm.completion()`` call runs with the runner's own stdout
redirected to a throwaway buffer for the duration of the call (see
``_run_one``); the buffer is discarded and only the protocol JSON line
is ever printed. This touches no litellm code.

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

import contextlib
import importlib.metadata  # noqa: E402
import io  # noqa: E402

ADAPTER_ID = "litellm-zai"
SDK_NAME = "litellm"

# Frozen synthetic prompt (PROJECT_BOOK.md §6.2 / core types.ts):
# every adapter run uses exactly this prompt for fixture calls.
SYNTHETIC_USER_PROMPT = "Answer with JSON."

# Fixed synthetic tool description (D6 / D9): the frozen fixture intent
# carries no `description` field, so every `json_tool` call uses this
# string — exactly the value the frozen golden contract predicts.
DEFAULT_TOOL_DESCRIPTION = "Return the answer as JSON."

from urllib.parse import urlparse

_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "localhost"})


def litellm_version() -> str:
    # litellm.__version__ does not exist in 1.112.1 (T001 finding).
    return importlib.metadata.version("litellm")


def _is_loopback(endpoint: str) -> bool:
    """True iff the endpoint's host is exactly a loopback host.

    T013/F-07: the old check was a substring match (``any(marker in
    endpoint ...)``), so ``http://127.0.0.1.evil.com`` passed as
    loopback. Parse the URL and compare the hostname exactly against
    the loopback set (the same shape ``verify-s0.ts`` ``isLoopbackUrl``
    already uses on the Node side).
    """
    try:
        host = urlparse(endpoint).hostname
    except ValueError:
        return False
    return host is not None and host.lower() in _LOOPBACK_HOSTS


def _sdk_response_status(response: object) -> int | None:
    """Best-effort read of the real HTTP status from an SDK response.

    T013/F-12: pinned litellm 1.112.1's success ``ModelResponse``
    exposes no HTTP status — no ``status_code`` attribute, no
    ``response`` attribute, and ``model_dump()`` / ``_hidden_params``
    carry no status (verified by a live probe against a mock serving
    HTTP 201, 2026-12-04: the probe's 201 was invisible to the SDK
    object). The runner therefore reports a status only when the SDK
    actually gives one (a future litellm may expose ``status_code``);
    otherwise it reports none and the Node driver takes the status
    from its own mock capture (which it already cross-checks when a
    status IS present). A fabricated 200 is never emitted.
    """
    status = getattr(response, "status_code", None)
    if isinstance(status, int):
        return status
    try:
        dumped = response.model_dump()  # type: ignore[attr-defined]
    except Exception:  # noqa: BLE001 - fall through to hidden params
        dumped = None
    if isinstance(dumped, dict):
        status = dumped.get("status_code", dumped.get("status"))
        if isinstance(status, int):
            return status
    hidden = getattr(response, "_hidden_params", None)
    if isinstance(hidden, dict):
        raw = hidden.get("response") or hidden.get("raw_response")
        raw_status = getattr(raw, "status_code", None)
        if isinstance(raw_status, int):
            return raw_status
    return None


def _has_real_http_response(exc: BaseException, endpoint: str) -> bool:
    """True iff the exception carries a real HTTP response from our mock.

    litellm synthesises a fake ``<Response [500]>`` for transport
    failures (request URL ``https://api.openai.com/v1``, empty body);
    a genuine provider response was requested at ``endpoint``.
    """
    raw_response = getattr(exc, "response", None)
    if raw_response is None:
        return False
    request = getattr(raw_response, "request", None)
    url = getattr(request, "url", None)
    if url is None:
        return False
    return str(url).startswith(endpoint)


def _harness_error(fixture_id: str | None, exc: BaseException) -> dict:
    return {
        "kind": "HARNESS_ERROR",
        "adapter_id": ADAPTER_ID,
        "fixture_id": fixture_id,
        "error": {
            "type": type(exc).__name__,
            "message": str(exc)[:500],
        },
    }


def _emit(payload: dict) -> None:
    # The fake API key must never appear on stdout.
    print(json.dumps(payload), flush=True)


def _validate_request(request: dict) -> tuple[dict, str, str]:
    """Validate one input line; return (fixture, endpoint, api_key).

    Raises ValueError on anything malformed. No litellm import and no
    network activity happens before this passes.
    """
    if not isinstance(request, dict):
        raise ValueError("input line must be a JSON object")
    fixture = request.get("fixture")
    if not isinstance(fixture, dict):
        raise ValueError("input line must carry a 'fixture' object")
    if fixture.get("adapter_id") != ADAPTER_ID:
        raise ValueError(
            f"fixture adapter_id must be {ADAPTER_ID!r} "
            f"(got {fixture.get('adapter_id')!r})"
        )
    if fixture.get("mode") not in ("json_schema", "json_object", "json_tool"):
        raise ValueError(
            f"fixture mode must be json_schema | json_object | json_tool "
            f"(got {fixture.get('mode')!r})"
        )
    if not isinstance(fixture.get("model_profile"), str) or not fixture["model_profile"]:
        raise ValueError("fixture must carry a non-empty 'model_profile'")
    endpoint = request.get("endpoint")
    if not isinstance(endpoint, str) or not endpoint:
        raise ValueError("input line must carry a non-empty 'endpoint'")
    if not _is_loopback(endpoint):
        raise ValueError(f"refusing non-loopback endpoint: {endpoint!r}")
    api_key = request.get("api_key")
    if not isinstance(api_key, str) or not api_key:
        raise ValueError("input line must carry a non-empty 'api_key'")
    return fixture, endpoint, api_key


def _build_kwargs(fixture: dict) -> dict:
    """Intent -> litellm.completion() kwargs (no transport, no secrets)."""
    intent = fixture.get("intent") or {}
    mode = fixture["mode"]
    schema_name = intent.get("schemaName") or "answer"
    if mode == "json_schema":
        if intent.get("schema") is None:
            raise ValueError(
                f"fixture {fixture.get('fixture_id')}: json_schema mode "
                "requires intent.schema"
            )
        return {
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": schema_name,
                    "strict": intent.get("strict"),
                    "schema": intent["schema"],
                },
            },
        }
    if mode == "json_object":
        return {"response_format": {"type": "json_object"}}
    # json_tool: forced function call carrying the intent schema.
    if intent.get("schema") is None:
        raise ValueError(
            f"fixture {fixture.get('fixture_id')}: json_tool mode "
            "requires intent.schema"
        )
    return {
        "tools": [
            {
                "type": "function",
                "function": {
                    "name": schema_name,
                    "description": DEFAULT_TOOL_DESCRIPTION,
                    "parameters": intent["schema"],
                },
            }
        ],
        "tool_choice": {
            "type": "function",
            "function": {"name": schema_name},
        },
    }


def _normalise_tool_calls(message: object) -> list[dict] | None:
    calls = getattr(message, "tool_calls", None)
    if not calls:
        return None
    normalised: list[dict] = []
    for call in calls:
        function = getattr(call, "function", None)
        normalised.append(
            {
                "id": getattr(call, "id", None),
                "name": getattr(function, "name", None),
                "arguments": getattr(function, "arguments", None),
            }
        )
    return normalised


def _run_one(request: dict) -> tuple[dict, int]:
    """Run one validated input line. Returns (output payload, exit code).

    Exit 0 covers success AND provider outcomes (normalised into the
    observation). Exit 1 covers harness failures only.
    """
    fixture, endpoint, api_key = _validate_request(request)
    fixture_id = str(fixture.get("fixture_id") or "")
    kwargs = _build_kwargs(fixture)

    import litellm  # noqa: E402  (lazy: only after input validation)

    try:
        # litellm prints a "Give Feedback / Get Help" banner to *stdout*
        # when a call raises (observed on the 400 path). The JSONL
        # protocol requires stdout to carry exactly one JSON line per
        # input line, so the SDK call runs with our own process stdout
        # redirected to a buffer for the duration of the call; the
        # buffer is discarded and our JSON line is printed afterwards.
        # This redirects our own stdout around the call — it does not
        # patch, wrap or modify any litellm code or function.
        with contextlib.redirect_stdout(io.StringIO()):
            response = litellm.completion(
                model=str(fixture["model_profile"]),
                messages=[{"role": "user", "content": SYNTHETIC_USER_PROMPT}],
                api_base=endpoint,
                api_key=api_key,
                num_retries=0,
                **kwargs,
            )
    except Exception as exc:  # noqa: BLE001 - runner must classify, not crash
        # A litellm exception carrying an HTTP status is a *provider*
        # outcome ONLY when it carries a real HTTP response from our
        # loopback mock: litellm synthesises a fake
        # ``<Response [500]>`` (request URL
        # ``https://api.openai.com/v1``, empty body) for transport
        # failures such as connection refused, and that fake response
        # also carries ``status_code`` 500 — so status alone cannot
        # discriminate. The discriminator is the attached response's
        # request URL: a real mock response was requested at our
        # endpoint, a synthesised one was not. A transport failure
        # (connection refused, timeout, client-side validation) is a
        # harness failure: structured HARNESS_ERROR + non-zero exit.
        # The EXPLICIT_UNSUPPORTED resolution is a 400 whose message /
        # code says the response_format is not supported (LiteLLM
        # #37720 class); any other real HTTP error is a generic
        # PROVIDER_ERROR.
        status = getattr(exc, "status_code", None)
        if isinstance(status, int) and _has_real_http_response(exc, endpoint):
            message = str(exc)
            code = getattr(exc, "code", None)
            if status == 400 and (
                "not supported" in message.lower()
                or code == "unsupported_response_format"
            ):
                category = "EXPLICIT_UNSUPPORTED"
            else:
                category = "PROVIDER_ERROR"
            response_body: object = {"error": getattr(exc, "body", None)}
            raw_response = getattr(exc, "response", None)
            try:
                parsed = raw_response.json() if raw_response is not None else None
            except Exception:  # noqa: BLE001 - fall back to the body
                parsed = None
            if isinstance(parsed, dict):
                response_body = parsed
            return (
                {
                    "adapter_id": ADAPTER_ID,
                    "fixture_id": fixture_id,
                    "sdk_name": SDK_NAME,
                    "sdk_version": litellm_version(),
                    "response_status": status,
                    "response_body": response_body,
                    "normalized_result": None,
                    "normalized_error": {
                        "category": category,
                        "code": str(status),
                        "message_class": type(exc).__name__,
                    },
                    "error": None,
                },
                0,
            )
        return (_harness_error(fixture_id, exc), 1)

    choice = response.choices[0]
    message = choice.message
    try:
        response_body = response.model_dump()
    except Exception:  # noqa: BLE001 - attribute access is the fallback
        response_body = {
            "id": getattr(response, "id", None),
            "object": getattr(response, "object", None),
            "model": getattr(response, "model", None),
            "choices": [
                {
                    "message": {
                        "role": getattr(message, "role", None),
                        "content": getattr(message, "content", None),
                    },
                    "finish_reason": getattr(choice, "finish_reason", None),
                }
            ],
        }
    # T013/F-12: the SDK success response carries no HTTP status
    # (see _sdk_response_status — probed: none exposed), so the
    # runner reports one only when the SDK actually gives it. When
    # absent the key is omitted entirely (not fabricated as 200): the
    # Node driver takes the status from its own mock capture and
    # cross-checks a present value against it.
    success_payload: dict = {
        "adapter_id": ADAPTER_ID,
        "fixture_id": fixture_id,
        "sdk_name": SDK_NAME,
        "sdk_version": litellm_version(),
        "response_body": response_body,
        "normalized_result": {
            "content": getattr(message, "content", None),
            "refusal": getattr(message, "refusal", None),
            "finish_reason": getattr(choice, "finish_reason", None),
            "tool_calls": _normalise_tool_calls(message),
        },
        "normalized_error": None,
        "error": None,
    }
    sdk_status = _sdk_response_status(response)
    if sdk_status is not None:
        success_payload["response_status"] = sdk_status
    return (
        success_payload,
        0,
    )


def main() -> int:
    lines = sys.stdin.read().splitlines()
    if not lines or all(not line.strip() for line in lines):
        _emit(_harness_error(None, ValueError("empty stdin")))
        return 1
    exit_code = 0
    for line in lines:
        if not line.strip():
            continue
        try:
            request = json.loads(line)
        except json.JSONDecodeError as exc:
            _emit(_harness_error(None, ValueError(f"invalid JSON input: {exc}")))
            exit_code = 1
            continue
        fixture_id = None
        if isinstance(request, dict) and isinstance(request.get("fixture"), dict):
            fixture_id = request["fixture"].get("fixture_id")
        try:
            payload, code = _run_one(request)
        except Exception as exc:  # noqa: BLE001 - runner must report, not crash
            payload, code = _harness_error(
                fixture_id if isinstance(fixture_id, str) else None, exc
            ), 1
        _emit(payload)
        if code != 0:
            exit_code = 1
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
