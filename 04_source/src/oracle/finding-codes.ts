/**
 * P040 ProviderContract — finding-code catalogue (T008).
 *
 * Every finding the Oracle emits carries one of these codes. The code
 * names the fault class, not the JSON-path mechanics: two different
 * paths that are the same fault (e.g. a missing `response_format` seen
 * by the golden body diff and by a fixture assertion) map to the same
 * code so the mutation runner can match on it.
 *
 * The mapping from (path, diff kind) to code is the Oracle's
 * interpretation of PROJECT_BOOK.md §6.3/§6.6 and the frozen golden
 * contracts; it is deterministic and table-driven, never guessed per
 * fixture. The 18 mutation fixtures each declare one expected code
 * from this catalogue.
 */

/** Human-readable meaning of each finding code (report text). */
export const FINDING_CODE_DESCRIPTIONS: Record<string, string> = {
  PARAM_DROPPED:
    "A required top-level request parameter (response_format) is missing.",
  SCHEMA_DROPPED:
    "The JSON Schema (or its container) is missing from the request.",
  SCHEMA_NAME_MISMATCH:
    "The schema name on the wire differs from the intent schemaName.",
  MODE_SWAPPED:
    "response_format.type changed (json_schema replaced by json_object).",
  STRICT_FLIPPED: "The strict flag changed value.",
  FIELD_WRONG_LEVEL:
    "A field present in the request sits at the wrong JSON level.",
  FIELD_MISSING: "A required field is missing from the request.",
  FIELD_VALUE_CHANGED:
    "A field value differs from the golden contract.",
  FIELD_TYPE_CHANGED:
    "A field type differs from the golden contract (strict types: 1 is not \"1\").",
  UNEXPECTED_FIELD: "An unexpected field is present in the request.",
  UNSUPPORTED_PARAM_LEAKED:
    "An unsupported SDK parameter leaked onto the wire request.",
  TOOLS_DROPPED: "The tools array is missing from a json_tool request.",
  TOOL_CHOICE_DROPPED:
    "tool_choice is missing from a json_tool request.",
  TOOL_NOT_FORCED:
    "The json_tool call is not forced (tool_choice is not the forced form).",
  JSON_TOOL_AS_FREE_TEXT:
    "A json_tool intent was mapped to a free-text response_format instead of a forced tool call.",
  BETA_HEADER_MISSING: "A required anthropic-beta header is missing.",
  BETA_HEADER_UNEXPECTED:
    "The anthropic-beta header was sent where it must be absent.",
  HEADER_MISSING: "A required header is missing.",
  HEADER_VALUE_CHANGED:
    "A header value differs from the golden contract.",
  HEADER_UNEXPECTED: "An unexpected header was sent.",
  METHOD_MISMATCH: "HTTP method differs from the golden contract.",
  PATH_MISMATCH: "HTTP path differs from the golden contract.",
  MODEL_MISMATCH: "The model field differs from the golden contract.",
  TOOL_NAME_MISMATCH:
    "A tool name on the wire differs from the golden contract.",
  RESPONSE_CLASS_MISMATCH:
    "The normalized response class differs from expected.responseClass.",
  PROVIDER_ERROR_AS_SUCCESS:
    "The adapter recorded success while the wire carries a provider error.",
  EXPLICIT_UNSUPPORTED_AS_SUCCESS:
    "The adapter recorded success while the wire carries an explicit-unsupported provider error.",
  INCOMPLETE_AS_SUCCESS:
    "The adapter recorded success while the wire signals incomplete / truncated output.",
  REFUSAL_AS_SUCCESS:
    "The adapter recorded success while the wire carries a refusal.",
  TOOL_CALL_NOT_NORMALIZED:
    "The wire carries a tool call but the adapter did not normalize it as one.",
  PARSE_ERROR_AS_SUCCESS:
    "The adapter recorded success while the wire response cannot be parsed into the requested shape.",
  SUCCESS_AS_ERROR:
    "The adapter recorded an error while the wire carries a success outcome.",
  ERROR_CLASS_MISMATCH:
    "The adapter error class differs from the wire-derived error class.",
  ADAPTER_OUTCOME_MISSING:
    "The adapter recorded neither a result nor an error for a wire outcome.",
  SHAPE_MISMATCH:
    "Valid JSON payload does not match the intent schema (wrong shape / type).",
  TOOL_ARGS_INCOMPLETE:
    "Tool-call arguments are missing required properties of the intent schema.",
  RESPONSE_INCONCLUSIVE:
    "The response could not be judged (unknown envelope / missing content).",
  OBSERVATION_MISSING:
    "No WireObservation was captured for a fixture that requires one.",
  REQUEST_FOR_NA_MODE:
    "A request was made for a NOT_APPLICABLE fixture.",
  RESOLUTION_UNDETERMINED:
    "CONDITIONAL capability resolved to none of the allowed resolutions.",
};

