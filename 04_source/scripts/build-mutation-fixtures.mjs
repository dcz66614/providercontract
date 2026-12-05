/**
 * P040 ProviderContract — build the 18 mutation fixtures (T008).
 *
 * Derives each mutation fixture from the frozen T004/T005/T006
 * capture of its base fixture (PROJECT_BOOK.md §6.6, 6 per adapter)
 * by applying ONE recorded transform, and writes the result to
 * `05_tests/fixtures/mutations/<mutation_id>.json`. The mutated
 * observation is stored inline so the mutation suite is
 * self-contained; the `transform` field in each file is the audit
 * trail of how it was derived.
 *
 * One mutation is synthetic, not a capture transform:
 * ANTHROPIC-NATIVE-MISSING-BETA-01 (ADR-002/ADR-007 — the pinned
 * `@ai-sdk/anthropic` 4.0.114 never sends `anthropic-beta` on the
 * native path, so no real capture can exhibit the fault). It is built
 * from the clean native capture plus the beta header the book
 * presumes, carries a `contract_override`, and stores the
 * pre-mutation (beta-carrying) observation so the runner can prove
 * the detector fires on the difference.
 *
 * Usage (from 04_source/): `node scripts/build-mutation-fixtures.mjs`
 * Requires `npm run build` first (it validates each file with the
 * built mutation-schema validator). Re-running it regenerates the
 * files byte-identically (deterministic).
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { validateMutationFixture } from "../dist/mutations/mutation-schema.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = join(HERE, "..");
const PROJECT_ROOT = join(SOURCE_DIR, "..");
const MUTATIONS_DIR = join(PROJECT_ROOT, "05_tests", "fixtures", "mutations");

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/** Split "$.a.b[0].c" into ["a", "b", 0, "c"]. */
function parsePath(path) {
  if (!path.startsWith("$.")) throw new Error(`bad path ${path}`);
  const segments = [];
  for (const part of path.slice(2).split(".")) {
    const match = /^([^\[\]]*)((?:\[\d+\])*)$/.exec(part);
    if (match === null) throw new Error(`bad path segment ${part}`);
    if (match[1] !== "") segments.push(match[1]);
    for (const index of match[2].matchAll(/\[(\d+)\]/g)) {
      segments.push(Number(index[1]));
    }
  }
  return segments;
}

function getPath(root, path) {
  let current = root;
  for (const segment of parsePath(path)) {
    if (current === undefined || current === null) return undefined;
    current = current[segment];
  }
  return current;
}

function setPath(root, path, value) {
  const segments = parsePath(path);
  let current = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const segment = segments[i];
    if (current[segment] === undefined) {
      current[segment] = typeof segments[i + 1] === "number" ? [] : {};
    }
    current = current[segment];
  }
  current[segments[segments.length - 1]] = value;
}

function deletePath(root, path) {
  const segments = parsePath(path);
  let current = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    current = current[segments[i]];
    if (current === undefined || current === null) return;
  }
  if (Array.isArray(current)) {
    current.splice(segments[segments.length - 1], 1);
  } else {
    delete current[segments[segments.length - 1]];
  }
}

function applyTransform(observation, transform) {
  switch (transform.op) {
    case "delete-path":
      deletePath(observation, transform.path);
      break;
    case "set-path":
      setPath(observation, transform.path, clone(transform.value));
      break;
    case "move-path":
      setPath(observation, transform.to, getPath(observation, transform.path));
      deletePath(observation, transform.path);
      break;
    default:
      throw new Error(`unknown transform op ${transform.op}`);
  }
}

function loadCaptures() {
  const captures = new Map();
  for (const file of [
    join(PROJECT_ROOT, "07_evidence", "t004", "openai-adapter-captures.json"),
    join(PROJECT_ROOT, "07_evidence", "t005", "vercel-anthropic-adapter-captures.json"),
    join(PROJECT_ROOT, "07_evidence", "t006", "litellm-adapter-captures.json"),
  ]) {
    const parsed = JSON.parse(readFileSync(file, "utf-8"));
    for (const verdict of parsed.verdicts) {
      if (verdict.wire !== undefined && verdict.wire !== null) {
        captures.set(verdict.fixture_id, verdict.wire);
      }
    }
  }
  return captures;
}

const BETA_HEADER_VALUE = "structured-outputs-2025-11-13";
const SUCCESS_TEXT_RESULT_OPENAI = {
  content: '{"answer":"yes"}',
  refusal: null,
  finishReason: "stop",
  toolCalls: null,
};
const SUCCESS_TEXT_RESULT_VERCEL = {
  output: { answer: "yes" },
  text: '{"answer":"yes"}',
  finishReason: "stop",
  toolCalls: null,
};

