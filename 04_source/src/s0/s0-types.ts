/**
 * P040 ProviderContract — S0 shared types (T002).
 *
 * S0-local only. The canonical contract types (`src/core/types.ts`) are
 * owned by T003; nothing here pre-empts them.
 */

import type { WireCapture } from "../mock-provider/mock-provider.js";

export type { WireCapture };

export type S0AdapterId = "openai-node" | "vercel-ai-anthropic" | "litellm-zai";

export interface AdapterObservation {
  adapterId: S0AdapterId;
  sdkName: string;
  sdkVersion: string;
  model: string;
  /** The single request this adapter's real SDK call produced, if any. */
  capture: WireCapture | null;
  /** The synthetic payload as parsed back by the real SDK. */
  parsedContent: string | null;
  finishReason: string | null;
  error: { type: string; message: string } | null;
}

export interface FetchLogEntry {
  method: string;
  url: string;
}

export interface NetworkAudit {
  method: string;
  /** Every URL the Node adapters fetched (in-process fetch wrapper). */
  fetchLog: FetchLogEntry[];
  /** Fetch-log URLs whose host is not loopback. Must be 0. */
  fetchExternalCount: number;
  /** OS-level strace connect audit (filled in by scripts/verify-s0.mjs). */
  strace: {
    available: boolean;
    logPath: string | null;
    totalConnects: number | null;
    nonLoopbackConnects: string[];
  };
  /** Occurrences of real-vendor hostnames in the machine logs. Must be 0. */
  externalHostnameHits: number;
  externalRequests: number;
}

export interface S0Report {
  schemaVersion: "provider-contract.s0-report/v1";
  status: "S0 PASS" | "S0 FAIL / STOP";
  generatedAtUtc: string;
  baseCommit: string;
  adapters: AdapterObservation[];
  networkAudit: NetworkAudit;
  notes: string[];
}
