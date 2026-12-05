/**
 * P040 ProviderContract — S0 loopback Mock Provider (T002).
 *
 * A minimal HTTP server that listens ONLY on 127.0.0.1 (never 0.0.0.0),
 * records the method / path / allowlisted headers / JSON body of every
 * request it receives, and answers with a fixed synthetic response.
 *
 * Header policy (PROJECT_BOOK.md §6.2, §7.4): only the allowlisted,
 * non-sensitive headers are persisted. `authorization`, `x-api-key`,
 * `cookie` and every other credential-bearing header are NEVER stored —
 * only their *names* appear in `otherHeaderNames`, with no values.
 *
 * Synthetic responses are fixed envelopes; no real model, no real key,
 * no egress. The mock never initiates a request of its own.
 */

import http from "node:http";

/** Headers whose values may be recorded. Everything else is name-only. */
export const ALLOWLISTED_HEADERS = [
  "content-type",
  "accept",
  "anthropic-version",
  "anthropic-beta",
] as const;

export interface WireCapture {
  sequence: number;
  method: string;
  path: string;
  /** Values of allowlisted headers only (lower-cased names). */
  headers: Record<string, string>;
  /** Names of all other received headers (values never stored). */
  otherHeaderNames: string[];
  /** Parsed JSON body, or `{ __raw: string }` when the body is not JSON. */
  body: unknown;
  responseStatus: number;
  responseBody: unknown;
  receivedAtIso: string;
}

export interface MockProvider {
  readonly baseUrl: string;
  readonly port: number;
  readonly requests: WireCapture[];
  close(): Promise<void>;
}

/**
 * Per-request synthetic response chosen by the caller.
 * Return `{ status, body }` to serve it, or `null` to fall back to the
 * fixed S0 response (OpenAI envelope, or the Anthropic envelope when the
 * path contains `/messages`).
 */
export type MockResponseSelector = (request: {
  method: string;
  path: string;
  body: unknown;
}) => { status: number; body: Record<string, unknown> } | null;

export interface MockProviderOptions {
  /** Optional per-request response override (T004: one synthetic response per fixture). */
  respond?: MockResponseSelector;
}

/** Fixed synthetic OpenAI Chat Completions envelope (content is synthetic). */
export const SYNTHETIC_OPENAI_RESPONSE = {
  id: "chatcmpl-s0-synthetic",
  object: "chat.completion",
  created: 1700000000,
  model: "gpt-4o-mini",
  choices: [
    {
      index: 0,
      message: { role: "assistant", content: '{"answer":"yes"}' },
      finish_reason: "stop",
    },
  ],
  usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
} as const;

/** Fixed synthetic Anthropic Messages envelope (content is synthetic). */
export const SYNTHETIC_ANTHROPIC_RESPONSE = {
  id: "msg_s0_synthetic",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-4-5-20250929",
  content: [{ type: "text", text: '{"answer":"yes"}' }],
  stop_reason: "end_turn",
  usage: { input_tokens: 10, output_tokens: 5 },
} as const;

/** The one synthetic payload every adapter must parse back. */
export const SYNTHETIC_CONTENT = '{"answer":"yes"}';

const MAX_BODY_BYTES = 1_000_000;

export function createMockProvider(
  options: MockProviderOptions = {},
): Promise<MockProvider> {
  const requests: WireCapture[] = [];
  let sequence = 0;

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      if (Buffer.concat(chunks).length < MAX_BODY_BYTES) chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      let body: unknown = null;
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          body = { __raw: raw.slice(0, 1000) };
        }
      }
      const headers: Record<string, string> = {};
      const otherHeaderNames: string[] = [];
      for (const [name, value] of Object.entries(req.headers)) {
        const lower = name.toLowerCase();
        if ((ALLOWLISTED_HEADERS as readonly string[]).includes(lower)) {
          headers[lower] = Array.isArray(value) ? value.join(", ") : (value ?? "");
        } else {
          otherHeaderNames.push(lower);
        }
      }
      otherHeaderNames.sort();

      const path = req.url ?? "/";
      const method = req.method ?? "";
      const isAnthropic = path.includes("/messages");
      const override = options.respond?.({ method, path, body });
      const responseBody: Record<string, unknown> = override
        ? override.body
        : isAnthropic
          ? (SYNTHETIC_ANTHROPIC_RESPONSE as unknown as Record<
              string,
              unknown
            >)
          : (SYNTHETIC_OPENAI_RESPONSE as unknown as Record<
              string,
              unknown
            >);
      const responseStatus = override ? override.status : 200;

      const capture: WireCapture = {
        sequence: sequence++,
        method,
        path,
        headers,
        otherHeaderNames,
        body,
        responseStatus,
        responseBody,
        receivedAtIso: new Date().toISOString(),
      };
      requests.push(capture);

      res.setHeader("content-type", "application/json");
      res.statusCode = responseStatus;
      res.end(JSON.stringify(responseBody));
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    // Loopback only: 127.0.0.1, never 0.0.0.0 (PROJECT_BOOK.md §12).
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("mock provider did not bind to a TCP port"));
        return;
      }
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        port: address.port,
        requests,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}
