# P040-T007 — decisions.md

- **ADR-010 added to `00_control/DECISIONS.md`** (purely additive, +51
  lines, no prior ADR touched): freezes the normalizer precedence
  rules for T008 — (1) a present `normalizedError` is never success
  (REFUSAL/INCOMPLETE follow the wire terminal signal when present;
  ADAPTER_PARSE_ERROR is never overridden by wire text that
  JSON-parses; PROVIDER_ERROR/EXPLICIT_UNSUPPORTED are re-derived
  from the wire envelope when known; unrecognised adapter category →
  HARNESS_ERROR); (2) HTTP ≥ 400 or an error envelope at any status →
  taxonomy (400 + unsupported signal → EXPLICIT_UNSUPPORTED; 429/500/
  other → PROVIDER_ERROR; unrecognised envelope → HARNESS_ERROR;
  `retryable` always false); (3) success order refusal → incomplete →
  tool calls → text; (4) unknown/empty/malformed → HARNESS_ERROR
  (inconclusive). STRUCTURED_TEXT vs JSON_OBJECT_TEXT is decided by
  mode only (explicit > inferred from request body > default
  STRUCTURED_TEXT); `adapterId` never influences classification.
- **No fixture `expected` changed.** No adapter file touched (no wire
  mapping changed). No spec file touched.
- **No new fixture needed:** all nine §6.5 categories have evidence in
  the frozen 30 fixtures / goldens; the error-fallback set (400
  unsupported, 429, 500, truncated, refusal) is covered by synthetic
  envelopes built from the frozen goldens.
- **Fail-closed calls recorded as limitations, not silently resolved:**
  valid-JSON-but-wrong-shape text is only ADAPTER_PARSE_ERROR when
  the SDK threw (no schema validation in the normalizer — T008's
  job); a non-JSON body with no SDK error on record is HARNESS_ERROR
  rather than ADAPTER_PARSE_ERROR; the json-object matrix row uses
  the Vercel native text shape with the `json_object` mode label
  because the pinned SDK exposes no `json_object` mode (D4).