/**
 * Parameter names that are SDK-internal / unsupported on the wire
 * (PROJECT_BOOK.md §6.6, LiteLLM "json_mode leaking as unsupported
 * SDK param"). An unexpected body field with one of these names is a
 * leak, not a generic extra field. Any other unexpected field maps to
 * UNEXPECTED_FIELD.
 */
export const UNSUPPORTED_PARAM_NAMES: readonly string[] = ["json_mode"];

/** Header-specific codes: the beta header gets its own codes (§6.6). */
export function codeForMissingHeader(headerName: string): string {
  return headerName === "anthropic-beta"
    ? "BETA_HEADER_MISSING"
    : "HEADER_MISSING";
}

export function codeForUnexpectedHeader(headerName: string): string {
  return headerName === "anthropic-beta"
    ? "BETA_HEADER_UNEXPECTED"
    : "HEADER_UNEXPECTED";
}

/**
 * Map a body-path diff to its finding code.
 *
 * - `kind` is the diff kind (MISSING / UNEXPECTED / VALUE_CHANGED /
 *   TYPE_CHANGED) at `path`.
 * - `mode` is the fixture mode: json_tool paths (`$.tool_choice*`,
 *   `$.response_format` unexpected) have mode-specific meanings.
 */
export function codeForBodyDiff(
  path: string,
  kind: "MISSING" | "UNEXPECTED" | "VALUE_CHANGED" | "TYPE_CHANGED",
  mode: string,
): string {
  if (kind === "MISSING") {
    if (path === "$.response_format") return "PARAM_DROPPED";
    if (
      path === "$.response_format.json_schema" ||
      path === "$.response_format.json_schema.schema" ||
      path === "$.output_config.format" ||
      path === "$.output_config.format.schema"
    ) {
      return "SCHEMA_DROPPED";
    }
    if (path === "$.tools") return "TOOLS_DROPPED";
    if (path === "$.tool_choice") return "TOOL_CHOICE_DROPPED";
    if (mode === "json_tool" && path.startsWith("$.tool_choice")) {
      return "TOOL_NOT_FORCED";
    }
    return "FIELD_MISSING";
  }
  if (kind === "VALUE_CHANGED") {
    if (path === "$.response_format.type") return "MODE_SWAPPED";
    if (path === "$.response_format.json_schema.strict") {
      return "STRICT_FLIPPED";
    }
    if (path === "$.response_format.json_schema.name") {
      return "SCHEMA_NAME_MISMATCH";
    }
    if (path === "$.model") return "MODEL_MISMATCH";
    if (
      path === "$.tools[0].function.name" ||
      path === "$.tools[0].name"
    ) {
      return "TOOL_NAME_MISMATCH";
    }
    if (mode === "json_tool" && path.startsWith("$.tool_choice")) {
      return "TOOL_NOT_FORCED";
    }
    return "FIELD_VALUE_CHANGED";
  }
  if (kind === "TYPE_CHANGED") {
    return "FIELD_TYPE_CHANGED";
  }
  // UNEXPECTED.
  if (mode === "json_tool" && path === "$.response_format") {
    return "JSON_TOOL_AS_FREE_TEXT";
  }
  const topField = path.split(".")[1] ?? "";
  if (
    (UNSUPPORTED_PARAM_NAMES as readonly string[]).includes(topField)
  ) {
    return "UNSUPPORTED_PARAM_LEAKED";
  }
  return "UNEXPECTED_FIELD";
}
