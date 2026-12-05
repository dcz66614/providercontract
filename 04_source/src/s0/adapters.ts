/**
 * P040 ProviderContract — S0 real-SDK adapter smoke calls (T002).
 *
 * Each function drives ONE real SDK through its PUBLIC configuration only:
 * - OpenAI JS SDK: public `baseURL` (+ injected `fetch`, a public option).
 * - Vercel AI SDK Anthropic provider: public `baseURL` (+ injected `fetch`).
 * - LiteLLM Python: public `api_base` (see adapters/litellm-python/s0_runner.py).
 *
 * No private monkeypatch, no unpublished internal API, no modification of
 * third-party SDK source. All keys are the fixed fake value below; no real
 * model is contacted — every request goes to the loopback Mock Provider.
 */

import { readFileSync } from "node:fs";
import OpenAI from "openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, Output, jsonSchema } from "ai";
import type {
  AdapterObservation,
  FetchLogEntry,
} from "./s0-types.js";
import { SYNTHETIC_CONTENT } from "../mock-provider/mock-provider.js";

/** Fixed fake key for every S0 call. Never a real key (none exists here). */
export const FAKE_API_KEY = "sk-fake-s0-providercontract";

export const OPENAI_MODEL = "gpt-4o-mini";
export const ANTHROPIC_MODEL = "claude-sonnet-4-5-20250929";
export const ZAI_MODEL = "zai/glm-5.3";

export const ANSWER_SCHEMA = {
  type: "object",
  properties: { answer: { type: "string" } },
  required: ["answer"],
  additionalProperties: false,
} as const;

/** Read an installed SDK's version from its own package.json. */
export function readSdkVersion(packageName: string): string {
  const url = new URL(
    `../../node_modules/${packageName}/package.json`,
    import.meta.url,
  );
  const pkg = JSON.parse(readFileSync(url, "utf8")) as { version: string };
  return pkg.version;
}

/**
 * Public `fetch` injection that records every outbound request URL.
 * This is the Node-side egress log for the network audit: if any adapter
 * tried to reach a real vendor, its URL would appear here.
 */
export function makeLoggingFetch(log: FetchLogEntry[]): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method =
      init?.method ?? (typeof input !== "string" && !(input instanceof URL) ? input.method : "GET");
    log.push({ method, url });
    return fetch(input, init);
  }) as typeof fetch;
}

function errorOf(e: unknown): { type: string; message: string } {
  if (e instanceof Error) return { type: e.name, message: e.message.slice(0, 500) };
  return { type: "UnknownError", message: String(e).slice(0, 500) };
}

/** OpenAI JS SDK via public `baseURL` — json_schema structured output. */
export async function runOpenAIAdapter(
  baseUrl: string,
  fetchLog: FetchLogEntry[],
): Promise<AdapterObservation> {
  const observation: AdapterObservation = {
    adapterId: "openai-node",
    sdkName: "openai",
    sdkVersion: readSdkVersion("openai"),
    model: OPENAI_MODEL,
    capture: null,
    parsedContent: null,
    finishReason: null,
    error: null,
  };
  try {
    const client = new OpenAI({
      apiKey: FAKE_API_KEY,
      baseURL: `${baseUrl}/v1`,
      fetch: makeLoggingFetch(fetchLog),
    });
    const response = await client.chat.completions.create({
      model: OPENAI_MODEL,
      messages: [{ role: "user", content: "Answer with JSON." }],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "answer",
          strict: true,
          schema: ANSWER_SCHEMA,
        },
      },
    });
    observation.parsedContent = response.choices[0]?.message.content ?? null;
    observation.finishReason = response.choices[0]?.finish_reason ?? null;
  } catch (e) {
    observation.error = errorOf(e);
  }
  return observation;
}

/**
 * Vercel AI SDK Anthropic provider via public `baseURL` — native
 * structured output through `generateText` + `Output.object` (the
 * non-deprecated structured-output entry point in ai 7.x; `generateObject`
 * is deprecated in this version).
 */
export async function runVercelAnthropicAdapter(
  baseUrl: string,
  fetchLog: FetchLogEntry[],
): Promise<AdapterObservation> {
  const observation: AdapterObservation = {
    adapterId: "vercel-ai-anthropic",
    sdkName: "@ai-sdk/anthropic",
    sdkVersion: readSdkVersion("@ai-sdk/anthropic"),
    model: ANTHROPIC_MODEL,
    capture: null,
    parsedContent: null,
    finishReason: null,
    error: null,
  };
  try {
    const anthropic = createAnthropic({
      apiKey: FAKE_API_KEY,
      // The provider appends `/messages` to baseURL; passing the `/v1`
      // prefix reproduces the real Anthropic endpoint shape
      // (POST /v1/messages) against the loopback mock.
      baseURL: `${baseUrl}/v1`,
      fetch: makeLoggingFetch(fetchLog),
    });
    const result = await generateText({
      model: anthropic(ANTHROPIC_MODEL),
      prompt: "Answer with JSON.",
      output: Output.object({
        schema: jsonSchema(ANSWER_SCHEMA),
      }),
    });
    observation.parsedContent =
      result.output === undefined ? null : JSON.stringify(result.output);
    observation.finishReason = result.finishReason ?? null;
  } catch (e) {
    observation.error = errorOf(e);
  }
  return observation;
}

/** Shared S0 expectation: the SDK must parse back the synthetic payload. */
export function parsedContentMatches(observation: AdapterObservation): boolean {
  if (observation.parsedContent === null) return false;
  try {
    return (
      JSON.stringify(JSON.parse(observation.parsedContent)) ===
      JSON.stringify(JSON.parse(SYNTHETIC_CONTENT))
    );
  } catch {
    return observation.parsedContent === SYNTHETIC_CONTENT;
  }
}
