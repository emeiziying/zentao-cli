#!/usr/bin/env node

import {runCli} from './runtime.ts';
import {normalizeError} from './errors.ts';
import {inferErrorOutputModeFromArgv, writeError} from './output.ts';

const argv = process.argv.slice(2);

try {
  const exitCode = await runCli(argv);
  process.exitCode = exitCode;
} catch (error) {
  const normalized = normalizeError(error);
  const errorMode = inferErrorOutputModeFromArgv(argv, process.stderr.isTTY);
  writeError(process.stderr, normalized, errorMode);
  process.exitCode = normalized.exitCode;
}
