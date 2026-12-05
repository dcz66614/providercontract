# LiteLLM Python runner — P040 ProviderContract

Isolated Python runner for the `litellm-zai` adapter. Implemented in T006;
T001 only pins the LiteLLM version and the lock file.

```bash
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.lock
python runner.py   # T006: reads JSONL fixtures on stdin
```
