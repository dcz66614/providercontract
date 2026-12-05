#!/usr/bin/env node
/**
 * P040 ProviderContract — CLI entry point (T009).
 *
 * `provider-contract <command> [options]` — see `src/cli/cli.ts` for
 * the command list and exit-code contract. This file only maps the
 * process exit code; all behaviour lives in `runCli`.
 */

import { runCli } from "./cli.js";

process.exitCode = await runCli(process.argv.slice(2));