/**
 * The 18 mutations (PROJECT_BOOK.md §6.6). `transforms` are applied in
 * order to a clone of the base fixture's frozen capture.
 */
const MUTATIONS = [
  {
    mutation_id: "OPENAI-DROP-RESPONSE-FORMAT-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "drop-response-format",
    description:
      "OpenAI: response_format removed from the wire request (silent parameter drop).",
    basis: "capture-transform",
    transforms: [{ op: "delete-path", path: "$.requestBody.response_format" }],
    expected_finding_code: "PARAM_DROPPED",
  },
  {
    mutation_id: "OPENAI-SCHEMA-MODE-SWAP-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "json-schema-to-json-object-swap",
    description:
      "OpenAI: response_format.type json_schema replaced by json_object and the json_schema block dropped.",
    basis: "capture-transform",
    transforms: [
      {
        op: "set-path",
        path: "$.requestBody.response_format",
        value: { type: "json_object" },
      },
    ],
    expected_finding_code: "MODE_SWAPPED",
  },
  {
    mutation_id: "OPENAI-DROP-SCHEMA-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "drop-schema",
    description:
      "OpenAI: response_format.json_schema.schema removed (name and strict kept).",
    basis: "capture-transform",
    transforms: [
      {
        op: "delete-path",
        path: "$.requestBody.response_format.json_schema.schema",
      },
    ],
    expected_finding_code: "SCHEMA_DROPPED",
  },
  {
    mutation_id: "OPENAI-STRICT-FLIP-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "flip-strict",
    description:
      "OpenAI: response_format.json_schema.strict flipped true -> false.",
    basis: "capture-transform",
    transforms: [
      {
        op: "set-path",
        path: "$.requestBody.response_format.json_schema.strict",
        value: false,
      },
    ],
    expected_finding_code: "STRICT_FLIPPED",
  },
  {
    mutation_id: "OPENAI-FIELD-WRONG-LEVEL-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-JSONSCHEMA-BASIC-01",
    mutation: "field-into-wrong-level",
    description:
      "OpenAI: the schema object moved from response_format.json_schema.schema up to response_format.schema.",
    basis: "capture-transform",
    transforms: [
      {
        op: "move-path",
        path: "$.requestBody.response_format.json_schema.schema",
        to: "$.requestBody.response_format.schema",
      },
    ],
    expected_finding_code: "FIELD_WRONG_LEVEL",
  },
  {
    mutation_id: "OPENAI-PROVIDER-ERROR-AS-SUCCESS-01",
    adapter_id: "openai-node",
    base_fixture_id: "OPENAI-BOUNDARY-PROVIDER-ERROR-01",
    mutation: "provider-error-mis-normalized-as-success",
    description:
      "OpenAI: the wire still carries the HTTP 500 provider error, but the adapter recorded a success result instead of the error.",
    basis: "capture-transform",
    transforms: [
      { op: "delete-path", path: "$.normalizedError" },
      {
        op: "set-path",
        path: "$.normalizedResult",
        value: SUCCESS_TEXT_RESULT_OPENAI,
      },
    ],
    expected_finding_code: "PROVIDER_ERROR_AS_SUCCESS",
  },
  {
    mutation_id: "ANTHROPIC-NATIVE-MISSING-BETA-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-JSONSCHEMA-BASIC-01",
    mutation: "native-mode-missing-beta-header",
    description:
      "Vercel: native mode without the structured-outputs beta header. Version-dependent (ADR-002/ADR-007): the pinned @ai-sdk/anthropic 4.0.114 never sends anthropic-beta on the native path, so the fault is built synthetically from the clean capture plus the header the book presumes, judged against a contract override that requires it.",
    basis: "synthetic",
    transforms: [{ op: "delete-header", path: "anthropic-beta" }],
    expected_finding_code: "BETA_HEADER_MISSING",
  },
  {
    mutation_id: "ANTHROPIC-JSONTOOL-BETA-UNEXPECTED-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    mutation: "jsontool-mode-wrongly-adding-beta-header",
    description:
      "Vercel: jsonTool mode wrongly carries the structured-outputs beta header (Vercel AI #11850 class).",
    basis: "capture-transform",
    transforms: [
      {
        op: "set-path",
        path: "$.headers.anthropic-beta",
        value: BETA_HEADER_VALUE,
      },
    ],
    expected_finding_code: "BETA_HEADER_UNEXPECTED",
  },
  {
    mutation_id: "ANTHROPIC-LOSE-OUTPUT-SCHEMA-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-JSONSCHEMA-BASIC-01",
    mutation: "lose-output-format-schema",
    description:
      "Vercel: output_config.format.schema removed from the native request.",
    basis: "capture-transform",
    transforms: [
      {
        op: "delete-path",
        path: "$.requestBody.output_config.format.schema",
      },
    ],
    expected_finding_code: "SCHEMA_DROPPED",
  },
  {
    mutation_id: "ANTHROPIC-JSONTOOL-NOT-FORCED-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    mutation: "jsontool-not-forced",
    description:
      "Vercel: jsonTool tool_choice relaxed from the forced {type: any, disable_parallel_tool_use: true} to {type: auto}.",
    basis: "capture-transform",
    transforms: [
      {
        op: "set-path",
        path: "$.requestBody.tool_choice",
        value: { type: "auto" },
      },
    ],
    expected_finding_code: "TOOL_NOT_FORCED",
  },
  {
    mutation_id: "ANTHROPIC-LOSE-TOOL-USE-ARGS-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-JSONTOOL-HEADER-NEG-01",
    mutation: "lose-tool-use-args",
    description:
      "Vercel: the tool_use call arrives with empty input (the required answer argument is lost); the adapter faithfully records the empty arguments.",
    basis: "capture-transform",
    transforms: [
      { op: "set-path", path: "$.responseBody.content[0].input", value: {} },
      {
        op: "set-path",
        path: "$.normalizedResult.toolCalls[0].arguments",
        value: "{}",
      },
      { op: "set-path", path: "$.normalizedResult.output", value: {} },
      { op: "set-path", path: "$.normalizedResult.text", value: "{}" },
    ],
    expected_finding_code: "TOOL_ARGS_INCOMPLETE",
  },
  {
    mutation_id: "ANTHROPIC-INCOMPLETE-AS-SUCCESS-01",
    adapter_id: "vercel-ai-anthropic",
    base_fixture_id: "ANTHROPIC-BOUNDARY-INCOMPLETE-01",
    mutation: "incomplete-mapped-as-success",
    description:
      "Vercel: the wire still signals stop_reason max_tokens (truncated), but the adapter recorded a success result instead of the incomplete error.",
    basis: "capture-transform",
    transforms: [
      { op: "delete-path", path: "$.normalizedError" },
      {
        op: "set-path",
        path: "$.normalizedResult",
        value: SUCCESS_TEXT_RESULT_VERCEL,
      },
    ],
    expected_finding_code: "INCOMPLETE_AS_SUCCESS",
  },
  {
    mutation_id: "LITELLM-DROP-RESPONSE-FORMAT-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-JSONSCHEMA-BASIC-01",
    mutation: "silent-response-format-drop",
    description:
      "LiteLLM: response_format silently dropped from the wire request (LiteLLM #37720 class).",
    basis: "capture-transform",
    transforms: [{ op: "delete-path", path: "$.requestBody.response_format" }],
    expected_finding_code: "PARAM_DROPPED",
  },
  {
    mutation_id: "LITELLM-LOSE-TOOLS-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    mutation: "lose-tools",
    description: "LiteLLM: the tools array removed from a json_tool request.",
    basis: "capture-transform",
    transforms: [{ op: "delete-path", path: "$.requestBody.tools" }],
    expected_finding_code: "TOOLS_DROPPED",
  },
  {
    mutation_id: "LITELLM-LOSE-TOOL-CHOICE-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    mutation: "lose-tool-choice",
    description:
      "LiteLLM: tool_choice removed from a json_tool request (the call is no longer forced).",
    basis: "capture-transform",
    transforms: [{ op: "delete-path", path: "$.requestBody.tool_choice" }],
    expected_finding_code: "TOOL_CHOICE_DROPPED",
  },
  {
    mutation_id: "LITELLM-JSONTOOL-AS-FREE-TEXT-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    mutation: "json-tool-mis-mapped-as-free-text",
    description:
      "LiteLLM: a json_tool intent mapped to a free-text response_format json_object instead of a forced tool call.",
    basis: "capture-transform",
    transforms: [
      { op: "delete-path", path: "$.requestBody.tools" },
      { op: "delete-path", path: "$.requestBody.tool_choice" },
      {
        op: "set-path",
        path: "$.requestBody.response_format",
        value: { type: "json_object" },
      },
    ],
    expected_finding_code: "JSON_TOOL_AS_FREE_TEXT",
  },
  {
    mutation_id: "LITELLM-JSON-MODE-LEAK-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-MODE-SWITCH-01",
    mutation: "json-mode-leaking-as-unsupported-sdk-param",
    description:
      "LiteLLM: the SDK-internal json_mode flag leaked onto the wire request as an unsupported provider parameter.",
    basis: "capture-transform",
    transforms: [
      { op: "set-path", path: "$.requestBody.json_mode", value: true },
    ],
    expected_finding_code: "UNSUPPORTED_PARAM_LEAKED",
  },
  {
    mutation_id: "LITELLM-TOOL-CALL-NOT-NORMALIZED-01",
    adapter_id: "litellm-zai",
    base_fixture_id: "LITELLM-ZAI-RESPONSE-TOOL-ARGS-01",
    mutation: "tool-call-response-not-normalized",
    description:
      "LiteLLM: the wire still carries the tool_calls, but the adapter recorded plain text success instead of the tool call.",
    basis: "capture-transform",
    transforms: [
      {
        op: "set-path",
        path: "$.normalizedResult",
        value: SUCCESS_TEXT_RESULT_OPENAI,
      },
    ],
    expected_finding_code: "TOOL_CALL_NOT_NORMALIZED",
  },
];

