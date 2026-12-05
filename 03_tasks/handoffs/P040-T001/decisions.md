# P040-T001 — decisions.md

## D1. TypeScript 5.9.3, Vite 7.3.8 (not latest majors)
- `npm view` showed latest TypeScript 7.0.2 and latest Vite 8.4.1. The frozen
  spec requires TypeScript **5.x** and Vite **7.x** (PROJECT_BOOK.md §9), so
  the latest 5.x (5.9.3) and latest 7.x (7.3.8) were pinned instead.
  Deliberately not "upgraded to latest" — spec §9 forbids auto-upgrading to
  an unreviewed major.

## D2. Vitest 5.1.2 + ai 7.1.0 / @ai-sdk/anthropic 4.0.114 / openai 7.69.0
- No major is frozen for Vitest / Playwright / the SDKs, so latest at lock
  time was pinned. Compatibility checked before install: vitest 5.1.2 peer
  allows vite ^6.4 || ^7 || ^8 (7.3.8 OK); openai 7.69.0 engines node
  >= 22 (24.22.1 OK); `ai` 7.1.0 + `@ai-sdk/anthropic` 4.0.114 are the
  matched current pair (peer: zod ^3.25.76 || ^4.1.8; npm resolved zod 4.6.7).

## D3. LiteLLM 1.112.1 (latest on PyPI at lock time)
- `pip index versions litellm` → latest 1.112.1. Pinned exactly in
  `pyproject.toml` and `requirements.lock` (60 packages via `pip freeze`).

## D4. Bare `python` is absent — use `python3` / venv `python`
- Ubuntu 24.04 ships `python3` only; bare `python --version` exits 127.
  This is a host-alias gap, not a missing Python environment: Python 3.12.3
  exists and works, and the venv provides `python`. Recorded honestly in
  ENVIRONMENT.md §4 and RESULT.md (exit 127, not faked to 0). The task's
  STOP condition ("no usable Python environment exists and one cannot be
  installed") does not trigger — a usable 3.12.3 environment exists and
  LiteLLM was installed into it. All project docs must use `python3` on
  the host or the venv's `python`.

## D5. LiteLLM import attempts a remote cost-map fetch
- `import litellm` 1.112.1 tries to fetch
  `raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json`;
  on this VM it timed out and fell back to the local backup (import still
  succeeds). This is install-time/import-time behaviour of the dependency,
  not a T001 runtime call — T001 made no model/API call. For the 0-external-
  request runtime rule, T006 must set `LITELLM_LOCAL_MODEL_COST_MAP=true`
  in the runner. Verified: with that var set, import is clean and silent.
  Recorded in ENVIRONMENT.md §6.2.

## D6. `litellm.__version__` does not exist in 1.112.1
- The first version check (`litellm.__version__`) raised AttributeError via
  the lazy-import machinery. Version is read via
  `importlib.metadata.version("litellm")`. My check script was wrong, not
  the package. (That backgrounded exec session also stalled in a
  `pending_user_confirmation` runtime state; it was killed and the check
  re-run cleanly in the foreground.)

## D7. Skeleton-only scope
- `src/index.ts` exports only frozen identity constants; `runner.py`
  exits 1 ("not implemented (T006)"). No fixtures/oracle/CLI/UI — T002–T010.
  `npm test` (vitest) has no suites yet and is not claimed as passing.
  Playwright browsers were NOT installed by T001 (cache pre-existed);
  provisioning is a T010/T011 step.

## D8. License check method
- Node: `license` field of every installed `node_modules/*/package.json`.
- Python: `License`/`License-Expression`/`Classifier` of every installed
  dist-info METADATA; 9 packages with no license field were resolved from
  the `License:` line inside their METADATA file. Result: all permissive
  (MIT/Apache-2.0/BSD/PSF/MPL-2.0/ISC); zero copyleft, zero proprietary.
  Full SBOM + THIRD_PARTY_NOTICES.md remain T014 deliverables.

## D9. Commit structure
- Two commits: (1) work commit with all deliverables + handoff evidence
  except the hash-dependent files; (2) handoff-metadata commit adding
  RESULT.md / SHA256SUMS / diff.patch / changed_files.txt. RESULT.md
  reports RESULT_COMMIT as the work commit (the commit containing 100% of
  the work); the metadata commit hash is also recorded there. This avoids
  a self-referential hash (RESULT.md cannot contain the hash of the commit
  that contains it). diff.patch is `git diff 5008e13 <work-commit>` and
  therefore exactly covers the work commit.