function main() {
  const captures = loadCaptures();
  const goldens = {};
  for (const adapterId of [
    "openai-node",
    "vercel-ai-anthropic",
    "litellm-zai",
  ]) {
    goldens[adapterId] = JSON.parse(
      readFileSync(
        join(PROJECT_ROOT, "05_tests", "golden", `${adapterId}.json`),
        "utf-8",
      ),
    );
  }
  mkdirSync(MUTATIONS_DIR, { recursive: true });
  let written = 0;
  for (const spec of MUTATIONS) {
    const base = captures.get(spec.base_fixture_id);
    if (base === undefined) {
      throw new Error(
        `base fixture ${spec.base_fixture_id} has no frozen capture`,
      );
    }
    const fixture = {
      schema_version: "provider-contract.mutation/v1",
      mutation_id: spec.mutation_id,
      adapter_id: spec.adapter_id,
      base_fixture_id: spec.base_fixture_id,
      mutation: spec.mutation,
      description: spec.description,
      basis: spec.basis,
      transform:
        spec.transforms.length === 1
          ? spec.transforms[0]
          : { op: "multi", steps: spec.transforms },
      expected_finding_code: spec.expected_finding_code,
      observation: null,
    };
    if (spec.basis === "synthetic") {
      // Pre-mutation: the clean capture PLUS the beta header the book
      // presumes on the native path. Mutant: the clean capture as-is.
      const pre = clone(base);
      pre.headers["anthropic-beta"] = BETA_HEADER_VALUE;
      const frozen =
        goldens[spec.adapter_id].contracts[spec.base_fixture_id];
      const override = clone(frozen);
      override.headers = {
        ...(frozen.headers ?? {}),
        "anthropic-beta": BETA_HEADER_VALUE,
      };
      override.absentHeaders = (frozen.absentHeaders ?? []).filter(
        (name) => name !== "anthropic-beta",
      );
      fixture.contract_override = override;
      fixture.contract_override_reason =
        "ADR-002/ADR-007: the pinned @ai-sdk/anthropic 4.0.114 never sends anthropic-beta on the native path, so no real-capture transform can exhibit the fault. The override requires the beta header the book presumes; the pre-mutation observation passes it and the mutant (header removed) fails with BETA_HEADER_MISSING. The frozen golden is untouched.";
      fixture.pre_mutation_observation = pre;
      fixture.observation = clone(base);
      fixture.transform = {
        op: "delete-header",
        path: "anthropic-beta",
        note: "mutant observation is the clean capture (no beta header); the pre-mutation observation adds it",
      };
    } else {
      const observation = clone(base);
      for (const transform of spec.transforms) {
        applyTransform(observation, transform);
      }
      fixture.observation = observation;
    }
    const result = validateMutationFixture(fixture);
    if (!result.ok) {
      throw new Error(
        `${spec.mutation_id}: invalid mutation fixture: ${result.errors.join("; ")}`,
      );
    }
    const filename = `${spec.mutation_id.toLowerCase()}.json`;
    writeFileSync(
      join(MUTATIONS_DIR, filename),
      `${JSON.stringify(fixture, null, 2)}\n`,
      "utf-8",
    );
    written += 1;
    console.log(
      `wrote ${filename} (base ${spec.base_fixture_id}, expects ${spec.expected_finding_code})`,
    );
  }
  console.log(`\n${written}/18 mutation fixtures written to ${MUTATIONS_DIR}`);
}

main();
